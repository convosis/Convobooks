import json
from datetime import date
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import Client

from books.models import Account, Organization, UserProfile
from books import services
from books.tests import BaseAccountingTestCase


class AccountParentHierarchyTests(BaseAccountingTestCase):
    TYPE_CASES = (
        ('asset', 'other_asset'),
        ('asset', 'current_asset'),
        ('asset', 'fixed_asset'),
        ('asset', 'bank'),
        ('asset', 'cash'),
        ('asset', 'accounts_receivable'),
        ('liability', 'other_current_liability'),
        ('liability', 'long_term_liability'),
        ('liability', 'accounts_payable'),
        ('equity', 'equity'),
        ('income', 'income'),
        ('income', 'other_income'),
        ('expense', 'expense'),
        ('expense', 'cost_of_goods_sold'),
        ('expense', 'other_expense'),
    )

    def setUp(self):
        super().setUp()
        self.user = User.objects.create_user(username='coa_parent_admin', password='TestPassword123!')
        UserProfile.objects.create(user=self.user, organization=self.org, role=UserProfile.ADMIN)
        self.client = Client()
        self.client.force_login(self.user)
        session = self.client.session
        session['active_org_id'] = self.org.pk
        session.save()
        self.headers = {'HTTP_X_ORGANIZATION_ID': str(self.org.pk)}

    def account(self, code, account_type, sub_type, *, parent=None, active=True, organization=None, is_system=False):
        return Account.objects.create(
            organization=organization or self.org,
            code=code,
            name=f'Account {code}',
            account_type=account_type,
            sub_type=sub_type,
            parent=parent,
            active=active,
            is_system=is_system,
        )

    def post_account(self, data):
        return self.client.post(
            '/api/accounts/', data=json.dumps(data), content_type='application/json', **self.headers
        )

    def test_parent_lookup_matches_each_supported_account_subtype_and_excludes_ineligible_rows(self):
        for index, (account_type, sub_type) in enumerate(self.TYPE_CASES):
            with self.subTest(sub_type=sub_type):
                matching = self.account(f'P{index:02}', account_type, sub_type)
                self.account(f'X{index:02}', account_type, 'unrelated_subtype')
                self.account(f'I{index:02}', account_type, sub_type, active=False)
                other_org = Organization.objects.create(name=f'Other parent org {index}')
                self.account(f'O{index:02}', account_type, sub_type, organization=other_org)

                response = self.client.get(
                    '/api/accounts/',
                    {'parent_for_type': account_type, 'parent_for_sub_type': sub_type, 'active': '1'},
                    **self.headers,
                )

                self.assertEqual(response.status_code, 200, response.content)
                rows = response.json().get('results', response.json())
                allowed_subtypes = {
                    'current_asset': {'current_asset', 'other_current_asset'},
                    'other_current_asset': {'current_asset', 'other_current_asset'},
                    'other_current_liability': {'other_current_liability', 'current_liability'},
                    'long_term_liability': {'long_term_liability', 'non_current_liability'},
                    'cost_of_goods_sold': {'cost_of_goods_sold', 'cogs'},
                }.get(sub_type, {sub_type})
                expected_ids = set(Account.objects.filter(
                    organization=self.org,
                    active=True,
                    account_type=account_type,
                    sub_type__in=allowed_subtypes,
                ).values_list('pk', flat=True))
                self.assertIn(matching.pk, expected_ids)
                self.assertEqual({row['id'] for row in rows}, expected_ids)

    def test_parent_subtype_aliases_follow_the_same_classification(self):
        current_asset = self.account('CA1', 'asset', 'current_asset')
        other_current_asset = self.account('CA2', 'asset', 'other_current_asset')
        response = self.client.get(
            '/api/accounts/',
            {'parent_for_type': 'asset', 'parent_for_sub_type': 'other_current_asset'},
            **self.headers,
        )
        rows = response.json().get('results', response.json())
        expected = set(Account.objects.filter(
            organization=self.org,
            active=True,
            account_type='asset',
            sub_type__in={'current_asset', 'other_current_asset'},
        ).values_list('pk', flat=True))
        self.assertIn(current_asset.pk, expected)
        self.assertIn(other_current_asset.pk, expected)
        self.assertEqual({row['id'] for row in rows}, expected)

    def test_create_rejects_inactive_cross_org_and_incompatible_parents(self):
        invalid_parents = [
            self.account('INACT', 'asset', 'cash', active=False),
            self.account('WRONG', 'asset', 'bank'),
        ]
        other_org = Organization.objects.create(name='Unrelated account organization')
        invalid_parents.append(self.account('FOREIGN', 'asset', 'cash', organization=other_org))

        for index, parent in enumerate(invalid_parents):
            with self.subTest(parent=parent.code):
                response = self.post_account({
                    'name': f'Invalid child {index}',
                    'code': f'IC{index}',
                    'account_type': 'asset',
                    'sub_type': 'cash',
                    'parent_id': parent.pk,
                })
                self.assertEqual(response.status_code, 400, response.content)
                self.assertIn('parent_id', response.json().get('errors', {}))

    def test_api_prevents_self_parenting_descendant_cycles_and_type_changes_with_children(self):
        root = self.account('ROOT', 'asset', 'cash')
        child = self.account('CHILD', 'asset', 'cash', parent=root)
        grandchild = self.account('GRAND', 'asset', 'cash', parent=child)

        self_parent = self.client.put(
            f'/api/accounts/{root.pk}/',
            data=json.dumps({'name': root.name, 'code': root.code, 'account_type': 'asset', 'sub_type': 'cash', 'parent_id': root.pk}),
            content_type='application/json', **self.headers,
        )
        self.assertEqual(self_parent.status_code, 400, self_parent.content)

        cycle = self.client.put(
            f'/api/accounts/{root.pk}/',
            data=json.dumps({'name': root.name, 'code': root.code, 'account_type': 'asset', 'sub_type': 'cash', 'parent_id': grandchild.pk}),
            content_type='application/json', **self.headers,
        )
        self.assertEqual(cycle.status_code, 400, cycle.content)

        classification_change = self.client.put(
            f'/api/accounts/{root.pk}/',
            data=json.dumps({'name': root.name, 'code': root.code, 'account_type': 'asset', 'sub_type': 'bank', 'parent_id': None}),
            content_type='application/json', **self.headers,
        )
        self.assertEqual(classification_change.status_code, 400, classification_change.content)
        self.assertEqual(root.refresh_from_db() or root.sub_type, 'cash')

        valid_child_parent = self.client.put(
            f'/api/accounts/{grandchild.pk}/',
            data=json.dumps({'name': grandchild.name, 'code': grandchild.code, 'account_type': 'asset', 'sub_type': 'cash', 'parent_id': root.pk}),
            content_type='application/json', **self.headers,
        )
        self.assertEqual(valid_child_parent.status_code, 200, valid_child_parent.content)
        self.assertEqual(Account.objects.get(pk=grandchild.pk).parent_id, root.pk)

    def test_system_accounts_cannot_be_reclassified_or_moved(self):
        system = self.account('SYS1', 'asset', 'cash', is_system=True)
        parent = self.account('PARENT', 'asset', 'cash')
        response = self.client.put(
            f'/api/accounts/{system.pk}/',
            data=json.dumps({'name': system.name, 'code': system.code, 'account_type': 'asset', 'sub_type': 'cash', 'parent_id': parent.pk}),
            content_type='application/json', **self.headers,
        )
        self.assertEqual(response.status_code, 403, response.content)
        self.assertIsNone(Account.objects.get(pk=system.pk).parent_id)

    def test_regular_account_without_parent_and_watchlist_are_preserved(self):
        response = self.post_account({
            'name': 'Watchlist expense',
            'code': 'WL-1',
            'account_type': 'expense',
            'sub_type': 'expense',
            'watchlist': True,
        })
        self.assertEqual(response.status_code, 201, response.content)
        saved = Account.objects.get(pk=response.json()['id'])
        self.assertIsNone(saved.parent_id)
        self.assertTrue(saved.watchlist)

    def test_sub_account_flag_requires_parent_on_api(self):
        response = self.post_account({
            'name': 'Missing parent child',
            'code': 'MP-1',
            'account_type': 'expense',
            'sub_type': 'expense',
            'is_sub_account': True,
            'parent_id': None,
        })
        self.assertEqual(response.status_code, 400, response.content)
        self.assertIn('parent_id', response.json().get('errors', {}))

        parent = self.account('SUB-P', 'expense', 'expense')
        inconsistent = self.post_account({
            'name': 'Unchecked but parent supplied',
            'code': 'MP-2',
            'account_type': 'expense',
            'sub_type': 'expense',
            'is_sub_account': False,
            'parent_id': parent.pk,
        })
        self.assertEqual(inconsistent.status_code, 400, inconsistent.content)
        self.assertIn('parent_id', inconsistent.json().get('errors', {}))

    def test_parent_and_child_ledger_balances_remain_separate_in_chart_and_trial_balance(self):
        parent = self.account('RPT-P', 'asset', 'cash')
        child = self.account('RPT-C', 'asset', 'cash', parent=parent)
        services.post_journal_entry(
            date(2026, 12, 9),
            'manual',
            'COA-HIERARCHY-REPORT-TEST',
            'Parent and child report verification',
            [
                (parent, Decimal('30.00'), Decimal('0.00'), 'Parent posting'),
                (child, Decimal('70.00'), Decimal('0.00'), 'Child posting'),
                (self.gl_cash, Decimal('0.00'), Decimal('100.00'), 'Offsetting credit'),
            ],
            user=self.user,
            org=self.org,
        )

        chart_response = self.client.get('/api/accounts/?page_size=1000', **self.headers)
        self.assertEqual(chart_response.status_code, 200, chart_response.content)
        chart_rows = chart_response.json().get('results', chart_response.json())
        chart_by_id = {row['id']: row for row in chart_rows}
        self.assertEqual(Decimal(str(chart_by_id[parent.pk]['balance'])), Decimal('30.00'))
        self.assertEqual(Decimal(str(chart_by_id[child.pk]['balance'])), Decimal('70.00'))

        trial_balance = services.trial_balance_report(date(2026, 12, 9), org=self.org)
        tb_by_id = {row['id']: row for row in trial_balance['accounts']}
        self.assertEqual(tb_by_id[parent.pk]['debit'], Decimal('30.00'))
        self.assertEqual(tb_by_id[child.pk]['debit'], Decimal('70.00'))
        self.assertTrue(trial_balance['is_balanced'])
        self.assertEqual(trial_balance['total_debit'], Decimal('100.00'))
        self.assertEqual(trial_balance['total_credit'], Decimal('100.00'))
