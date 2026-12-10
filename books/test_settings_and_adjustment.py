from decimal import Decimal
import json
import datetime
from unittest.mock import patch
from django.test import TestCase
from django.contrib.auth.models import User
from books.models import (
    Account, Organization, Role, UserInvitation, CurrencySetting, PaymentTermSetting,
    UserProfile, Item, Warehouse, StockMovement
)
from books import services

class SettingsAndAdjustmentTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='admin_user', password='password123', email='admin@example.com')
        self.org = Organization.objects.create(name='Acme Corp', code='ACM')
        self.profile = UserProfile.objects.create(user=self.user, organization=self.org)
        self.client.force_login(self.user)
        services.ensure_default_roles(self.org)
        services.ensure_default_settings(self.org)

    def test_default_roles_seeded(self):
        roles = Role.objects.filter(organization=self.org)
        self.assertGreaterEqual(roles.count(), 5)
        admin_role = roles.filter(name='Admin').first()
        self.assertIsNotNone(admin_role)
        self.assertTrue(admin_role.permissions.get('sales', {}).get('invoices', {}).get('create'))

    def test_custom_role_crud(self):
        # Create role
        resp = self.client.post('/api/settings/roles/', data=json.dumps({
            'name': 'Sales Rep',
            'description': 'Can manage sales transactions',
            'permissions': {'sales': {'invoices': {'view': True, 'create': True}}}
        }), content_type='application/json')
        self.assertEqual(resp.status_code, 201, msg=resp.content.decode('utf-8'))
        role_id = resp.json()['id']

        # Duplicate role
        dup_resp = self.client.post(f'/api/settings/roles/{role_id}/duplicate/')
        self.assertEqual(dup_resp.status_code, 201)
        self.assertTrue(Role.objects.filter(name__icontains='Copy').exists())

    def test_user_invitation(self):
        with patch('books.api._send_invitation_email', return_value={'provider': 'test'}):
            resp = self.client.post('/api/settings/users/invite/', data=json.dumps({
                'name': 'John Doe',
                'email': 'john@example.com',
                'role': 'Staff'
            }), content_type='application/json')
        self.assertEqual(resp.status_code, 201, msg=resp.content.decode('utf-8'))
        self.assertTrue(UserInvitation.objects.filter(email='john@example.com').exists())

    def test_stock_adjustment_form_fields_and_execution(self):
        wh = Warehouse.objects.create(organization=self.org, name='Main Warehouse', code='WH-MAIN')
        it = Item.objects.create(organization=self.org, name='Widget A', sku='ACM/ITEM/000001',
                                 track_inventory=True, stock=Decimal('10.000'), purchase_price=Decimal('50.00'))

        payload = {
            'mode_of_adjustment': 'quantity',
            'reference_number': 'ACM/ADJ/26-27/00001',
            'date': '2026-11-06',
            'warehouse': wh.id,
            'account': 'Cost of Goods Sold',
            'reason': 'Stock recount',
            'description': 'Physical count verification',
            'status': 'adjusted',
            'items': [{
                'item': it.id,
                'new_quantity': 15.0,
                'quantity_adjusted': 5.0,
                'project': '',
                'reporting_tags': 'Annual Audit'
            }]
        }
        resp = self.client.post('/api/stock-adjustments/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(resp.status_code, 201, msg=resp.content.decode('utf-8'))

        it.refresh_from_db()
        self.assertEqual(it.stock, Decimal('15.000'))
        mv = StockMovement.objects.filter(reference='ACM/ADJ/26-27/00001').first()
        self.assertIsNotNone(mv)
        self.assertEqual(mv.change, Decimal('5.000'))
        self.assertIn('Annual Audit', mv.notes)

    def test_stock_adjustment_absolute_quantity_uses_selected_warehouse_balance(self):
        warehouse_a = Warehouse.objects.create(organization=self.org, name='Warehouse A', code='WH-A')
        warehouse_b = Warehouse.objects.create(organization=self.org, name='Warehouse B', code='WH-B')
        item = Item.objects.create(
            organization=self.org, name='Warehouse Count Item', track_inventory=True,
            stock=Decimal('250.000'), purchase_price=Decimal('2.00'),
        )
        for warehouse, qty in ((warehouse_a, Decimal('100.000')), (warehouse_b, Decimal('150.000'))):
            StockMovement.objects.create(
                organization=self.org, item=item, date=datetime.date(2026, 11, 6),
                warehouse=warehouse, warehouse_code=warehouse.code, kind='opening',
                change=qty, balance_after=item.stock, reference=f'OPEN-{warehouse.code}',
            )

        response = self.client.post('/api/stock-adjustments/', data=json.dumps({
            'date': '2026-11-06', 'warehouse': warehouse_a.pk, 'account': 'Cost of Goods Sold',
            'reason': 'Stock recount', 'status': 'adjusted',
            'items': [{'item': item.pk, 'new_quantity': '95.000'}],
        }), content_type='application/json')

        self.assertEqual(response.status_code, 201, msg=response.content.decode('utf-8'))
        item.refresh_from_db()
        self.assertEqual(item.stock, Decimal('245.000'))
        self.assertEqual(services.get_item_warehouse_stock(item, warehouse_a, org=self.org), Decimal('95.000'))
        self.assertEqual(services.get_item_warehouse_stock(item, warehouse_b, org=self.org), Decimal('150.000'))

    def test_stock_adjustment_rejects_blank_quantities_and_rolls_back_all_lines(self):
        warehouse = Warehouse.objects.create(organization=self.org, name='Main Warehouse', code='WH-ROLLBACK')
        first = Item.objects.create(organization=self.org, name='First Count Item', sku='ROLLBACK-1', track_inventory=True, stock=Decimal('10.000'))
        second = Item.objects.create(organization=self.org, name='Second Count Item', sku='ROLLBACK-2', track_inventory=True, stock=Decimal('5.000'))
        payload = {
            'date': '2026-11-06', 'warehouse': warehouse.pk, 'account': 'Cost of Goods Sold',
            'reason': 'Stock recount', 'status': 'adjusted',
            'items': [
                {'item': first.pk, 'new_quantity': '12.000'},
                {'item': second.pk, 'new_quantity': ''},
            ],
        }

        response = self.client.post('/api/stock-adjustments/', data=json.dumps(payload), content_type='application/json')

        self.assertEqual(response.status_code, 400)
        first.refresh_from_db()
        self.assertEqual(first.stock, Decimal('10.000'))
        self.assertFalse(StockMovement.objects.filter(kind='adjustment', item__in=[first, second]).exists())

    def test_adjustment_requires_active_org_expense_account(self):
        wh = Warehouse.objects.create(organization=self.org, name='Main Warehouse', code='WH-MAIN')
        item = Item.objects.create(
            organization=self.org, name='Account Validation Item', track_inventory=True,
            stock=Decimal('5.000'),
        )
        other_org = Organization.objects.create(name='Other Corp', code='OTH')
        foreign_account = Account.objects.create(
            organization=other_org, name='Foreign Expense', account_type=Account.EXPENSE,
        )
        payload = {
            'date': '2026-11-06',
            'warehouse': wh.pk,
            'reason': 'Stock recount',
            'status': 'adjusted',
            'items': [{'item': item.pk, 'new_quantity': '6.000'}],
        }

        missing = self.client.post('/api/stock-adjustments/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(missing.status_code, 400)

        payload['account'] = foreign_account.pk
        foreign = self.client.post('/api/stock-adjustments/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(foreign.status_code, 400)

        inactive_account = Account.objects.create(
            organization=self.org, name='Inactive Expense', account_type=Account.EXPENSE, active=False,
        )
        payload['account'] = inactive_account.pk
        inactive = self.client.post('/api/stock-adjustments/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(inactive.status_code, 400)

    def test_draft_adjustment_does_not_affect_stock_and_only_drafts_are_deletable(self):
        wh = Warehouse.objects.create(organization=self.org, name='Main Warehouse', code='WH-MAIN')
        item = Item.objects.create(
            organization=self.org, name='Draft Adjustment Item', track_inventory=True,
            stock=Decimal('10.000'), purchase_price=Decimal('2.00'),
        )
        services.ensure_default_accounts(self.org)
        expense_account = Account.objects.filter(
            organization=self.org, active=True, account_type=Account.EXPENSE,
            name__iexact='Cost of Goods Sold', children__isnull=True,
        ).first()
        self.assertIsNotNone(expense_account)
        payload = {
            'date': '2026-11-06',
            'warehouse': wh.pk,
            'account': expense_account.pk,
            'reason': 'Stock recount',
            'status': 'draft',
            'items': [{'item': item.pk, 'new_quantity': '5.000'}],
        }

        draft_response = self.client.post(
            '/api/stock-adjustments/', data=json.dumps(payload), content_type='application/json',
        )
        self.assertEqual(draft_response.status_code, 201, msg=draft_response.content.decode('utf-8'))
        draft_id = draft_response.json()['id']
        draft = StockMovement.objects.get(pk=draft_id)
        self.assertEqual(draft.status, 'draft')
        self.assertEqual(item.stock, Decimal('10.000'))
        self.assertEqual(
            services.get_stock_movement_summary(item, org=self.org)[item.pk]['available_stock'],
            Decimal('10.000'),
        )
        self.assertEqual(services.get_stock_out_report_data(self.org)['count'], 0)

        delete_draft = self.client.delete(f'/api/stock-adjustments/{draft_id}/')
        self.assertEqual(delete_draft.status_code, 204)
        self.assertFalse(StockMovement.objects.filter(pk=draft_id).exists())
        item.refresh_from_db()
        self.assertEqual(item.stock, Decimal('10.000'))

        payload['status'] = 'adjusted'
        payload['items'] = [{'item': item.pk, 'new_quantity': '12.000'}]
        posted_response = self.client.post(
            '/api/stock-adjustments/', data=json.dumps(payload), content_type='application/json',
        )
        self.assertEqual(posted_response.status_code, 201, msg=posted_response.content.decode('utf-8'))
        posted_id = posted_response.json()['id']
        self.assertEqual(StockMovement.objects.get(pk=posted_id).status, 'posted')
        delete_posted = self.client.delete(f'/api/stock-adjustments/{posted_id}/')
        self.assertEqual(delete_posted.status_code, 409)
        self.assertTrue(StockMovement.objects.filter(pk=posted_id).exists())

    def test_settings_all_overview(self):
        resp = self.client.get('/api/settings/all/')
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIn('organization', data)
        self.assertIn('users', data)
        self.assertIn('roles', data)
        self.assertIn('currencies', data)
        self.assertIn('payment_terms', data)

    def test_settings_taxes_and_direct_taxes_flow(self):
        # 1. GET taxes
        get_resp = self.client.get('/api/settings/taxes/')
        self.assertEqual(get_resp.status_code, 200)
        gdata = get_resp.json()
        self.assertIn('taxes', gdata)
        self.assertIn('tds_sections', gdata)
        self.assertIn('tcs_sections', gdata)
        self.assertIn('tax_exemptions', gdata)

        # 2. POST new custom tax
        post_tax = self.client.post('/api/settings/taxes/', data=json.dumps({
            'new_tax': {'name': 'Flood Cess 1%', 'rate': 1.0, 'type': 'Cess', 'country': 'India'}
        }), content_type='application/json')
        self.assertEqual(post_tax.status_code, 200)
        self.org.refresh_from_db()
        custom_taxes = (self.org.tax_settings or {}).get('custom_taxes', [])
        self.assertTrue(any(t['name'] == 'Flood Cess 1%' for t in custom_taxes))

        # 3. POST direct tax settings
        post_dts = self.client.post('/api/settings/taxes/', data=json.dumps({
            'direct_tax_settings': {
                'tds_level': 'line',
                'enable_tds_liabilities_report': True
            }
        }), content_type='application/json')
        self.assertEqual(post_dts.status_code, 200)
        self.org.refresh_from_db()
        self.assertEqual(self.org.direct_tax_settings.get('tds_level'), 'line')
        self.assertTrue(self.org.direct_tax_settings.get('enable_tds_liabilities_report'))

    def test_settings_organization_submodules_persistence(self):
        payload = {
            'opening_cash': 25000.50,
            'general_settings': {
                'eway_bill': {'enabled': True, 'inter_state_threshold': 50000},
                'einvoicing': {'enabled': True, 'threshold': '5cr', 'portal': 'einvoice1'},
                'msme': {'registered': True, 'udyam_number': 'UDYAM-MH-01-0012345', 'enterprise_type': 'small'},
                'opening_balances': {'migration_date': '2026-04-01', 'is_locked': False}
            }
        }
        resp = self.client.post('/api/settings/organization/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(resp.status_code, 200)
        self.org.refresh_from_db()
        self.assertEqual(self.org.opening_cash, Decimal('25000.50'))
        gen = self.org.general_settings
        self.assertTrue(gen.get('eway_bill', {}).get('enabled'))
        self.assertNotIn('username', gen.get('eway_bill', {}))
        self.assertTrue(gen.get('einvoicing', {}).get('enabled'))
        self.assertEqual(gen.get('msme', {}).get('udyam_number'), 'UDYAM-MH-01-0012345')
        self.assertEqual(gen.get('opening_balances', {}).get('migration_date'), '2026-04-01')

    def test_settings_currencies_and_payment_terms_crud(self):
        # Currency POST
        curr_resp = self.client.post('/api/settings/currencies/', data=json.dumps({
            'code': 'GBP',
            'name': 'British Pound',
            'symbol': '£',
            'exchange_rate': '108.50'
        }), content_type='application/json')
        self.assertEqual(curr_resp.status_code, 201)
        self.assertTrue(CurrencySetting.objects.filter(organization=self.org, code='GBP').exists())

        # Payment Term POST
        term_resp = self.client.post('/api/settings/payment-terms/', data=json.dumps({
            'name': 'Net 120',
            'days': 120,
            'is_default': False
        }), content_type='application/json')
        self.assertEqual(term_resp.status_code, 201)
        self.assertTrue(PaymentTermSetting.objects.filter(organization=self.org, name='Net 120').exists())

        # Reject duplicate term
        dup_term = self.client.post('/api/settings/payment-terms/', data=json.dumps({
            'name': 'Net 120',
            'days': 120
        }), content_type='application/json')
        self.assertEqual(dup_term.status_code, 400)

    def test_enterprise_settings_registry_and_preferences(self):
        # 1. GET enterprise registry
        reg_resp = self.client.get('/api/settings/enterprise/registry/')
        self.assertEqual(reg_resp.status_code, 200)
        data = reg_resp.json()
        self.assertIn('categories', data)
        self.assertIn('preferences', data)
        self.assertGreaterEqual(len(data['categories']), 11)

        # 2. GET enterprise preferences for generalModules
        pref_get = self.client.get('/api/settings/enterprise/preferences/generalModules/')
        self.assertEqual(pref_get.status_code, 200)

        # 3. PUT enterprise preferences
        pref_put = self.client.put('/api/settings/enterprise/preferences/generalModules/', data=json.dumps({
            'values': {
                'enableQuotes': True,
                'enableSalesOrders': True
            }
        }), content_type='application/json')
        self.assertEqual(pref_put.status_code, 200)
        pdata = pref_put.json()
        self.assertEqual(pdata['values'].get('enableQuotes'), True)
        self.assertEqual(pdata['values'].get('enableSalesOrders'), True)

        # 4. Verify persistence in org
        self.org.refresh_from_db()
        ent_prefs = (self.org.general_settings or {}).get('enterprise_preferences', {})
        self.assertEqual(ent_prefs.get('generalModules', {}).get('enableQuotes'), True)
        self.assertEqual(ent_prefs.get('generalModules', {}).get('enableSalesOrders'), True)

    def test_transaction_series_visibility_preferences_default_off_and_persist_per_org(self):
        document_types = (
            'quotes',
            'sales_orders',
            'recurring_invoices',
            'invoices',
            'retainer_invoices',
            'purchase_orders',
            'payments_made',
        )
        field_keys = (
            'showTransactionSeriesQuotes',
            'showTransactionSeriesSalesOrders',
            'showTransactionSeriesRecurringInvoices',
            'showTransactionSeriesInvoices',
            'showTransactionSeriesRetainerInvoices',
            'showTransactionSeriesPurchaseOrders',
            'showTransactionSeriesPaymentsMade',
        )

        pref_get = self.client.get('/api/settings/enterprise/preferences/generalModules/')
        self.assertEqual(pref_get.status_code, 200)
        for field_key in field_keys:
            self.assertFalse(pref_get.json()['values'][field_key])
        me_response = self.client.get('/api/me/')
        self.assertEqual(me_response.status_code, 200)
        self.assertEqual(
            me_response.json()['organization']['transaction_series_visibility'],
            {document_type: False for document_type in document_types},
        )

        values = {
            'enableQuotes': True,
            'enableSalesOrders': True,
            'enableDeliveryChallans': True,
            'enableRetainerInvoices': True,
            'enableProjectsTimesheets': True,
            'enableBillsOfEntry': False,
            'enablePaymentRetention': False,
            **{field_key: index % 2 == 0 for index, field_key in enumerate(field_keys)},
        }
        pref_put = self.client.put(
            '/api/settings/enterprise/preferences/generalModules/',
            data=json.dumps({'values': values}),
            content_type='application/json',
        )
        self.assertEqual(pref_put.status_code, 200, msg=pref_put.content.decode('utf-8'))
        self.assertEqual(
            pref_put.json()['transaction_series_visibility'],
            {
                document_type: values[field_key]
                for document_type, field_key in zip(document_types, field_keys)
            },
        )
        self.org.refresh_from_db()
        stored_preferences = self.org.general_settings['enterprise_preferences']['generalModules']
        self.assertTrue(stored_preferences['showTransactionSeriesQuotes'])
        self.client.force_login(self.user)
        refreshed_me = self.client.get('/api/me/')
        self.assertEqual(refreshed_me.status_code, 200)
        expected_visibility = {
            document_type: values[field_key]
            for document_type, field_key in zip(document_types, field_keys)
        }
        self.assertEqual(
            refreshed_me.json()['organization']['transaction_series_visibility'],
            expected_visibility,
        )
        refreshed_preferences = self.client.get('/api/settings/enterprise/preferences/generalModules/')
        self.assertEqual(refreshed_preferences.status_code, 200)
        self.assertEqual(
            {key: refreshed_preferences.json()['values'][key] for key in field_keys},
            {key: values[key] for key in field_keys},
        )

        second_org = Organization.objects.create(name='Second Org')
        second_user = User.objects.create_user(username='second_admin', password='password123')
        UserProfile.objects.create(user=second_user, organization=second_org, role=UserProfile.ADMIN)
        self.client.force_login(second_user)
        second_me = self.client.get('/api/me/')
        self.assertEqual(second_me.status_code, 200)
        self.assertEqual(
            second_me.json()['organization']['transaction_series_visibility'],
            {document_type: False for document_type in document_types},
        )


