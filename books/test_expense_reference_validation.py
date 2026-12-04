import json
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import Client

from books.tests import BaseAccountingTestCase
from books.models import Account, BankAccount, BankTransaction, Expense, JournalItem, UserProfile


class ExpenseReferenceValidationTests(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.client = Client()
        self.expense_user = User.objects.create_user(username='exp_admin_user', password='TestPassword123!', is_staff=True, is_superuser=False)
        UserProfile.objects.create(user=self.expense_user, organization=self.org, role=UserProfile.ADMIN)
        self.client.force_login(self.expense_user)
        session = self.client.session
        session['active_org_id'] = self.org.id
        session.save()
        self.expense_data = {
            'number': 'EXP-REFERENCE-001',
            'date': '2026-11-11',
            'expense_account': self.gl_exp.pk,
            'amount': '100.00',
            'gst_rate': '18',
            'paid_through': 'Bank Account',
        }

    def create_expense(self, reference, extra=None):
        payload = {**self.expense_data, 'reference': reference, **(extra or {})}
        return self.client.post(
            '/api/expenses/',
            data=json.dumps(payload),
            content_type='application/json',
            HTTP_X_ORGANIZATION_ID=str(self.org.id),
        )

    def test_create_rejects_unsupported_reference_characters(self):
        response = self.create_expense('#@4567665fgbfgtsgvvts')
        self.assertEqual(response.status_code, 400)
        self.assertIn('reference', response.json()['errors'])
        self.assertFalse(Expense.objects.filter(reference='#@4567665fgbfgtsgvvts').exists())

    def test_create_accepts_common_reference_formats(self):
        response = self.create_expense('Receipt #401 / INV-2026.11_A (2):B')

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()['reference'], 'Receipt #401 / INV-2026.11_A (2):B')

    def test_update_rejects_invalid_reference_and_preserves_saved_value(self):
        response = self.create_expense('Receipt #401')
        self.assertEqual(response.status_code, 201)
        expense_id = response.json()['id']

        update_response = self.client.put(
            f'/api/expenses/{expense_id}/',
            data=json.dumps({'reference': '#@4567665fgbfgtsgvvts'}),
            content_type='application/json',
            HTTP_X_ORGANIZATION_ID=str(self.org.id),
        )

        self.assertEqual(update_response.status_code, 400)
        self.assertIn('reference', update_response.json()['errors'])
        expense = Expense.objects.get(pk=expense_id)
        self.assertEqual(expense.reference, 'Receipt #401')

    def test_update_accepts_common_reference_formats(self):
        response = self.create_expense('Receipt #401')
        self.assertEqual(response.status_code, 201)
        expense_id = response.json()['id']
        new_reference = 'VENDOR/2026-27_001.2'

        update_response = self.client.put(
            f'/api/expenses/{expense_id}/',
            data=json.dumps({'reference': new_reference}),
            content_type='application/json',
            HTTP_X_ORGANIZATION_ID=str(self.org.id),
        )

        self.assertEqual(update_response.status_code, 200)
        self.assertEqual(update_response.json()['reference'], new_reference)

    def test_expense_bank_account_updates_balance_journal_and_bank_history(self):
        original_balance = self.bank_hdfc.current_balance
        response = self.create_expense(
            'BANK-EXP-1',
            {'bank_account_id': self.bank_hdfc.pk},
        )

        self.assertEqual(response.status_code, 201, response.content)
        expense = Expense.objects.get(pk=response.json()['id'])
        self.assertEqual(expense.bank_account, self.bank_hdfc)
        self.assertEqual(response.json()['paid_through'], self.bank_hdfc.name)
        self.bank_hdfc.refresh_from_db()
        self.assertEqual(self.bank_hdfc.current_balance, original_balance - expense.total)
        self.assertEqual(self.bank_hdfc.bank_balance, original_balance - expense.total)

        bank_transaction = BankTransaction.objects.get(
            matched_entity_type='expense', matched_entity_id=expense.pk
        )
        self.assertEqual(bank_transaction.bank_account, self.bank_hdfc)
        self.assertEqual(bank_transaction.withdrawal, expense.total)
        self.assertEqual(bank_transaction.transaction_type, 'Expense')

        bank_credit = JournalItem.objects.get(
            journal__reference=expense.number, account=self.gl_cash
        )
        self.assertEqual(bank_credit.credit, expense.total)

    def test_expense_update_and_delete_reverse_selected_bank_movements(self):
        icici_ledger = Account.objects.create(
            organization=self.org,
            code='1011',
            name='ICICI Bank Ledger',
            account_type='asset',
        )
        self.bank_icici.gl_account = icici_ledger
        self.bank_icici.save(update_fields=['gl_account'])
        created = self.create_expense('BANK-EXP-2', {'bank_account_id': self.bank_hdfc.pk})
        self.assertEqual(created.status_code, 201, created.content)
        expense_id = created.json()['id']

        moved = self.client.put(
            f'/api/expenses/{expense_id}/',
            data=json.dumps({'bank_account_id': self.bank_icici.pk}),
            content_type='application/json',
            HTTP_X_ORGANIZATION_ID=str(self.org.id),
        )
        self.assertEqual(moved.status_code, 200, moved.content)
        self.bank_hdfc.refresh_from_db()
        self.bank_icici.refresh_from_db()
        self.assertEqual(self.bank_hdfc.current_balance, Decimal('250000.00'))
        self.assertEqual(self.bank_icici.current_balance, Decimal('100000.00') - Decimal('118.00'))
        self.assertEqual(
            JournalItem.objects.get(
                journal__reference=Expense.objects.get(pk=expense_id).number,
                account=icici_ledger,
            ).credit,
            Decimal('118.00'),
        )
        self.assertEqual(
            BankTransaction.objects.filter(matched_entity_type='expense', matched_entity_id=expense_id).count(),
            1,
        )
        self.assertEqual(
            BankTransaction.objects.get(matched_entity_type='expense', matched_entity_id=expense_id).bank_account,
            self.bank_icici,
        )

        deleted = self.client.delete(
            f'/api/expenses/{expense_id}/',
            HTTP_X_ORGANIZATION_ID=str(self.org.id),
        )
        self.assertEqual(deleted.status_code, 204, deleted.content)
        self.bank_icici.refresh_from_db()
        self.assertEqual(self.bank_icici.current_balance, Decimal('100000.00'))
        self.assertFalse(BankTransaction.objects.filter(matched_entity_type='expense', matched_entity_id=expense_id).exists())

    def test_expense_bank_lookup_excludes_inactive_and_archived_accounts(self):
        inactive = BankAccount.objects.create(
            organization=self.org,
            name='Inactive account',
            bank_name='Example Bank',
            account_number='999900001111',
            active=False,
        )
        archived = BankAccount.objects.create(
            organization=self.org,
            name='Archived account',
            bank_name='Example Bank',
            account_number='999900002222',
            is_archived=True,
        )
        response = self.client.get(
            '/api/lookup/bank-accounts/',
            HTTP_X_ORGANIZATION_ID=str(self.org.id),
        )

        self.assertEqual(response.status_code, 200)
        account_ids = {row['id'] for row in response.json()}
        self.assertIn(self.bank_hdfc.pk, account_ids)
        self.assertNotIn(inactive.pk, account_ids)
        self.assertNotIn(archived.pk, account_ids)
        bank_display = next(row['display_name'] for row in response.json() if row['id'] == self.bank_hdfc.pk)
        self.assertIn('••••5678', bank_display)
        self.assertNotIn(self.bank_hdfc.account_number, bank_display)

        rejected = self.create_expense(
            'INACTIVE-BANK',
            {'bank_account_id': inactive.pk},
        )
        self.assertEqual(rejected.status_code, 400)
        self.assertIn('bank_account_id', rejected.json()['errors'])

    def test_expense_rejects_bank_account_without_current_organization(self):
        unscoped = BankAccount.objects.create(
            name='Unscoped account',
            bank_name='Example Bank',
            account_number='999900003333',
        )
        response = self.create_expense(
            'OTHER-ORG-BANK',
            {'bank_account_id': unscoped.pk},
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('bank_account_id', response.json()['errors'])
        self.assertFalse(Expense.objects.filter(reference='OTHER-ORG-BANK').exists())

        unscoped_ledger = Account.objects.create(
            code='8888',
            name='Unscoped bank ledger',
            account_type='asset',
        )
        invalid_link = BankAccount.objects.create(
            organization=self.org,
            name='Invalid ledger link',
            bank_name='Example Bank',
            account_number='999900004444',
            gl_account=unscoped_ledger,
        )
        response = self.create_expense(
            'OTHER-ORG-LEDGER',
            {'bank_account_id': invalid_link.pk},
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('bank_account_id', response.json()['errors'])
        self.assertFalse(Expense.objects.filter(reference='OTHER-ORG-LEDGER').exists())
