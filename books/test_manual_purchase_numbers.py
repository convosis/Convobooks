import json

from django.test import Client

from books import services
from books.models import Bill, DocumentNumberAllocation, Expense, Organization, Vendor
from books.tests import BaseAccountingTestCase


class ManualPurchaseNumberTests(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.client = Client()
        self.client.force_login(self.admin_user)
        self.bill_payload = {
            'vendor': self.vendor.pk,
            'date': '2026-10-15',
            'due_date': '2026-11-15',
            'place_of_supply': 'Kerala',
            'lines': [{'description': 'Supplier invoice', 'quantity': 1, 'rate': 100, 'gst_rate': 0}],
        }
        self.expense_payload = {
            'date': '2026-10-15',
            'expense_account': self.gl_exp.pk,
            'amount': '100.00',
            'gst_rate': '0',
            'paid_through': 'Petty Cash',
        }

    def post_json(self, path, payload):
        return self.client.post(path, data=json.dumps(payload), content_type='application/json')

    def test_bill_number_is_required_and_manual_value_round_trips(self):
        missing = self.post_json('/api/bills/', self.bill_payload)
        self.assertEqual(missing.status_code, 400, missing.content)
        self.assertIn('number', missing.json()['errors'])
        whitespace = self.post_json(
            '/api/bills/', {**self.bill_payload, 'number': '  \t '}
        )
        self.assertEqual(whitespace.status_code, 400)
        self.assertFalse(Bill.objects.exists())

        services.ensure_default_transaction_series(self.org)
        payload = {
            **self.bill_payload,
            'number': '000-A/Inv#7',
            'transaction_series': 'Default Transaction Series',
            'numbering_series_id': 1,
        }
        created = self.post_json('/api/bills/', payload)
        self.assertEqual(created.status_code, 201, created.content)
        bill = Bill.objects.get(pk=created.json()['id'])
        self.assertEqual(bill.number, '000-A/Inv#7')
        self.assertEqual(bill.number_normalized, '000-a/inv#7')
        self.assertEqual(bill.number_financial_year, '26-27')
        self.assertEqual(bill.transaction_series, '')
        self.assertEqual(
            self.client.get(f'/api/bills/{bill.pk}/').json()['number'],
            '000-A/Inv#7',
        )
        self.assertFalse(
            DocumentNumberAllocation.objects.filter(
                organization=self.org, document_type='bills', number=bill.number
            ).exists()
        )

    def test_bill_duplicates_are_vendor_and_financial_year_scoped(self):
        first = self.post_json(
            '/api/bills/',
            {**self.bill_payload, 'number': 'SUP-0001'},
        )
        self.assertEqual(first.status_code, 201, first.content)

        duplicate = self.post_json(
            '/api/bills/',
            {**self.bill_payload, 'number': 'sup-0001'},
        )
        self.assertEqual(duplicate.status_code, 400)
        self.assertIn('number', duplicate.json()['errors'])
        self.assertEqual(Bill.objects.count(), 1)

        other_vendor = Vendor.objects.create(
            organization=self.org, name='Second Supplier', state='Kerala'
        )
        same_number_other_vendor = self.post_json(
            '/api/bills/',
            {**self.bill_payload, 'vendor': other_vendor.pk, 'number': 'SUP-0001'},
        )
        self.assertEqual(same_number_other_vendor.status_code, 201, same_number_other_vendor.content)

        next_financial_year = self.post_json(
            '/api/bills/',
            {
                **self.bill_payload,
                'date': '2027-04-01',
                'due_date': '2027-05-01',
                'number': 'SUP-0001',
            },
        )
        self.assertEqual(next_financial_year.status_code, 201, next_financial_year.content)

    def test_draft_bill_number_can_be_changed_but_not_when_issued(self):
        created = self.post_json(
            '/api/bills/',
            {**self.bill_payload, 'number': 'SUP-EDIT-1'},
        )
        self.assertEqual(created.status_code, 201, created.content)
        bill_id = created.json()['id']

        updated = self.client.put(
            f'/api/bills/{bill_id}/',
            data=json.dumps({**self.bill_payload, 'number': '000-SUP-EDIT-2'}),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        self.assertEqual(self.client.get(f'/api/bills/{bill_id}/').json()['number'], '000-SUP-EDIT-2')

        Bill.objects.filter(pk=bill_id).update(status='open')
        issued_update = self.client.put(
            f'/api/bills/{bill_id}/',
            data=json.dumps({**self.bill_payload, 'number': 'SUP-EDIT-3', 'force': True}),
            content_type='application/json',
        )
        self.assertEqual(issued_update.status_code, 400)
        self.assertEqual(Bill.objects.get(pk=bill_id).number, '000-SUP-EDIT-2')

    def test_expense_number_is_required_manual_and_organization_scoped(self):
        missing = self.post_json('/api/expenses/', self.expense_payload)
        self.assertEqual(missing.status_code, 400, missing.content)
        self.assertIn('number', missing.json()['errors'])
        whitespace = self.post_json(
            '/api/expenses/', {**self.expense_payload, 'number': '  \t '}
        )
        self.assertEqual(whitespace.status_code, 400)
        self.assertFalse(Expense.objects.exists())

        services.ensure_default_transaction_series(self.org)
        created = self.post_json(
            '/api/expenses/',
            {
                **self.expense_payload,
                'number': '0007-Office-A',
                'transaction_series': 'Default Transaction Series',
            },
        )
        self.assertEqual(created.status_code, 201, created.content)
        expense = Expense.objects.get(pk=created.json()['id'])
        self.assertEqual(expense.number, '0007-Office-A')
        self.assertEqual(created.json()['number'], '0007-Office-A')
        self.assertFalse(
            DocumentNumberAllocation.objects.filter(
                organization=self.org, document_type='expenses', number=expense.number
            ).exists()
        )

        duplicate = self.post_json(
            '/api/expenses/',
            {**self.expense_payload, 'number': '0007-office-a'},
        )
        self.assertEqual(duplicate.status_code, 400)
        self.assertIn('number', duplicate.json()['errors'])
        self.assertEqual(Expense.objects.count(), 1)

        other_org = Organization.objects.create(name='Separate Expense Organization')
        Expense.objects.create(
            organization=other_org,
            number='0007-Office-A',
            date='2026-10-15',
            expense_account=self.gl_exp,
            amount='100.00',
            tax_amount='0.00',
            total='100.00',
        )

    def test_expense_number_preview_uses_requested_date(self):
        services.ensure_default_transaction_series(self.org)
        response = self.client.get(
            '/api/lookup/next-expense-number/?date=2027-05-01',
            HTTP_X_ORGANIZATION_ID=str(self.org.id),
        )

        self.assertEqual(response.status_code, 200, response.content)
        preview = response.json()
        self.assertTrue(preview['auto_generate'])
        self.assertTrue(preview['next_number'])
        self.assertEqual(preview['financial_year'], '27-28')

    def test_expense_number_update_persists_without_changing_reference(self):
        created = self.post_json(
            '/api/expenses/',
            {**self.expense_payload, 'number': '0007-Office-A', 'reference': 'Receipt 1'},
        )
        self.assertEqual(created.status_code, 201, created.content)
        expense_id = created.json()['id']

        updated = self.client.put(
            f'/api/expenses/{expense_id}/',
            data=json.dumps({'number': '0008-Office-A'}),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        detail = self.client.get(f'/api/expenses/{expense_id}/').json()
        self.assertEqual(detail['number'], '0008-Office-A')
        self.assertEqual(detail['reference'], 'Receipt 1')

        other = self.post_json(
            '/api/expenses/',
            {**self.expense_payload, 'number': '0009-Office-A'},
        )
        self.assertEqual(other.status_code, 201, other.content)
        duplicate_update = self.client.put(
            f'/api/expenses/{expense_id}/',
            data=json.dumps({'number': '0009-Office-A'}),
            content_type='application/json',
        )
        self.assertEqual(duplicate_update.status_code, 400)
        self.assertEqual(
            self.client.get(f'/api/expenses/{expense_id}/').json()['number'],
            '0008-Office-A',
        )
