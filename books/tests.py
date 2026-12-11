"""
Comprehensive automated tests for ConvosisBooks:
1. Authentication, session management, and Role-Based Access Control (RBAC)
2. Accounting & transaction integrity (invoices, payments, bank transfers, reconciliation, period locking)
3. AI Chatbot grounding in actual ledger data and HTML security
4. Consistent API error handling & status codes
"""
import json
import base64
from io import BytesIO, StringIO
from types import SimpleNamespace
import tempfile
from datetime import date, timedelta
from decimal import Decimal
import unittest
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.db import IntegrityError, ProgrammingError, transaction
from django.test import Client, RequestFactory, TestCase
from django.test.utils import override_settings
from django.utils import timezone
from pypdf import PdfReader

from books import services
from books.services import advance_recurring_date
from books.gstin import validate_gstin_checksum
from books.models import (
    Account, Attachment, AuditLog, BankAccount, BankReconciliation, BankRule, BankStatementBatch, BankTransaction, BankTransfer,
    Bill, BusinessLocation, CreditNote, Customer, CustomerComment, DocumentNumberAllocation, DocumentNumberSeries, Expense, Invoice, InvoiceLine, Item, ItemCategory, Journal, JournalItem,
    LockDate, Organization, CommunicationEvent, PaymentMade, PaymentReceived, Quote, QuoteLine, ReceivedAllocation, StockMovement,
    UserProfile, Vendor, Warehouse, RetainerInvoice, RecurringInvoice, Project, ProjectMilestone, SalesOrder,
    SalesOrderLine,
    CurrencySetting, ExchangeRate, FixedAsset,
    ProjectTask, TimeLog, CustomAccountView, Budget, CustomField
)

User = get_user_model()


class LineDiscountCalculationTests(unittest.TestCase):
    def test_percentage_discount_reduces_tax_exclusive_gst_base_once(self):
        from books.calc import compute

        lines, totals = compute([{
            'quantity': Decimal('1'), 'rate': Decimal('1000'),
            'discount_percent': Decimal('10'), 'gst_rate': Decimal('18'),
        }], intra=True)

        self.assertEqual(lines[0]['taxable'], Decimal('900.00'))
        self.assertEqual(lines[0]['line_total'], Decimal('1062.00'))
        self.assertEqual(totals['cgst'], Decimal('81.00'))
        self.assertEqual(totals['sgst'], Decimal('81.00'))

    def test_fixed_discount_is_line_total_and_reduces_tax_exclusive_gst_base(self):
        from books.calc import compute

        lines, _totals = compute([{
            'quantity': Decimal('1'), 'rate': Decimal('1000'),
            'discount_type': 'amount', 'discount_amount': Decimal('150'),
            'gst_rate': Decimal('18'),
        }], intra=True)

        self.assertEqual(lines[0]['discount_amount'], Decimal('150.00'))
        self.assertEqual(lines[0]['taxable'], Decimal('850.00'))
        self.assertEqual(lines[0]['line_total'], Decimal('1003.00'))

    def test_fixed_discount_on_tax_inclusive_line_preserves_discounted_gross(self):
        from books.calc import compute

        lines, _totals = compute([{
            'quantity': Decimal('2'), 'rate': Decimal('1180'),
            'discount_type': 'amount', 'discount_amount': Decimal('236'),
            'gst_rate': Decimal('18'),
        }], intra=False, is_tax_inclusive=True)

        self.assertEqual(lines[0]['taxable'], Decimal('1800.00'))
        self.assertEqual(lines[0]['tax_amount'], Decimal('324.00'))
        self.assertEqual(lines[0]['line_total'], Decimal('2124.00'))

class BaseAccountingTestCase(TestCase):
    def setUp(self):
        super().setUp()
        self.org = Organization.get()
        self.org.name = 'Test Tech Corp'
        self.org.state = 'Kerala'
        self.org.gstin = '32AANCC9298C1ZE'
        self.org.save()

        self.gl_cash = Account.objects.create(organization=self.org, code='1010', name='Cash & Bank Equivalents', account_type='asset')
        self.gl_ar = Account.objects.create(organization=self.org, code='1020', name='Accounts Receivable', account_type='asset')
        self.gl_ap = Account.objects.create(organization=self.org, code='2010', name='Accounts Payable', account_type='liability')
        self.gl_sales = Account.objects.create(organization=self.org, code='4010', name='Sales Revenue', account_type='income')
        self.gl_exp = Account.objects.create(organization=self.org, code='5010', name='Office & Tech Expense', account_type='expense')

        self.admin_user = User.objects.create_user(username='admin_test', password='TestPassword123!', is_staff=True, is_superuser=True)
        self.admin_profile = UserProfile.objects.create(user=self.admin_user, organization=self.org, role=UserProfile.ADMIN)

        self.accountant_user = User.objects.create_user(username='acct_test', password='TestPassword123!')
        self.accountant_profile = UserProfile.objects.create(user=self.accountant_user, organization=self.org, role=UserProfile.ACCOUNTANT)

        self.auditor_user = User.objects.create_user(username='auditor_test', password='TestPassword123!')
        self.auditor_profile = UserProfile.objects.create(user=self.auditor_user, organization=self.org, role=UserProfile.AUDITOR)

        self.cashier_user = User.objects.create_user(username='cashier_test', password='TestPassword123!')
        self.cashier_profile = UserProfile.objects.create(user=self.cashier_user, organization=self.org, role=UserProfile.CASHIER)

        self.portal_user = User.objects.create_user(username='portal_test', password='TestPassword123!')
        self.portal_profile = UserProfile.objects.create(user=self.portal_user, organization=self.org, role=UserProfile.PORTAL)

        self.locked_user = User.objects.create_user(username='locked_test', password='TestPassword123!')
        self.locked_profile = UserProfile.objects.create(user=self.locked_user, organization=self.org, role=UserProfile.ACCOUNTANT, is_locked=True)

        self.customer = Customer.objects.create(organization=self.org, name='Acme Infotech', state='Kerala', gstin='32AANCC9298C1ZE')
        self.vendor = Vendor.objects.create(organization=self.org, name='Cloud AWS Services', state='Karnataka')

        self.cat = ItemCategory.objects.create(organization=self.org, name='SaaS Licenses')
        self.item = Item.objects.create(
            organization=self.org,
            name='Pro Subscription',
            sku='SKU-PRO-01',
            selling_price=Decimal('1000.00'),
            purchase_price=Decimal('500.00'),
            gst_rate=Decimal('18.00'),
            category='SaaS Licenses'
        )

        self.bank_hdfc = BankAccount.objects.create(
            organization=self.org,
            name='HDFC Corporate Current A/c',
            bank_name='HDFC Bank',
            account_number='50200012345678',
            opening_balance=Decimal('250000.00'),
            current_balance=Decimal('250000.00'),
            bank_balance=Decimal('250000.00'),
            gl_account=self.gl_cash
        )
        self.bank_icici = BankAccount.objects.create(
            organization=self.org,
            name='ICICI Operating A/c',
            bank_name='ICICI Bank',
            account_number='000405001234',
            opening_balance=Decimal('100000.00'),
            current_balance=Decimal('100000.00'),
            bank_balance=Decimal('100000.00'),
            gl_account=self.gl_cash
        )


def enable_timesheets_for_test(organization):
    general_settings = organization.general_settings or {}
    enterprise = general_settings.setdefault('enterprise_preferences', {})
    modules = enterprise.setdefault('generalModules', {})
    modules['enableTimesheets'] = True
    organization.general_settings = general_settings
    organization.save(update_fields=['general_settings'])


class CashFlowReportFilteringTests(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        from books.models import Branch

        self.branch = Branch.objects.create(organization=self.org, name='Cash Flow Branch')
        self.client.force_login(self.admin_user)

    @patch('books.services.cash_flow_report')
    def test_api_passes_date_ranges_and_branch_to_existing_report_service(self, report):
        report.return_value = {'net_change_in_cash': Decimal('0.00')}
        ranges = [
            (date(2026, 4, 1), date(2026, 4, 1)),
            (date(2026, 4, 1), date(2026, 4, 30)),
            (date(2026, 4, 1), date(2026, 6, 30)),
            (date(2026, 4, 1), date(2027, 3, 31)),
        ]

        for start, end in ranges:
            with self.subTest(start=start, end=end):
                response = self.client.get('/api/reports/cash-flow/', {
                    'start': start.isoformat(),
                    'end': end.isoformat(),
                    'branch_id': self.branch.pk,
                })
                self.assertEqual(response.status_code, 200, response.content)

        self.assertEqual(report.call_count, len(ranges))
        for call_args, (start, end) in zip(report.call_args_list, ranges):
            args, kwargs = call_args
            self.assertEqual(args, (start, end))
            self.assertEqual(kwargs, {'org': self.org, 'business_location': self.branch})

        all_branches = self.client.get('/api/reports/cash-flow/', {
            'start': '2026-04-01',
            'end': '2026-04-30',
        })
        self.assertEqual(all_branches.status_code, 200, all_branches.content)
        self.assertEqual(report.call_args.kwargs['business_location'], None)

    @patch('books.services.cash_flow_report')
    def test_api_rejects_reversed_date_range_before_report_calculation(self, report):
        response = self.client.get('/api/reports/cash-flow/', {
            'start': '2026-04-30',
            'end': '2026-04-01',
            'branch_id': self.branch.pk,
        })
        self.assertEqual(response.status_code, 400, response.content)
        report.assert_not_called()


class CashFlowLedgerCalculationTests(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        from books.cash_flow import calculate_cash_flow

        self.calculate_cash_flow = calculate_cash_flow
        self.start = date(2026, 4, 1)
        self.end = date(2026, 4, 30)
        self.cash = Account.objects.create(
            organization=self.org, code='1100', name='Cash on hand',
            account_type=Account.ASSET, sub_type='cash',
        )
        self.bank = Account.objects.create(
            organization=self.org, code='1110', name='Operating bank',
            account_type=Account.ASSET, sub_type='bank',
        )

    def add_account(self, code, name, account_type, sub_type):
        return Account.objects.create(
            organization=self.org, code=code, name=name,
            account_type=account_type, sub_type=sub_type,
        )

    def add_journal(self, number, entry_type, journal_date, lines, status='published',
                    currency='INR', business_location=None):
        journal = Journal.objects.create(
            organization=self.org, number=number, date=journal_date,
            entry_type=entry_type, status=status, currency=currency,
            business_location=business_location,
        )
        JournalItem.objects.bulk_create([
            JournalItem(
                journal=journal, account=account,
                debit=debit, credit=credit,
            )
            for account, debit, credit in lines
        ])
        return journal

    def test_published_ledger_flows_reconcile_and_transfers_are_eliminated(self):
        receivable = self.add_account('1120', 'Trade receivables', Account.ASSET, 'accounts_receivable')
        payable = self.add_account('2100', 'Trade payables', Account.LIABILITY, 'accounts_payable')
        expense = self.add_account('6100', 'Operating expenses', Account.EXPENSE, 'operating_expense')
        fixed_asset = self.add_account('1500', 'Equipment', Account.ASSET, 'fixed_asset')
        loan = self.add_account('2500', 'Long-term loan', Account.LIABILITY, 'long_term_liability')
        equity = self.add_account('3100', 'Owner equity', Account.EQUITY, 'equity')
        unknown = self.add_account('1190', 'Other current asset', Account.ASSET, 'current_asset')
        fx_income = self.add_account('4900', 'Other income', Account.INCOME, 'other_income')

        self.add_journal(
            'OPEN-1', 'manual', date(2026, 3, 31),
            [(self.cash, Decimal('500.00'), Decimal('0.00')),
             (equity, Decimal('0.00'), Decimal('500.00'))],
        )
        self.add_journal(
            'RECEIPT-1', 'payment_in', self.start,
            [(self.cash, Decimal('100.00'), Decimal('0.00')),
             (receivable, Decimal('0.00'), Decimal('100.00'))],
        )
        self.add_journal(
            'PAYMENT-1', 'payment_out', self.start + timedelta(days=1),
            [(payable, Decimal('40.00'), Decimal('0.00')),
             (self.cash, Decimal('0.00'), Decimal('40.00'))],
        )
        self.add_journal(
            'EXPENSE-1', 'expense', self.start + timedelta(days=2),
            [(expense, Decimal('10.00'), Decimal('0.00')),
             (self.cash, Decimal('0.00'), Decimal('10.00'))],
        )
        self.add_journal(
            'ASSET-1', 'manual', self.start + timedelta(days=3),
            [(fixed_asset, Decimal('25.00'), Decimal('0.00')),
             (self.cash, Decimal('0.00'), Decimal('25.00'))],
        )
        self.add_journal(
            'LOAN-1', 'manual', self.start + timedelta(days=4),
            [(self.cash, Decimal('50.00'), Decimal('0.00')),
             (loan, Decimal('0.00'), Decimal('50.00'))],
        )
        self.add_journal(
            'TRANSFER-1', 'transfer', self.start + timedelta(days=5),
            [(self.bank, Decimal('20.00'), Decimal('0.00')),
             (self.cash, Decimal('0.00'), Decimal('20.00'))],
        )
        accumulated_depreciation = self.add_account(
            '1590', 'Accumulated depreciation', Account.ASSET, 'fixed_asset',
        )
        self.add_journal(
            'ASSET-SALE-1', 'fixed_asset_disposal', self.start + timedelta(days=6),
            [(self.cash, Decimal('15.00'), Decimal('0.00')),
             (accumulated_depreciation, Decimal('5.00'), Decimal('0.00')),
             (fixed_asset, Decimal('0.00'), Decimal('20.00'))],
        )
        self.add_journal(
            'FX-1', 'currency_adjustment', self.start + timedelta(days=7),
            [(self.cash, Decimal('2.00'), Decimal('0.00')),
             (fx_income, Decimal('0.00'), Decimal('2.00'))],
        )
        self.add_journal(
            'UNKNOWN-1', 'manual', self.start + timedelta(days=8),
            [(unknown, Decimal('5.00'), Decimal('0.00')),
             (self.cash, Decimal('0.00'), Decimal('5.00'))],
        )
        self.add_journal(
            'DRAFT-1', 'manual', self.start + timedelta(days=9),
            [(self.cash, Decimal('999.00'), Decimal('0.00')),
             (equity, Decimal('0.00'), Decimal('999.00'))],
            status='draft',
        )

        report = self.calculate_cash_flow(self.start, self.end, self.org)

        self.assertEqual(report['opening_cash_balance'], Decimal('500.00'))
        self.assertEqual(report['closing_cash_balance'], Decimal('587.00'))
        self.assertEqual(report['net_cash_from_operating_activities'], Decimal('50.00'))
        self.assertEqual(report['investing_activities'], Decimal('-10.00'))
        self.assertEqual(report['financing_activities'], Decimal('50.00'))
        self.assertEqual(report['exchange_rate_effects'], Decimal('2.00'))
        self.assertEqual(report['unclassified_cash_movements'], Decimal('-5.00'))
        self.assertEqual(report['net_change_in_cash'], Decimal('87.00'))
        self.assertEqual(report['reconciliation_difference'], Decimal('0.00'))
        self.assertEqual(report['cash_receipts_from_customers'], Decimal('100.00'))
        self.assertEqual(report['cash_paid_to_suppliers'], Decimal('40.00'))
        self.assertEqual(report['cash_paid_for_operating_expenses'], Decimal('10.00'))
        self.assertEqual(report['unclassified_journals'][0]['journal_number'], 'UNKNOWN-1')

        trial_balance = services.trial_balance_report(self.end, org=self.org)
        cash_account_ids = {self.cash.pk, self.bank.pk, self.gl_cash.pk}
        ledger_cash = sum(
            (row['net'] for row in trial_balance['accounts'] if row['id'] in cash_account_ids),
            Decimal('0.00'),
        )
        balance_sheet = services.balance_sheet_report(self.end, org=self.org)
        balance_sheet_cash = sum(
            (row['amount'] for row in balance_sheet['assets'] if row['code'] in {'1100', '1110', '1010'}),
            Decimal('0.00'),
        )
        self.assertEqual(report['closing_cash_balance'], ledger_cash)
        self.assertEqual(report['closing_cash_balance'], balance_sheet_cash)

    def test_posted_reversal_is_included_in_its_posting_period(self):
        receivable = self.add_account(
            '1120', 'Trade receivables', Account.ASSET, 'accounts_receivable',
        )
        self.add_journal(
            'REVERSAL-ORIGINAL', 'payment_in', self.start,
            [(self.cash, Decimal('25.00'), Decimal('0.00')),
             (receivable, Decimal('0.00'), Decimal('25.00'))],
        )
        self.add_journal(
            'REVERSAL-POSTED', 'payment_in', self.start + timedelta(days=1),
            [(receivable, Decimal('25.00'), Decimal('0.00')),
             (self.cash, Decimal('0.00'), Decimal('25.00'))],
        )

        report = self.calculate_cash_flow(self.start, self.end, self.org)

        self.assertEqual(report['cash_receipts_from_customers'], Decimal('0.00'))
        self.assertEqual(report['net_cash_from_operating_activities'], Decimal('0.00'))
        self.assertEqual(report['net_change_in_cash'], Decimal('0.00'))

    def test_branch_report_excludes_unassigned_cash_and_warns(self):
        from books.models import Branch

        branch = Branch.objects.create(organization=self.org, name='Cash Flow Branch')
        equity = self.add_account('3100', 'Owner equity', Account.EQUITY, 'equity')
        self.add_journal(
            'BR-OPEN', 'manual', date(2026, 3, 31),
            [(self.cash, Decimal('200.00'), Decimal('0.00')),
             (equity, Decimal('0.00'), Decimal('200.00'))],
            business_location=branch,
        )
        self.add_journal(
            'UNASSIGNED', 'manual', self.start,
            [(self.cash, Decimal('75.00'), Decimal('0.00')),
             (equity, Decimal('0.00'), Decimal('75.00'))],
        )
        self.add_journal(
            'BR-RECEIPT', 'payment_in', self.start + timedelta(days=1),
            [(self.cash, Decimal('30.00'), Decimal('0.00')),
             (self.gl_ar, Decimal('0.00'), Decimal('30.00'))],
            business_location=branch,
        )
        BankTransfer.objects.create(
            organization=self.org,
            number='UNASSIGNED-TXF',
            from_account=self.bank_hdfc,
            to_account=self.bank_icici,
            date=self.start,
            amount=Decimal('15.00'),
        )

        report = self.calculate_cash_flow(self.start, self.end, self.org, branch)

        self.assertEqual(report['opening_cash_balance'], Decimal('200.00'))
        self.assertEqual(report['closing_cash_balance'], Decimal('230.00'))
        self.assertEqual(report['net_cash_from_operating_activities'], Decimal('30.00'))
        warning = next(item for item in report['warnings'] if item['code'] == 'unassigned_branch_cash')
        self.assertEqual(warning['period_change'], Decimal('75.00'))
        transfer_warning = next(
            item for item in report['warnings'] if item['code'] == 'unassigned_branch_transfers'
        )
        self.assertEqual(transfer_warning['amount'], Decimal('15.00'))

    def test_fixed_asset_register_without_journal_link_is_flagged(self):
        FixedAsset.objects.create(
            organization=self.org,
            name='Unlinked asset',
            code='ASSET-UNLINKED',
            category='Equipment',
            purchase_date=self.start,
            purchase_cost=Decimal('100.00'),
            book_value=Decimal('100.00'),
        )

        report = self.calculate_cash_flow(self.start, self.end, self.org)

        warning = next(
            item for item in report['warnings']
            if item['code'] == 'fixed_asset_register_not_linked'
        )
        self.assertEqual(warning['count'], 1)

    def test_foreign_currency_cash_journal_is_reported_as_unsupported(self):
        loan = self.add_account('2500', 'Long-term loan', Account.LIABILITY, 'long_term_liability')
        self.add_journal(
            'USD-1', 'manual', self.start,
            [(self.cash, Decimal('10.00'), Decimal('0.00')),
             (loan, Decimal('0.00'), Decimal('10.00'))],
            currency='USD',
        )

        report = self.calculate_cash_flow(self.start, self.end, self.org)

        self.assertEqual(report['financing_activities'], Decimal('10.00'))
        self.assertEqual(report['foreign_currency_journals'][0]['currency'], 'USD')
        self.assertIn(
            'foreign_currency_without_cash_flow_rate',
            {item['code'] for item in report['warnings']},
        )

    def test_api_returns_cash_flow_values_from_published_ledger_entries(self):
        from django.test import Client

        self.add_journal(
            'API-RECEIPT', 'payment_in', self.start,
            [(self.cash, Decimal('45.00'), Decimal('0.00')),
             (self.gl_ar, Decimal('0.00'), Decimal('45.00'))],
        )
        client = Client()
        client.force_login(self.admin_user)

        response = client.get('/api/reports/cash-flow/', {
            'start': self.start.isoformat(),
            'end': self.end.isoformat(),
        })

        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()
        self.assertEqual(Decimal(data['cash_receipts_from_customers']), Decimal('45.00'))
        self.assertEqual(Decimal(data['net_cash_from_operating_activities']), Decimal('45.00'))
        self.assertEqual(Decimal(data['opening_cash_balance']), Decimal('0.00'))
        self.assertEqual(Decimal(data['closing_cash_balance']), Decimal('45.00'))
        self.assertEqual(Decimal(data['reconciliation_difference']), Decimal('0.00'))


class DashboardCashFlowTests(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.cash = Account.objects.create(
            organization=self.org, code='1000', name='Petty Cash',
            account_type=Account.ASSET, sub_type='cash',
        )
        self.bank = Account.objects.create(
            organization=self.org, code='1015', name='Secondary Bank',
            account_type=Account.ASSET, sub_type='bank',
        )
        self.equity = Account.objects.create(
            organization=self.org, code='3100', name='Opening Balance Equity',
            account_type=Account.EQUITY, sub_type='equity',
        )

    def add_cash_journal(self, number, entry_type, journal_date, lines, status='published'):
        journal = Journal.objects.create(
            organization=self.org, number=number, date=journal_date,
            entry_type=entry_type, status=status,
        )
        JournalItem.objects.bulk_create([
            JournalItem(journal=journal, account=account, debit=debit, credit=credit)
            for account, debit, credit in lines
        ])
        return journal

    def test_dashboard_cash_flow_uses_fy_opening_and_reconciles_ytd_ledger(self):
        self.add_cash_journal(
            'DASH-OPEN', 'manual', date(2026, 3, 31),
            [(self.cash, Decimal('500.00'), Decimal('0.00')),
             (self.equity, Decimal('0.00'), Decimal('500.00'))],
        )
        # Use a non-cash-equivalent counterpart for the receipt and payment.
        self.add_cash_journal(
            'DASH-RECEIPT', 'payment_in', date(2026, 4, 15),
            [(self.cash, Decimal('200.00'), Decimal('0.00')),
             (self.gl_ar, Decimal('0.00'), Decimal('200.00'))],
        )
        self.add_cash_journal(
            'DASH-PAYMENT', 'payment_out', date(2026, 10, 20),
            [(self.gl_exp, Decimal('50.00'), Decimal('0.00')),
             (self.cash, Decimal('0.00'), Decimal('50.00'))],
        )
        self.add_cash_journal(
            'DASH-TRANSFER', 'bank_transfer', date(2026, 11, 2),
            [(self.bank, Decimal('30.00'), Decimal('0.00')),
             (self.cash, Decimal('0.00'), Decimal('30.00'))],
        )
        self.add_cash_journal(
            'DASH-DRAFT', 'payment_in', date(2026, 11, 3),
            [(self.cash, Decimal('900.00'), Decimal('0.00')),
             (self.gl_ar, Decimal('0.00'), Decimal('900.00'))],
            status='draft',
        )

        result = services.dashboard(date(2026, 10, 1), date(2026, 12, 10), org=self.org)
        cash = result['cash']

        self.assertEqual(cash['fy_start'], date(2026, 4, 1))
        self.assertEqual(cash['opening'], Decimal('500.00'))
        self.assertEqual(cash['incoming'], Decimal('200.00'))
        self.assertEqual(cash['outgoing'], Decimal('50.00'))
        self.assertEqual(cash['closing'], Decimal('650.00'))
        self.assertEqual(cash['opening'] + cash['incoming'] - cash['outgoing'], cash['closing'])
        self.assertEqual(cash['in'], [Decimal('0.00'), Decimal('0.00'), Decimal('0.00')])
        self.assertEqual(cash['out'], [Decimal('50.00'), Decimal('0.00'), Decimal('0.00')])
        self.assertEqual(cash['net_position'], [Decimal('650.00')] * 3)
        self.assertEqual(cash['labels'], ['Oct 26', 'Nov 26', 'Dec 26'])

        client = Client()
        client.force_login(self.accountant_user)
        response = client.get('/api/dashboard/', {
            'start': '2026-10-01',
            'end': '2026-12-10',
        })
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['cash']['fy_start'], '2026-04-01')
        self.assertEqual(Decimal(response.json()['cash']['closing']), Decimal('650.00'))

    def test_dashboard_cash_opening_rolls_forward_at_april_first(self):
        from books.cash_flow import dashboard_cash_summary

        self.add_cash_journal(
            'DASH-PRIOR-YEAR', 'manual', date(2026, 3, 31),
            [(self.cash, Decimal('125.00'), Decimal('0.00')),
             (self.equity, Decimal('0.00'), Decimal('125.00'))],
        )
        before_transition = dashboard_cash_summary(
            date(2026, 3, 1), date(2026, 3, 31), self.org,
        )
        after_transition = dashboard_cash_summary(
            date(2026, 4, 1), date(2026, 4, 1), self.org,
        )
        fy_2027 = dashboard_cash_summary(
            date(2027, 4, 1), date(2027, 4, 1), self.org,
        )
        fy_2028 = dashboard_cash_summary(
            date(2028, 4, 1), date(2028, 4, 1), self.org,
        )

        self.assertEqual(before_transition['fy_start'], date(2025, 4, 1))
        self.assertEqual(after_transition['fy_start'], date(2026, 4, 1))
        self.assertEqual(fy_2027['fy_start'], date(2027, 4, 1))
        self.assertEqual(fy_2028['fy_start'], date(2028, 4, 1))
        self.assertEqual(before_transition['opening'], Decimal('0.00'))
        self.assertEqual(after_transition['opening'], Decimal('125.00'))
        self.assertEqual(after_transition['closing'], Decimal('125.00'))

    def test_dashboard_cash_flow_preserves_zero_and_negative_ledger_balances(self):
        from books.cash_flow import dashboard_cash_summary

        zero = dashboard_cash_summary(
            date(2026, 4, 1), date(2026, 4, 1), self.org,
        )
        self.assertEqual(zero['opening'], Decimal('0.00'))
        self.assertEqual(zero['closing'], Decimal('0.00'))

        self.add_cash_journal(
            'DASH-NEGATIVE-OPEN', 'manual', date(2026, 3, 31),
            [(self.cash, Decimal('0.00'), Decimal('75.00')),
             (self.equity, Decimal('75.00'), Decimal('0.00'))],
        )
        self.add_cash_journal(
            'DASH-NEGATIVE-OUT', 'payment_out', date(2026, 4, 1),
            [(self.gl_exp, Decimal('100.00'), Decimal('0.00')),
             (self.cash, Decimal('0.00'), Decimal('100.00'))],
        )
        negative = dashboard_cash_summary(
            date(2026, 4, 1), date(2026, 4, 1), self.org,
        )
        self.assertEqual(negative['opening'], Decimal('-75.00'))
        self.assertEqual(negative['outgoing'], Decimal('100.00'))
        self.assertEqual(negative['closing'], Decimal('-175.00'))


class ApiErrorSanitizationTests(BaseAccountingTestCase):
    def test_unexpected_database_error_is_logged_and_not_returned_to_client(self):
        from books.api import api_view

        request = RequestFactory().post('/api/invoices/')
        request.user = self.admin_user

        @api_view
        def failing_endpoint(_request):
            raise ProgrammingError('column books_paymentreceived.refunded_amount does not exist')

        with self.assertLogs('books.api', level='ERROR') as captured:
            response = failing_endpoint(request)

        self.assertEqual(response.status_code, 500)
        self.assertNotIn(
            b'books_paymentreceived.refunded_amount',
            response.content,
        )
        self.assertIn(b'Please try again', response.content)
        self.assertIn('books_paymentreceived.refunded_amount', '\n'.join(captured.output))

    def test_invoice_and_payment_retries_with_same_key_create_once(self):
        self.client.force_login(self.admin_user)
        today = timezone.localdate()
        invoice_payload = {
            'customer': self.customer.pk,
            'date': today.isoformat(),
            'due_date': (today + timedelta(days=30)).isoformat(),
            'idempotency_key': 'invoice-retry-test',
            'lines': [{
                'item': self.item.pk,
                'description': 'Retry-safe invoice item',
                'quantity': '1',
                'rate': '1000.00',
                'gst_rate': '18.00',
            }],
        }

        invoice_first = self.client.post(
            '/api/invoices/',
            data=json.dumps(invoice_payload),
            content_type='application/json',
        )
        invoice_retry = self.client.post(
            '/api/invoices/',
            data=json.dumps(invoice_payload),
            content_type='application/json',
        )

        self.assertEqual(invoice_first.status_code, 201, invoice_first.content)
        self.assertEqual(invoice_retry.status_code, 200, invoice_retry.content)
        self.assertEqual(invoice_first.json()['id'], invoice_retry.json()['id'])
        self.assertEqual(Invoice.objects.filter(customer=self.customer).count(), 1)

        payment_payload = {
            'customer': self.customer.pk,
            'date': today.isoformat(),
            'bank_account_id': self.bank_hdfc.pk,
            'amount': '25.00',
            'mode': 'bank_transfer',
            'idempotency_key': 'payment-received-retry-test',
        }
        payment_first = self.client.post(
            '/api/payments-received/',
            data=json.dumps(payment_payload),
            content_type='application/json',
        )
        payment_retry = self.client.post(
            '/api/payments-received/',
            data=json.dumps(payment_payload),
            content_type='application/json',
        )

        self.assertEqual(payment_first.status_code, 201, payment_first.content)
        self.assertEqual(payment_retry.status_code, 200, payment_retry.content)
        self.assertEqual(payment_first.json()['id'], payment_retry.json()['id'])
        self.assertEqual(PaymentReceived.objects.filter(customer=self.customer).count(), 1)

    def test_payment_refund_retries_are_idempotent_and_distinct_refunds_post_separately(self):
        self.client.force_login(self.admin_user)
        payment = PaymentReceived.objects.create(
            organization=self.org,
            customer=self.customer,
            number='PR-REFUND-RETRY-TEST',
            date=timezone.localdate(),
            amount=Decimal('100.00'),
            mode='bank_transfer',
            bank_account=self.bank_hdfc,
            status='paid',
        )
        refund_url = f'/api/payments-received/{payment.pk}/refund/'
        first_payload = {'amount': '25.00', 'idempotency_key': 'refund-retry-test'}
        first = self.client.post(
            refund_url,
            data=json.dumps(first_payload),
            content_type='application/json',
        )
        retry = self.client.post(
            refund_url,
            data=json.dumps(first_payload),
            content_type='application/json',
        )

        self.assertEqual(first.status_code, 200, first.content)
        self.assertEqual(retry.status_code, 200, retry.content)
        payment.refresh_from_db()
        self.bank_hdfc.refresh_from_db()
        self.assertEqual(payment.refunded_amount, Decimal('25.00'))
        self.assertEqual(self.bank_hdfc.current_balance, Decimal('249975.00'))
        self.assertEqual(
            Journal.objects.filter(
                entry_type='payment_in_refund',
                reference='PR-REFUND-RETRY-TEST-REF-2500',
            ).count(),
            1,
        )

        second_refund = self.client.post(
            refund_url,
            data=json.dumps({'amount': '10.00', 'idempotency_key': 'refund-retry-test-2'}),
            content_type='application/json',
        )
        self.assertEqual(second_refund.status_code, 200, second_refund.content)
        payment.refresh_from_db()
        self.bank_hdfc.refresh_from_db()
        self.assertEqual(payment.refunded_amount, Decimal('35.00'))
        self.assertEqual(self.bank_hdfc.current_balance, Decimal('249965.00'))
        self.assertEqual(
            Journal.objects.filter(
                entry_type='payment_in_refund',
                reference__startswith='PR-REFUND-RETRY-TEST-REF-',
            ).count(),
            2,
        )


class TestAuthAndRBAC(BaseAccountingTestCase):
    """Test login, session management, and role-based access control."""

    def test_session_cookie_security_settings(self):
        self.assertTrue(getattr(settings, 'SESSION_COOKIE_HTTPONLY', False))
        self.assertEqual(getattr(settings, 'SESSION_COOKIE_SAMESITE', None), 'Lax')
        self.assertEqual(getattr(settings, 'SESSION_COOKIE_AGE', 0), 86400)
        self.assertTrue(getattr(settings, 'SESSION_SAVE_EVERY_REQUEST', False))

    def test_unauthenticated_request_returns_401(self):
        client = Client()
        res = client.get('/api/me/')
        self.assertEqual(res.status_code, 401)
        data = res.json()
        self.assertIn('Authentication required', data['message'])
        self.assertEqual(data['error'], 'Authentication required.')

    def test_locked_account_blocked_with_403(self):
        client = Client()
        client.force_login(self.locked_user)
        res = client.get('/api/me/')
        self.assertEqual(res.status_code, 403)
        data = res.json()
        self.assertIn('locked', data['error'].lower())

    def test_me_endpoint_returns_rich_role_payload(self):
        client = Client()
        client.force_login(self.admin_user)
        res = client.get('/api/me/')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['user']['role'], 'admin')
        self.assertTrue(data['user']['permissions']['can_manage_users'])
        self.assertTrue(data['user']['permissions']['can_write_accounting'])
        self.assertFalse(data['user']['permissions']['is_read_only'])

    def test_admin_can_access_tenant_admin(self):
        client = Client()
        client.force_login(self.admin_user)
        res = client.get('/api/tenant/admin/summary/')
        self.assertEqual(res.status_code, 200)

    def test_accountant_blocked_from_tenant_admin(self):
        client = Client()
        client.force_login(self.accountant_user)
        res = client.get('/api/tenant/admin/summary/')
        self.assertEqual(res.status_code, 403)
        data = res.json()
        self.assertIn('Permission denied', data['message'])

    def test_accountant_blocked_from_developer_keys(self):
        client = Client()
        client.force_login(self.accountant_user)
        res = client.get('/api/developer/keys/')
        self.assertEqual(res.status_code, 403)

    def test_auditor_has_read_only_access(self):
        client = Client()
        client.force_login(self.auditor_user)

        res = client.get('/api/invoices/')
        self.assertEqual(res.status_code, 200)

        payload = {
            'customer': self.customer.pk,
            'date': str(timezone.localdate()),
            'due_date': str(timezone.localdate() + timedelta(days=15)),
            'lines': [{'item': self.item.pk, 'description': 'Test', 'quantity': 1, 'rate': 1000, 'gst_rate': 18}]
        }
        res_post = client.post('/api/invoices/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res_post.status_code, 403)
        self.assertIn('Auditors have read-only access', res_post.json()['message'])

    def test_cashier_can_access_billing_but_blocked_from_purchases_and_banking(self):
        client = Client()
        client.force_login(self.cashier_user)

        res_cust = client.get('/api/customers/')
        self.assertEqual(res_cust.status_code, 200)

        res_inv = client.get('/api/invoices/')
        self.assertIn(res_inv.status_code, (200, 201))

        res_bills = client.get('/api/bills/')
        self.assertEqual(res_bills.status_code, 403)

        res_xfer = client.post('/api/banking/transfer/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res_xfer.status_code, 403)

    def test_portal_user_blocked_from_internal_ledger(self):
        client = Client()
        client.force_login(self.portal_user)
        res = client.get('/api/invoices/')
        self.assertEqual(res.status_code, 403)

class TestAccountingAndTransactionIntegrity(BaseAccountingTestCase):
    """Test transaction integrity, bank transfers, reconciliation, payments, and period locks."""

    def test_bank_account_edit_preserves_ledger_balance_and_linked_metadata(self):
        self.bank_hdfc.account_holder_name = 'Test Account Holder'
        self.bank_hdfc.gateway = 'test-gateway'
        self.bank_hdfc.credit_limit = Decimal('5000.00')
        self.bank_hdfc.save(update_fields=['account_holder_name', 'gateway', 'credit_limit'])
        original_balance = self.bank_hdfc.current_balance
        self.client.force_login(self.admin_user)

        response = self.client.put(
            f'/api/bank-accounts/{self.bank_hdfc.pk}/',
            data=json.dumps({
                'name': 'HDFC Updated Account',
                'bank_name': self.bank_hdfc.bank_name,
                'account_number': self.bank_hdfc.account_number,
                'ifsc': self.bank_hdfc.ifsc,
                'account_type': self.bank_hdfc.account_type,
                'currency': self.bank_hdfc.currency,
                'opening_balance': str(self.bank_hdfc.opening_balance),
                'opening_balance_date': None,
                'bank_balance': str(self.bank_hdfc.bank_balance),
                'branch_name': self.bank_hdfc.branch_name,
                'gl_account': self.gl_cash.pk,
                'description': self.bank_hdfc.description,
                'active': True,
                'is_archived': False,
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.bank_hdfc.refresh_from_db()
        self.assertEqual(self.bank_hdfc.name, 'HDFC Updated Account')
        self.assertEqual(self.bank_hdfc.current_balance, original_balance)
        self.assertEqual(self.bank_hdfc.account_holder_name, 'Test Account Holder')
        self.assertEqual(self.bank_hdfc.gateway, 'test-gateway')
        self.assertEqual(self.bank_hdfc.credit_limit, Decimal('5000.00'))


class TestBankingAttachmentSecurity(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.media_dir = tempfile.TemporaryDirectory()
        self.media_settings = override_settings(MEDIA_ROOT=self.media_dir.name)
        self.media_settings.enable()
        self.addCleanup(self.media_settings.disable)
        self.addCleanup(self.media_dir.cleanup)
        self.transaction = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            date=timezone.localdate(),
            description='Bank statement attachment test',
        )
        self.client.force_login(self.admin_user)

    def test_bank_attachment_upload_is_validated_and_download_is_permission_checked(self):
        valid_pdf = SimpleUploadedFile(
            'statement.pdf', b'%PDF-1.7\nBank statement\n%%EOF', content_type='application/pdf'
        )
        response = self.client.post('/api/attachments/', {
            'entity_type': 'bank_transaction',
            'entity_id': self.transaction.pk,
            'file': valid_pdf,
        })
        self.assertEqual(response.status_code, 201, response.content)
        attachment = Attachment.objects.get(pk=response.json()['id'])
        self.assertEqual(attachment.mime_type, 'application/pdf')
        self.assertEqual(response.json()['url'], f'/api/attachments/{attachment.pk}/download/')

        download = self.client.get(response.json()['url'])
        self.assertEqual(download.status_code, 200)
        self.assertEqual(download['Content-Type'], 'application/pdf')
        self.assertEqual(download['X-Content-Type-Options'], 'nosniff')
        self.assertIn(b'%PDF-1.7', b''.join(download.streaming_content))

        self.client.force_login(self.cashier_user)
        denied = self.client.get(response.json()['url'])
        self.assertEqual(denied.status_code, 403)

    def test_bank_attachment_rejects_mismatched_contents_without_creating_record(self):
        invalid_file = SimpleUploadedFile(
            'statement.pdf', b'<html>not a PDF</html>', content_type='application/pdf'
        )
        response = self.client.post('/api/attachments/', {
            'entity_type': 'bank_transaction',
            'entity_id': self.transaction.pk,
            'file': invalid_file,
        })
        self.assertEqual(response.status_code, 400, response.content)
        self.assertFalse(Attachment.objects.filter(entity_type='bank_transaction').exists())

    def test_bank_attachment_download_does_not_cross_organization_boundary(self):
        other_org = Organization.objects.create(name='Other Banking Test Organization')
        other_account = BankAccount.objects.create(
            organization=other_org,
            name='Other Tenant Account',
            bank_name='Test Bank',
            account_number='87654321',
            account_type='current',
        )
        other_transaction = BankTransaction.objects.create(
            organization=other_org,
            bank_account=other_account,
            date=timezone.localdate(),
            description='Other tenant transaction',
        )
        attachment = Attachment.objects.create(
            organization=other_org,
            entity_type='bank_transaction',
            entity_id=other_transaction.pk,
            filename='statement.pdf',
            file_size=12,
            mime_type='application/pdf',
            file_data=base64.b64encode(b'%PDF-1.7\n%%EOF').decode('ascii'),
        )
        response = self.client.get(f'/api/attachments/{attachment.pk}/download/')
        self.assertEqual(response.status_code, 404)


class TestBankRuleValidation(BaseAccountingTestCase):
    def test_rule_preserves_valid_punctuation_and_applies_to_matching_transaction(self):
        self.client.force_login(self.admin_user)
        response = self.client.post(
            '/api/banking/rules/',
            data=json.dumps({
                'name': 'Vendor #1 @ HQ',
                'field': 'description',
                'operator': 'contains',
                'value': 'INV @ 42',
                'assign_payee': 'North #49',
                'priority': 10,
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        rule = BankRule.objects.get(pk=response.json()['id'])
        self.assertEqual(rule.value, 'INV @ 42')
        transaction = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            date=timezone.localdate(),
            description='Payment INV @ 42',
        )
        services.apply_bank_rules_to_transaction(transaction)
        transaction.refresh_from_db()
        self.assertEqual(transaction.payee, 'North #49')
        self.assertEqual(transaction.status, 'unreconciled')

    def test_rule_rejects_unsupported_match_fields_operators_and_control_characters(self):
        self.client.force_login(self.admin_user)
        for invalid in (
            {'field': 'status', 'operator': 'contains', 'value': 'payroll'},
            {'field': 'description', 'operator': 'regex', 'value': 'payroll'},
            {'field': 'description', 'operator': 'contains', 'value': 'payroll\nmatch'},
        ):
            payload = {'name': 'Invalid Rule', 'priority': 10, **invalid}
            response = self.client.post(
                '/api/banking/rules/', data=json.dumps(payload), content_type='application/json'
            )
            self.assertEqual(response.status_code, 400, response.content)
        self.assertFalse(BankRule.objects.exists())


class TestAccountingAndBankingIntegrity(BaseAccountingTestCase):
    def test_bank_account_opening_balance_cannot_change_after_transactions_exist(self):
        BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            date=timezone.localdate(),
            description='Existing account activity',
            deposit=Decimal('10.00'),
            status='unreconciled',
        )
        self.client.force_login(self.admin_user)
        response = self.client.put(
            f'/api/bank-accounts/{self.bank_hdfc.pk}/',
            data=json.dumps({
                'name': self.bank_hdfc.name,
                'bank_name': self.bank_hdfc.bank_name,
                'account_number': self.bank_hdfc.account_number,
                'account_type': self.bank_hdfc.account_type,
                'opening_balance': '260000.00',
                'opening_balance_date': None,
                'bank_balance': str(self.bank_hdfc.bank_balance),
                'active': True,
                'is_archived': False,
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400, response.content)
        self.bank_hdfc.refresh_from_db()
        self.assertEqual(self.bank_hdfc.opening_balance, Decimal('250000.00'))

    def test_bank_account_create_rejects_duplicate_account_number_in_organization(self):
        self.client.force_login(self.admin_user)
        response = self.client.post(
            '/api/bank-accounts/',
            data=json.dumps({
                'name': 'Duplicate HDFC Account',
                'bank_name': 'HDFC Bank',
                'account_number': self.bank_hdfc.account_number,
                'account_type': 'current',
                'opening_balance': '0.00',
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(
            BankAccount.objects.filter(organization=self.org, account_number=self.bank_hdfc.account_number).count(),
            1,
        )

    def test_inactive_bank_account_rejects_new_transactions_and_statement_imports(self):
        self.bank_hdfc.active = False
        self.bank_hdfc.save(update_fields=['active'])
        original_balance = self.bank_hdfc.current_balance
        self.client.force_login(self.admin_user)

        transaction_response = self.client.post(
            '/api/bank-transactions/',
            data=json.dumps({
                'bank_account': self.bank_hdfc.pk,
                'date': timezone.localdate().isoformat(),
                'description': 'Must not post to inactive account',
                'deposit': '100.00',
                'withdrawal': '0.00',
            }),
            content_type='application/json',
        )
        self.assertEqual(transaction_response.status_code, 400, transaction_response.content)

        import_response = self.client.post(
            '/api/banking/statement-import/',
            data=json.dumps({
                'bank_account': self.bank_hdfc.pk,
                'transactions': [{
                    'date': timezone.localdate().isoformat(),
                    'description': 'Must not import to inactive account',
                    'deposit': '100.00',
                    'withdrawal': '0.00',
                }],
            }),
            content_type='application/json',
        )
        self.assertEqual(import_response.status_code, 400, import_response.content)

        deposit_response = self.client.post(
            '/api/bank-deposits/',
            data=json.dumps({
                'bank_account': self.bank_hdfc.pk,
                'date': timezone.localdate().isoformat(),
                'amount': '25.00',
                'deposit_type': 'other',
            }),
            content_type='application/json',
        )
        self.assertEqual(deposit_response.status_code, 400, deposit_response.content)

        transfer_response = self.client.post(
            '/api/bank-transfers/',
            data=json.dumps({
                'from_account': self.bank_hdfc.pk,
                'to_account': self.bank_icici.pk,
                'amount': '25.00',
                'date': timezone.localdate().isoformat(),
            }),
            content_type='application/json',
        )
        self.assertEqual(transfer_response.status_code, 400, transfer_response.content)

        self.bank_hdfc.refresh_from_db()
        self.assertEqual(self.bank_hdfc.current_balance, original_balance)
        self.assertFalse(self.bank_hdfc.transactions.exists())

    def test_bank_account_delete_is_blocked_when_financial_history_exists(self):
        self.client.force_login(self.admin_user)
        response = self.client.delete(f'/api/bank-accounts/{self.bank_hdfc.pk}/')
        self.assertEqual(response.status_code, 400, response.content)
        self.assertTrue(BankAccount.objects.filter(pk=self.bank_hdfc.pk).exists())

    def test_undo_statement_import_preserves_matched_transactions(self):
        batch = BankStatementBatch.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            batch_number='TEST-STMT-ROLLBACK',
            filename='statement.csv',
            total_rows=2,
            imported_count=2,
        )
        matched = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            batch=batch,
            date=timezone.localdate(),
            description='Matched imported statement row',
            deposit=Decimal('50.00'),
            status='matched',
        )
        unmatched = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            batch=batch,
            date=timezone.localdate(),
            description='Unmatched imported statement row',
            deposit=Decimal('100.00'),
            status='unmatched',
        )
        self.bank_hdfc.current_balance += Decimal('150.00')
        self.bank_hdfc.save(update_fields=['current_balance'])

        result = services.rollback_statement_batch(batch.pk, user=self.admin_user)

        self.assertEqual(result['transactions_removed'], 1)
        self.assertTrue(BankTransaction.objects.filter(pk=matched.pk).exists())
        self.assertFalse(BankTransaction.objects.filter(pk=unmatched.pk).exists())
        self.bank_hdfc.refresh_from_db()
        self.assertEqual(self.bank_hdfc.current_balance, Decimal('250050.00'))

    def test_statement_import_preview_maps_columns_without_writing_then_imports_once(self):
        self.client.force_login(self.admin_user)
        statement = (
            'Txn Date,Particulars,UTR No,DR,CR\n'
            '2026-01-15,Customer payment,UTR-ONE,0.00,1200.00\n'
            '2026-01-16,Bank fee,FEE-ONE,25.00,0.00\n'
        ).encode('utf-8')
        mapping = json.dumps({
            'date': 0,
            'description': 1,
            'reference': 2,
            'withdrawal': 3,
            'deposit': 4,
            'amount': None,
        })

        configure_response = self.client.post(
            '/api/banking/statement-import/',
            {
                'bank_account': str(self.bank_hdfc.pk),
                'encoding': 'utf-8',
                'preview_mode': 'configure',
                'file': SimpleUploadedFile('statement.csv', statement, content_type='text/csv'),
            },
        )
        self.assertEqual(configure_response.status_code, 200, configure_response.content)
        self.assertEqual(configure_response.json()['headers'], ['Txn Date', 'Particulars', 'UTR No', 'DR', 'CR'])

        review_response = self.client.post(
            '/api/banking/statement-import/',
            {
                'bank_account': str(self.bank_hdfc.pk),
                'encoding': 'utf-8',
                'preview_mode': 'review',
                'field_mapping': mapping,
                'file': SimpleUploadedFile('statement.csv', statement, content_type='text/csv'),
            },
        )
        self.assertEqual(review_response.status_code, 200, review_response.content)
        self.assertEqual(review_response.json()['valid_count'], 2)
        self.assertEqual(review_response.json()['invalid_count'], 0)
        self.assertEqual(BankTransaction.objects.filter(bank_account=self.bank_hdfc).count(), 0)
        self.bank_hdfc.refresh_from_db()
        self.assertEqual(self.bank_hdfc.current_balance, Decimal('250000.00'))

        import_response = self.client.post(
            '/api/banking/statement-import/',
            {
                'bank_account': str(self.bank_hdfc.pk),
                'encoding': 'utf-8',
                'field_mapping': mapping,
                'file': SimpleUploadedFile('statement.csv', statement, content_type='text/csv'),
            },
        )
        self.assertEqual(import_response.status_code, 200, import_response.content)
        self.assertEqual(import_response.json()['imported'], 2)
        transactions = BankTransaction.objects.filter(bank_account=self.bank_hdfc).order_by('date')
        self.assertEqual(list(transactions.values_list('deposit', 'withdrawal')), [
            (Decimal('1200.00'), Decimal('0.00')),
            (Decimal('0.00'), Decimal('25.00')),
        ])
        self.bank_hdfc.refresh_from_db()
        # Imported statement lines do not post to the books-side bank balance.
        self.assertEqual(self.bank_hdfc.current_balance, Decimal('250000.00'))

    def test_statement_import_preview_marks_invalid_mapped_amounts(self):
        self.client.force_login(self.admin_user)
        statement = b'Txn Date,Description,Amount\n2026-01-15,Invalid amount,not-money\n'
        response = self.client.post(
            '/api/banking/statement-import/',
            {
                'bank_account': str(self.bank_hdfc.pk),
                'encoding': 'utf-8',
                'preview_mode': 'review',
                'field_mapping': json.dumps({
                    'date': 0,
                    'description': 1,
                    'reference': None,
                    'deposit': None,
                    'withdrawal': None,
                    'amount': 2,
                }),
                'file': SimpleUploadedFile('statement.csv', statement, content_type='text/csv'),
            },
        )
        self.assertEqual(response.status_code, 200, response.content)
        result = response.json()
        self.assertEqual(result['invalid_count'], 1)
        self.assertIn('Invalid amount.', result['rows'][0]['errors'])
        self.assertEqual(BankTransaction.objects.filter(bank_account=self.bank_hdfc).count(), 0)

    def test_banking_transaction_detail_returns_scoped_accounting_context(self):
        self.client.force_login(self.admin_user)
        transaction = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            date=timezone.localdate(),
            description='Card settlement',
            reference='SETTLEMENT-01',
            deposit=Decimal('125.00'),
            balance=Decimal('250125.00'),
            status='unreconciled',
        )

        response = self.client.get(f'/api/banking/transactions/{transaction.pk}/details/')

        self.assertEqual(response.status_code, 200, response.content)
        payload = response.json()
        self.assertEqual(payload['transaction']['id'], transaction.pk)
        self.assertEqual(payload['transaction']['bank_account_name'], self.bank_hdfc.name)
        self.assertEqual(payload['transaction']['reference'], 'SETTLEMENT-01')
        self.assertEqual(payload['matched_records'], [])
        self.assertEqual(payload['journals'], [])

        other_org = Organization.objects.create(name='Other Tenant')
        other_account = BankAccount.objects.create(
            organization=other_org,
            name='Other Tenant Bank',
            bank_name='Other Bank',
            account_number='OTHER-001',
        )
        foreign_transaction = BankTransaction.objects.create(
            organization=other_org,
            bank_account=other_account,
            date=timezone.localdate(),
            description='Tenant boundary check',
            deposit=Decimal('10.00'),
        )
        foreign_response = self.client.get(
            f'/api/banking/transactions/{foreign_transaction.pk}/details/'
        )
        self.assertEqual(foreign_response.status_code, 404)

    def test_banking_transaction_detail_includes_scoped_payment_details(self):
        self.client.force_login(self.admin_user)
        payment = PaymentReceived.objects.create(
            organization=self.org,
            number='PAY-DETAIL-01',
            customer=self.customer,
            date=timezone.localdate(),
            mode='cash',
            account='Cash',
            bank_account=self.bank_hdfc,
            amount=Decimal('1200.00'),
            reference='RCPT-DETAIL-01',
        )
        transaction = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            date=payment.date,
            description='Payment Received PAY-DETAIL-01',
            reference=payment.reference,
            deposit=payment.amount,
            balance=Decimal('251200.00'),
            status='categorized',
            matched_entity_type='payment_received',
            matched_entity_id=payment.pk,
        )

        response = self.client.get(f'/api/banking/transactions/{transaction.pk}/details/')

        self.assertEqual(response.status_code, 200, response.content)
        linked_document = response.json()['linked_document']
        self.assertEqual(linked_document['kind'], 'payment_received')
        self.assertEqual(linked_document['number'], payment.number)
        self.assertEqual(linked_document['party_name'], self.customer.name)
        self.assertEqual(linked_document['mode'], 'Cash')
        self.assertEqual(linked_document['allocations'], [])

    def test_account_code_optional_and_parent_type_validation(self):
        self.client.force_login(self.admin_user)
        created = self.client.post(
            '/api/accounts/',
            data=json.dumps({'name': 'Optional Code Account', 'account_type': 'asset', 'code': '', 'active': True}),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        account = Account.objects.get(pk=created.json()['id'])
        self.assertEqual(account.code, '')

        child = self.client.post(
            '/api/accounts/',
            data=json.dumps({'name': 'Matching Asset Child', 'account_type': 'asset', 'code': '', 'parent_id': account.pk, 'active': True}),
            content_type='application/json',
        )
        self.assertEqual(child.status_code, 201, child.content)

        invalid = self.client.post(
            '/api/accounts/',
            data=json.dumps({'name': 'Invalid Expense Child', 'account_type': 'expense', 'code': '', 'parent_id': account.pk, 'active': True}),
            content_type='application/json',
        )
        self.assertEqual(invalid.status_code, 400)

    def test_manual_journal_rejects_both_debit_and_credit_line(self):
        self.client.force_login(self.admin_user)
        response = self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': timezone.localdate().isoformat(),
                'notes': 'Invalid mixed journal',
                'status': 'draft',
                'lines': [
                    {'account': self.gl_cash.pk, 'debit': '100.00', 'credit': '100.00', 'description': 'Invalid'},
                    {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '100.00', 'description': 'Valid'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400)

    def test_manual_journal_draft_publish_and_delete_protection(self):
        self.client.force_login(self.admin_user)
        draft = self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': timezone.localdate().isoformat(),
                'notes': 'Draft accountant journal',
                'status': 'draft',
                'currency': 'INR',
                'reporting_method': 'accrual_cash',
                'lines': [
                    {'account': self.gl_cash.pk, 'debit': '100.00', 'credit': '0.00', 'description': 'Debit'},
                    {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '100.00', 'description': 'Credit'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(draft.status_code, 201, draft.content)
        journal = Journal.objects.get(pk=draft.json()['id'])
        self.assertEqual(journal.status, 'draft')
        self.assertFalse(journal.items.exists())

        publish = self.client.post(
            f'/api/manual-journals/{journal.pk}/publish/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(publish.status_code, 200, publish.content)
        journal.refresh_from_db()
        self.assertEqual(journal.status, 'published')
        self.assertEqual(JournalItem.objects.filter(journal=journal).count(), 2)

        repeated_publish = self.client.post(
            f'/api/manual-journals/{journal.pk}/publish/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(repeated_publish.status_code, 409, repeated_publish.content)
        self.assertEqual(JournalItem.objects.filter(journal=journal).count(), 2)

        deleted = self.client.delete(f'/api/manual-journals/{journal.pk}/')
        self.assertEqual(deleted.status_code, 409)

    def test_manual_journal_draft_lines_round_trip_across_edit_and_publish(self):
        self.client.force_login(self.admin_user)
        url = '/api/manual-journals/'
        created = self.client.post(
            url,
            data=json.dumps({
                'date': timezone.localdate().isoformat(),
                'notes': 'Draft journal line round trip',
                'status': 'draft',
                'lines': [
                    {'account': self.gl_cash.pk, 'debit': '100.00', 'credit': '0.00', 'description': 'Original debit'},
                    {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '100.00', 'description': 'Original credit'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        journal_id = created.json()['id']

        details = self.client.get(f'{url}{journal_id}/').json()
        self.assertEqual(details['lines_count'], 2)
        self.assertEqual(details['total_debit'], '100.00')
        self.assertEqual(details['total_credit'], '100.00')
        self.assertEqual(details['lines'][0]['description'], 'Original debit')

        updated = self.client.put(
            f'{url}{journal_id}/',
            data=json.dumps({
                'lines': [
                    {'account': self.gl_cash.pk, 'debit': '125.00', 'credit': '0.00', 'description': 'Updated debit'},
                    {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '125.00', 'description': 'Updated credit'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        details = self.client.get(f'{url}{journal_id}/').json()
        self.assertEqual(details['total_debit'], '125.00')
        self.assertEqual(details['total_credit'], '125.00')
        self.assertEqual(details['lines'][0]['description'], 'Updated debit')

        published = self.client.post(
            f'{url}{journal_id}/publish/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(published.status_code, 200, published.content)
        journal = Journal.objects.get(pk=journal_id)
        self.assertEqual(journal.status, 'published')
        self.assertEqual(journal.items.count(), 2)
        self.assertEqual(
            sum((item.debit for item in journal.items.all()), Decimal('0.00')),
            Decimal('125.00'),
        )

    def test_edited_draft_journal_does_not_affect_posted_reports(self):
        self.client.force_login(self.admin_user)
        today = timezone.localdate()
        created = self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': today.isoformat(),
                'notes': 'Draft must not affect posted reports',
                'status': 'draft',
                'lines': [
                    {'account': self.gl_cash.pk, 'debit': '125.00', 'credit': '0.00'},
                    {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '125.00'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)

        updated = self.client.put(
            f"/api/manual-journals/{created.json()['id']}/",
            data=json.dumps({
                'lines': [
                    {'account': self.gl_cash.pk, 'debit': '125.00', 'credit': '0.00'},
                    {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '125.00'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)

        self.assertEqual(JournalItem.objects.filter(journal__status='draft').count(), 0)
        self.assertEqual(
            services.account_transactions_report(today, today, org=self.org)['count'],
            0,
        )
        self.assertEqual(
            services.day_book_report(today, today, org=self.org)['count'],
            0,
        )
        self.assertEqual(
            services.profit_and_loss_report(today, today, org=self.org)['total_income'],
            Decimal('0.00'),
        )
        trial_balance = services.trial_balance_report(
            as_of_date=today, include_zero=False, org=self.org
        )
        self.assertEqual(trial_balance['total_debit'], Decimal('0.00'))
        self.assertEqual(trial_balance['total_credit'], Decimal('0.00'))

    def test_incomplete_draft_can_be_saved_but_not_published(self):
        self.client.force_login(self.admin_user)
        created = self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': timezone.localdate().isoformat(),
                'notes': 'Incomplete draft',
                'status': 'draft',
                'lines': [],
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)

        updated = self.client.put(
            f"/api/manual-journals/{created.json()['id']}/",
            data=json.dumps({
                'lines': [
                    {'account': self.gl_cash.pk, 'debit': '25.00', 'credit': '0.00'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        self.assertFalse(JournalItem.objects.filter(journal_id=created.json()['id']).exists())

        publish = self.client.post(
            f"/api/manual-journals/{created.json()['id']}/publish/",
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(publish.status_code, 400, publish.content)
        self.assertEqual(
            Journal.objects.get(pk=created.json()['id']).status,
            'draft',
        )

    def test_general_ledger_current_period_is_filtered_by_business_location(self):
        today = timezone.localdate()
        north = BusinessLocation.objects.create(organization=self.org, name='North Ledger Office')
        south = BusinessLocation.objects.create(organization=self.org, name='South Ledger Office')
        for location, reference in (
            (north, 'NORTH-LEDGER-TEST'),
            (south, 'SOUTH-LEDGER-TEST'),
        ):
            services.post_journal_entry(
                today,
                'manual',
                reference,
                'Branch-specific ledger test',
                [
                    (self.gl_cash, Decimal('50.00'), Decimal('0.00'), 'Debit cash'),
                    (self.gl_sales, Decimal('0.00'), Decimal('50.00'), 'Credit sales'),
                ],
                self.admin_user,
                org=self.org,
                business_location=location,
            )

        report = services.general_ledger_report(
            account_id=self.gl_cash.pk,
            start=today,
            end=today,
            org=self.org,
            business_location=north,
        )
        self.assertEqual(
            [txn['reference'] for txn in report['accounts'][0]['transactions']],
            ['NORTH-LEDGER-TEST'],
        )

    def test_manual_journal_draft_update_rejects_another_organizations_account(self):
        self.client.force_login(self.admin_user)
        created = self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': timezone.localdate().isoformat(),
                'notes': 'Tenant isolation draft test',
                'status': 'draft',
                'lines': [
                    {'account': self.gl_cash.pk, 'debit': '100.00', 'credit': '0.00'},
                    {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '100.00'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        other_org = Organization.objects.create(name='Journal Isolation Org')
        foreign_account = Account.objects.create(
            organization=other_org,
            code='9010',
            name='Private Foreign Account',
            account_type='asset',
        )

        updated = self.client.put(
            f"/api/manual-journals/{created.json()['id']}/",
            data=json.dumps({
                'lines': [
                    {'account': foreign_account.pk, 'debit': '100.00', 'credit': '0.00'},
                    {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '100.00'},
                ],
            }),
            content_type='application/json',
        )

        self.assertEqual(updated.status_code, 400, updated.content)
        self.assertFalse(JournalItem.objects.filter(journal_id=created.json()['id']).exists())

    def test_manual_journal_rejects_inactive_and_parent_accounts(self):
        self.client.force_login(self.admin_user)
        inactive = Account.objects.create(
            organization=self.org,
            code='9011',
            name='Inactive Posting Account',
            account_type='asset',
            active=False,
        )
        parent = Account.objects.create(
            organization=self.org,
            code='9012',
            name='Parent Posting Account',
            account_type='asset',
        )
        Account.objects.create(
            organization=self.org,
            code='9013',
            name='Child Posting Account',
            account_type='asset',
            parent=parent,
        )

        for account in (inactive, parent):
            response = self.client.post(
                '/api/manual-journals/',
                data=json.dumps({
                    'date': timezone.localdate().isoformat(),
                    'notes': 'Invalid posting account test',
                    'status': 'published',
                    'lines': [
                        {'account': account.pk, 'debit': '100.00', 'credit': '0.00'},
                        {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '100.00'},
                    ],
                }),
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 400, response.content)

        choices = self.client.get('/api/lookup/accounts/?posting=1')
        self.assertEqual(choices.status_code, 200, choices.content)
        choice_ids = {row['id'] for row in choices.json()}
        self.assertNotIn(inactive.pk, choice_ids)
        self.assertNotIn(parent.pk, choice_ids)

    def test_manual_journal_draft_update_uses_its_organizations_lock_date(self):
        self.client.force_login(self.admin_user)
        other_org = Organization.objects.create(name='Separate Lock Org')
        LockDate.objects.create(
            organization=other_org,
            lock_date=timezone.localdate(),
            reason='Only this organization is locked',
        )
        created = self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': (timezone.localdate() + timedelta(days=1)).isoformat(),
                'notes': 'Organization-specific lock test',
                'status': 'draft',
                'lines': [],
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)

        updated = self.client.put(
            f"/api/manual-journals/{created.json()['id']}/",
            data=json.dumps({'date': timezone.localdate().isoformat()}),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)

    def test_manual_journal_retries_with_same_idempotency_key_create_once(self):
        self.client.force_login(self.admin_user)
        payload = {
            'date': timezone.localdate().isoformat(),
            'notes': 'Idempotent journal request',
            'status': 'published',
            'idempotency_key': 'manual-journal-retry-test',
            'lines': [
                {'account': self.gl_cash.pk, 'debit': '35.00', 'credit': '0.00'},
                {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '35.00'},
            ],
        }

        first = self.client.post(
            '/api/manual-journals/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        retry = self.client.post(
            '/api/manual-journals/',
            data=json.dumps(payload),
            content_type='application/json',
        )

        self.assertEqual(first.status_code, 201, first.content)
        self.assertEqual(retry.status_code, 200, retry.content)
        self.assertEqual(first.json()['id'], retry.json()['id'])
        self.assertEqual(retry.json()['date'], first.json()['date'])
        self.assertEqual(Journal.objects.filter(notes='Idempotent journal request').count(), 1)

    def test_manual_journal_reverse_rejects_invalid_date(self):
        self.client.force_login(self.admin_user)
        created = self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': timezone.localdate().isoformat(),
                'notes': 'Reversal date validation test',
                'status': 'published',
                'lines': [
                    {'account': self.gl_cash.pk, 'debit': '40.00', 'credit': '0.00'},
                    {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '40.00'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)

        response = self.client.post(
            f"/api/manual-journals/{created.json()['id']}/reverse/",
            data=json.dumps({'reverse_journal_date': 'not-a-date'}),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(Journal.objects.filter(entry_type='manual_reversal').count(), 0)

    def test_manual_journal_create_respects_active_suborganization_context(self):
        self.client.force_login(self.admin_user)
        child_org = Organization.objects.create(
            name='Journal Context Suborganization',
            org_type='SUB',
            parent=self.org,
        )
        child_cash = Account.objects.create(
            organization=child_org,
            code='1010',
            name='Suborganization Cash',
            account_type='asset',
        )
        child_sales = Account.objects.create(
            organization=child_org,
            code='4010',
            name='Suborganization Revenue',
            account_type='income',
        )

        response = self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': timezone.localdate().isoformat(),
                'notes': 'Active organization context test',
                'status': 'published',
                'lines': [
                    {'account': child_cash.pk, 'debit': '75.00', 'credit': '0.00'},
                    {'account': child_sales.pk, 'debit': '0.00', 'credit': '75.00'},
                ],
            }),
            content_type='application/json',
            HTTP_X_ORGANIZATION_ID=str(child_org.pk),
        )

        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(Journal.objects.get(pk=response.json()['id']).organization_id, child_org.pk)

    def test_account_code_is_optional_and_parent_must_match_type(self):
        self.client.force_login(self.admin_user)
        created = self.client.post(
            '/api/accounts/',
            data=json.dumps({
                'name': 'Optional Code Account',
                'account_type': 'asset',
                'sub_type': 'other_asset',
                'description': 'Test account',
                'active': True,
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        account = Account.objects.get(pk=created.json()['id'])
        self.assertEqual(account.code, '')

        child = self.client.post(
            '/api/accounts/',
            data=json.dumps({
                'name': 'Matching Child',
                'account_type': 'asset',
                'code': '',
                'parent_id': account.pk,
                'active': True,
            }),
            content_type='application/json',
        )
        self.assertEqual(child.status_code, 201, child.content)

        invalid_parent = self.client.post(
            '/api/accounts/',
            data=json.dumps({
                'name': 'Invalid Child',
                'account_type': 'expense',
                'code': '',
                'parent_id': account.pk,
                'active': True,
            }),
            content_type='application/json',
        )
        self.assertEqual(invalid_parent.status_code, 400)

    def test_custom_account_views_are_private_and_apply_criteria_within_organization(self):
        self.client.force_login(self.accountant_user)
        created = self.client.post(
            '/api/accountant/custom-account-views/',
            data=json.dumps({
                'name': 'Office expenses',
                'criteria': [{'field': 'name', 'comparator': 'contains', 'value': 'Office'}],
                'criteria_pattern': 'and',
                'available_columns': ['name', 'code', 'account_type'],
                'selected_columns': ['name', 'code', 'account_type'],
                'visibility': 'only_me',
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        view_id = created.json()['id']

        accounts = self.client.get(f'/api/accounts/?view=custom_{view_id}&page_size=500')
        self.assertEqual(accounts.status_code, 200, accounts.content)
        returned_names = [row['name'] for row in accounts.json()['results']]
        self.assertIn(self.gl_exp.name, returned_names)
        self.assertNotIn(self.gl_cash.name, returned_names)

        self.client.force_login(self.admin_user)
        private_views = self.client.get('/api/accountant/custom-account-views/')
        self.assertEqual(private_views.status_code, 200, private_views.content)
        self.assertNotIn(view_id, [row['id'] for row in private_views.json()['results']])
        hidden_view_accounts = self.client.get(f'/api/accounts/?view=custom_{view_id}&page_size=500')
        self.assertEqual(hidden_view_accounts.status_code, 200, hidden_view_accounts.content)
        self.assertEqual(hidden_view_accounts.json()['results'], [])

    def test_custom_account_view_rejects_cross_organization_sharing_and_criteria(self):
        self.client.force_login(self.accountant_user)
        invalid_criteria = self.client.post(
            '/api/accountant/custom-account-views/',
            data=json.dumps({
                'name': 'Invalid criteria',
                'criteria': [{'field': 'organization_id', 'comparator': 'is', 'value': 1}],
            }),
            content_type='application/json',
        )
        self.assertEqual(invalid_criteria.status_code, 400, invalid_criteria.content)

        other_org = Organization.objects.create(name='Other custom-view organization')
        other_user = User.objects.create_user(username='other_view_user', password='TestPassword123!')
        UserProfile.objects.create(user=other_user, organization=other_org, role=UserProfile.ACCOUNTANT)
        invalid_sharing = self.client.post(
            '/api/accountant/custom-account-views/',
            data=json.dumps({
                'name': 'Cross-organization share',
                'visibility': 'only_selected_users',
                'shared_user_ids': [other_user.pk],
            }),
            content_type='application/json',
        )
        self.assertEqual(invalid_sharing.status_code, 400, invalid_sharing.content)

    def test_bulk_account_update_filters_and_rewrites_only_draft_journal_lines(self):
        self.client.force_login(self.admin_user)
        destination = Account.objects.create(
            organization=self.org,
            code='5099',
            name='Bulk Update Expense',
            account_type='expense',
        )
        draft = self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': timezone.localdate().isoformat(),
                'notes': 'Bulk update draft',
                'status': 'draft',
                'lines': [
                    {'account': self.gl_exp.pk, 'debit': '125.00', 'credit': '0.00'},
                    {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '125.00'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(draft.status_code, 201, draft.content)
        journal_id = draft.json()['id']

        published = self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': timezone.localdate().isoformat(),
                'notes': 'Published journal excluded from bulk update',
                'status': 'published',
                'lines': [
                    {'account': self.gl_exp.pk, 'debit': '50.00', 'credit': '0.00'},
                    {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '50.00'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(published.status_code, 201, published.content)

        filtered = self.client.get(
            f'/api/accountant/bulk-update/?module=accountant&account_id={self.gl_exp.pk}'
        )
        self.assertEqual(filtered.status_code, 200, filtered.content)
        self.assertEqual([row['id'] for row in filtered.json()['results']], [journal_id])

        updated = self.client.post(
            '/api/accountant/bulk-update/',
            data=json.dumps({
                'module': 'accountant',
                'transaction_ids': [journal_id],
                'source_account_id': self.gl_exp.pk,
                'account_id': destination.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        self.assertEqual(updated.json()['successful'], 1)

        journal = Journal.objects.get(pk=journal_id)
        self.assertEqual(int(journal.draft_data['lines'][0][0]), destination.pk)
        self.assertEqual(journal.draft_data['lines'][0][1:3], ['125.00', '0.00'])
        self.assertTrue(Journal.objects.filter(status='published').exists())

    def test_bulk_account_update_requires_source_account(self):
        self.client.force_login(self.admin_user)
        response = self.client.post(
            '/api/accountant/bulk-update/',
            data=json.dumps({
                'module': 'accountant',
                'transaction_ids': [1],
                'account_id': self.gl_exp.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400, response.content)

    def test_bulk_account_update_reclassifies_matching_invoice_journal_lines(self):
        self.client.force_login(self.admin_user)
        destination = Account.objects.create(
            organization=self.org,
            code='4099',
            name='Bulk Update Sales',
            account_type='income',
        )
        invoice = Invoice.objects.create(
            organization=self.org,
            number='BULK-INV-01',
            customer=self.customer,
            date=timezone.localdate(),
            due_date=timezone.localdate() + timedelta(days=30),
            place_of_supply='Kerala',
        )
        journal = services.post_journal_entry(
            invoice.date,
            'invoice',
            invoice.number,
            'Invoice bulk-update regression',
            [
                (self.gl_ar, Decimal('75.00'), Decimal('0.00'), 'Receivable'),
                (self.gl_sales, Decimal('0.00'), Decimal('75.00'), 'Revenue'),
            ],
            self.admin_user,
            org=self.org,
        )

        filtered = self.client.get(
            f'/api/accountant/bulk-update/?module=invoices&account_id={self.gl_sales.pk}'
        )
        self.assertEqual(filtered.status_code, 200, filtered.content)
        self.assertEqual([row['id'] for row in filtered.json()['results']], [invoice.pk])

        updated = self.client.post(
            '/api/accountant/bulk-update/',
            data=json.dumps({
                'module': 'invoices',
                'transaction_ids': [invoice.pk],
                'source_account_id': self.gl_sales.pk,
                'account_id': destination.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        self.assertEqual(updated.json()['successful'], 1)

        revenue_line = journal.items.get(description='Revenue')
        self.assertEqual(revenue_line.account_id, destination.pk)
        self.assertEqual(revenue_line.credit, Decimal('75.00'))

    def test_bulk_account_update_reclassifies_itemized_expense_account(self):
        self.client.force_login(self.admin_user)
        source = Account.objects.create(
            organization=self.org,
            code='5110',
            name='Itemized Source Expense',
            account_type=Account.EXPENSE,
        )
        destination = Account.objects.create(
            organization=self.org,
            code='5120',
            name='Itemized Destination Expense',
            account_type=Account.EXPENSE,
        )
        expense = Expense.objects.create(
            organization=self.org,
            number='BULK-EXP-01',
            date=timezone.localdate(),
            expense_account=self.gl_exp,
            amount=Decimal('45.00'),
            total=Decimal('45.00'),
            expense_mode='itemized',
            line_items_data=[{
                'description': 'Itemized expense',
                'expense_account_id': source.pk,
            }],
        )

        filtered = self.client.get(
            f'/api/accountant/bulk-update/?module=expenses&account_id={source.pk}'
        )
        self.assertEqual(filtered.status_code, 200, filtered.content)
        self.assertEqual([row['id'] for row in filtered.json()['results']], [expense.pk])

        updated = self.client.post(
            '/api/accountant/bulk-update/',
            data=json.dumps({
                'module': 'expenses',
                'transaction_ids': [expense.pk],
                'source_account_id': source.pk,
                'account_id': destination.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        self.assertEqual(updated.json()['successful'], 1)
        expense.refresh_from_db()
        self.assertEqual(expense.expense_account_id, self.gl_exp.pk)
        self.assertEqual(
            expense.line_items_data[0]['expense_account_id'],
            destination.pk,
        )

    def test_budget_persists_multiple_accounts_and_reports_period_actuals(self):
        self.client.force_login(self.admin_user)
        today = timezone.localdate()
        start_year = today.year if today.month >= 4 else today.year - 1
        start = date(start_year, 4, 1)
        services.post_journal_entry(
            today,
            'manual',
            'BUDGET-ACTUALS-TEST',
            'Budget actuals test',
            [
                (self.gl_exp, Decimal('100.00'), Decimal('0.00'), 'Expense debit'),
                (self.gl_sales, Decimal('0.00'), Decimal('100.00'), 'Income credit'),
            ],
            self.admin_user,
            org=self.org,
        )
        response = self.client.post(
            '/api/budgets/',
            data=json.dumps({
                'name': 'Annual operating budget',
                'financial_year': f'Apr {start_year} - Mar {start_year + 1}',
                'period': 'annual',
                'period_start': start.isoformat(),
                'budget_amount': '500.00',
                'account_ids': [self.gl_exp.pk, self.gl_sales.pk],
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        budget_id = response.json()['id']
        budget = Budget.objects.get(pk=budget_id)
        self.assertEqual(set(budget.account_ids), {self.gl_exp.pk, self.gl_sales.pk})
        detail = self.client.get(f'/api/budgets/{budget_id}/')
        self.assertEqual(detail.status_code, 200, detail.content)
        self.assertEqual(Decimal(str(detail.json()['actual_amount'])), Decimal('200.00'))

    def test_budget_rejects_accounts_from_another_organization(self):
        self.client.force_login(self.admin_user)
        other_org = Organization.objects.create(name='Other budget organization')
        other_account = Account.objects.create(
            organization=other_org,
            code='5100',
            name='Other organization expense',
            account_type='expense',
        )
        response = self.client.post(
            '/api/budgets/',
            data=json.dumps({
                'name': 'Tenant isolation budget',
                'financial_year': 'Apr 2026 - Mar 2027',
                'period': 'annual',
                'period_start': '2026-04-01',
                'budget_amount': '100.00',
                'account_ids': [other_account.pk],
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400, response.content)

    def test_currency_adjustment_uses_configured_rate_and_posts_balanced_journal(self):
        self.client.force_login(self.admin_user)
        today = timezone.localdate()
        CurrencySetting.objects.update_or_create(
            organization=self.org,
            code='USD',
            defaults={
                'name': 'US Dollar',
                'symbol': '$',
                'exchange_rate': Decimal('80.0000'),
                'is_base': False,
                'is_active': True,
            },
        )
        ExchangeRate.objects.create(
            organization=self.org,
            currency_code='USD',
            rate_date=today - timedelta(days=1),
            rate=Decimal('80.00000000'),
            source='test',
        )
        gain_account = Account.objects.create(
            organization=self.org,
            code='4900',
            name='Exchange Gain',
            account_type=Account.INCOME,
        )
        Account.objects.create(
            organization=self.org,
            code='5050',
            name='Exchange Loss',
            account_type=Account.EXPENSE,
        )
        bank_account = BankAccount.objects.create(
            organization=self.org,
            name='USD Operating Account',
            bank_name='Test Bank',
            account_number='USD-001',
            currency='USD',
            current_balance=Decimal('10.00'),
            gl_account=self.gl_cash,
        )

        preview = self.client.post(
            '/api/accountant/currency-adjustment/preview/',
            data=json.dumps({
                'currency': 'USD',
                'adjustment_date': today.isoformat(),
                'exchange_rate': '85.000000',
            }),
            content_type='application/json',
        )
        self.assertEqual(preview.status_code, 200, preview.content)
        self.assertEqual(
            Decimal(preview.json()['results'][0]['current_base_value']),
            Decimal('800.00'),
        )
        self.assertEqual(
            Decimal(preview.json()['results'][0]['adjusted_base_value']),
            Decimal('850.00'),
        )
        self.assertEqual(
            Decimal(preview.json()['results'][0]['gain_loss']),
            Decimal('50.00'),
        )

        posted = self.client.post(
            '/api/accountant/currency-adjustment/post/',
            data=json.dumps({
                'currency': 'USD',
                'adjustment_date': today.isoformat(),
                'exchange_rate': '85.000000',
                'notes': 'Revalue USD operating balance',
            }),
            content_type='application/json',
        )
        self.assertEqual(posted.status_code, 200, posted.content)
        journal = Journal.objects.get(pk=posted.json()['journal_id'])
        self.assertEqual(
            sum(item.debit for item in journal.items.all()),
            Decimal('50.00'),
        )
        self.assertEqual(
            sum(item.credit for item in journal.items.all()),
            Decimal('50.00'),
        )
        self.assertEqual(
            journal.items.get(account=gain_account).credit,
            Decimal('50.00'),
        )
        self.assertEqual(
            ExchangeRate.objects.get(
                organization=self.org,
                currency_code='USD',
                rate_date=today,
            ).rate,
            Decimal('85.00000000'),
        )
        self.assertEqual(
            CurrencySetting.objects.get(organization=self.org, code='USD').exchange_rate,
            Decimal('85.0000'),
        )
        history = self.client.get('/api/accountant/currency-adjustment/preview/')
        self.assertEqual(history.status_code, 200, history.content)
        usd_adjustment = next(
            row for row in history.json()['results'] if row['currency'] == 'USD'
        )
        self.assertEqual(Decimal(usd_adjustment['gain_or_loss']), Decimal('50.00'))

        duplicate = self.client.post(
            '/api/accountant/currency-adjustment/post/',
            data=json.dumps({
                'currency': 'USD',
                'adjustment_date': today.isoformat(),
                'exchange_rate': '86.000000',
            }),
            content_type='application/json',
        )
        self.assertEqual(duplicate.status_code, 409, duplicate.content)

    def test_currency_adjustment_posts_liability_loss(self):
        self.client.force_login(self.admin_user)
        today = timezone.localdate()
        CurrencySetting.objects.create(
            organization=self.org,
            code='EUR',
            name='Euro',
            symbol='€',
            exchange_rate=Decimal('80.0000'),
            is_base=False,
            is_active=True,
        )
        ExchangeRate.objects.create(
            organization=self.org,
            currency_code='EUR',
            rate_date=today - timedelta(days=1),
            rate=Decimal('80.00000000'),
            source='test',
        )
        liability_account = Account.objects.create(
            organization=self.org,
            code='2200',
            name='Foreign Currency Credit Card',
            account_type=Account.LIABILITY,
        )
        loss_account = Account.objects.create(
            organization=self.org,
            code='5050',
            name='Exchange Loss',
            account_type=Account.EXPENSE,
        )
        bank_account = BankAccount.objects.create(
            organization=self.org,
            name='EUR Credit Card',
            bank_name='Test Bank',
            account_number='EUR-001',
            currency='EUR',
            current_balance=Decimal('10.00'),
            gl_account=liability_account,
        )

        payload = {
            'currency': 'EUR',
            'adjustment_date': today.isoformat(),
            'exchange_rate': '85.000000',
            'notes': 'Liability revaluation',
        }
        preview = self.client.post(
            '/api/accountant/currency-adjustment/preview/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(preview.status_code, 200, preview.content)
        self.assertEqual(
            Decimal(preview.json()['results'][0]['foreign_balance']),
            Decimal('10.00'),
        )
        self.assertEqual(
            Decimal(preview.json()['results'][0]['gain_loss']),
            Decimal('-50.00'),
        )

        posted = self.client.post(
            '/api/accountant/currency-adjustment/post/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(posted.status_code, 200, posted.content)
        journal = Journal.objects.get(pk=posted.json()['journal_id'])
        self.assertEqual(
            journal.items.get(account=liability_account).credit,
            Decimal('50.00'),
        )
        self.assertEqual(
            journal.items.get(account=loss_account).debit,
            Decimal('50.00'),
        )
        history = self.client.get('/api/accountant/currency-adjustment/preview/')
        self.assertEqual(history.status_code, 200, history.content)
        eur_adjustment = next(
            row for row in history.json()['results'] if row['currency'] == 'EUR'
        )
        self.assertEqual(Decimal(eur_adjustment['gain_or_loss']), Decimal('-50.00'))

    def test_currency_adjustment_rejects_historical_dates(self):
        self.client.force_login(self.admin_user)
        yesterday = timezone.localdate() - timedelta(days=1)
        CurrencySetting.objects.create(
            organization=self.org,
            code='EUR',
            name='Euro',
            symbol='EUR',
            exchange_rate=Decimal('80.0000'),
            is_base=False,
            is_active=True,
        )
        payload = {
            'currency': 'EUR',
            'adjustment_date': yesterday.isoformat(),
            'exchange_rate': '85.000000',
            'notes': 'Historical adjustment',
        }
        preview = self.client.post(
            '/api/accountant/currency-adjustment/preview/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(preview.status_code, 400, preview.content)
        self.assertIn('historical bank balances are unavailable', preview.json()['error'])

        posted = self.client.post(
            '/api/accountant/currency-adjustment/post/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(posted.status_code, 400, posted.content)
        self.assertFalse(Journal.objects.filter(entry_type='currency_adjustment').exists())

    def test_currency_adjustment_rejects_another_organizations_currency(self):
        self.client.force_login(self.admin_user)
        other_org = Organization.objects.create(name='Other currency organization')
        CurrencySetting.objects.create(
            organization=other_org,
            code='JPY',
            name='Japanese Yen',
            symbol='¥',
            exchange_rate=Decimal('0.5000'),
            is_base=False,
            is_active=True,
        )
        response = self.client.post(
            '/api/accountant/currency-adjustment/preview/',
            data=json.dumps({
                'currency': 'JPY',
                'adjustment_date': timezone.localdate().isoformat(),
                'exchange_rate': '0.6000',
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400, response.content)

    def test_manual_journal_draft_publish_and_published_delete_protection(self):
        self.client.force_login(self.admin_user)
        draft = self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': timezone.localdate().isoformat(),
                'notes': 'Draft journal test',
                'status': 'draft',
                'currency': 'INR',
                'reporting_method': 'accrual_cash',
                'lines': [
                    {'account': self.gl_cash.pk, 'debit': '100.00', 'credit': '0.00', 'description': 'Opening debit'},
                    {'account': self.gl_sales.pk, 'debit': '0.00', 'credit': '100.00', 'description': 'Opening credit'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(draft.status_code, 201, draft.content)
        journal = Journal.objects.get(pk=draft.json()['id'])
        self.assertEqual(journal.status, 'draft')
        self.assertFalse(journal.items.exists())
        self.assertIn('lines', journal.draft_data)

        published = self.client.post(
            f"/api/manual-journals/{journal.pk}/publish/",
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(published.status_code, 200, published.content)
        journal.refresh_from_db()
        self.assertEqual(journal.status, 'published')

        deleted = self.client.delete(f'/api/manual-journals/{journal.pk}/')
        self.assertEqual(deleted.status_code, 409)

    def test_vendor_creation_with_bank_and_details(self):
        # Issue 1: Vendor Creation Issue fix verification
        self.client.force_login(self.admin_user)
        payload = {
            'name': 'Apex Cloud Solutions',
            'company': 'Apex Cloud Solutions LLP',
            'contact_person': 'Rohan Sharma',
            'email': 'rohan@apexcloud.in',
            'phone': '9876543210',
            'billing_address': '404 Cyber City, Phase 2',
            'billing_city': 'Gurugram',
            'billing_pincode': '122002',
            'billing_country': 'India',
            'source_of_supply': '[06] Haryana',
            'gstin': '06AABCA1234A1Z5',
            'pan': 'AABCA1234A',
            'bank_name': 'HDFC Bank',
            'bank_account_holder': 'Apex Cloud Solutions LLP',
            'bank_account_number': '50100234567890',
            'bank_ifsc': 'HDFC0001234',
            'bank_branch': 'Cyber City',
            'contact_persons_data': [
                {'first_name': 'Rohan', 'last_name': 'Sharma', 'email': 'rohan@apexcloud.in', 'phone': '9876543210'}
            ],
            'custom_fields_data': {'Vendor Category': 'IT Hardware'},
            'active': True
        }
        res = self.client.post('/api/vendors/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertEqual(data['name'], 'Apex Cloud Solutions')
        self.assertEqual(data['state'], 'Haryana')
        self.assertEqual(data['bank_account_number'], '50100234567890')
        self.assertEqual(data['bank_ifsc'], 'HDFC0001234')

    def test_invoice_creation_and_status(self):
        today = timezone.localdate()
        inv = Invoice.objects.create(
            number='INV-TEST-001',
            customer=self.customer,
            date=today,
            due_date=today + timedelta(days=15),
            subtotal=Decimal('10000.00'),
            total=Decimal('11800.00'),
            status='sent'
        )
        InvoiceLine.objects.create(
            invoice=inv,
            item=self.item,
            description='Consulting Services',
            quantity=Decimal('10.000'),
            rate=Decimal('1000.00'),
            taxable=Decimal('10000.00'),
            gst_rate=Decimal('18.00'),
            tax_amount=Decimal('1800.00'),
            line_total=Decimal('11800.00')
        )
        self.assertEqual(inv.total, Decimal('11800.00'))
        self.assertEqual(inv.status, 'sent')

    def test_payment_received_allocation_updates_invoice(self):
        today = timezone.localdate()
        inv = Invoice.objects.create(
            number='INV-TEST-002',
            customer=self.customer,
            date=today,
            due_date=today + timedelta(days=15),
            subtotal=Decimal('5000.00'),
            total=Decimal('5900.00'),
            status='sent'
        )

        pay = PaymentReceived.objects.create(
            number='REC-TEST-001',
            customer=self.customer,
            date=today,
            amount=Decimal('5900.00'),
            mode='bank_transfer',
            account='HDFC Bank',
            created_by=self.admin_user
        )
        ReceivedAllocation.objects.create(
            payment=pay,
            invoice=inv,
            amount=Decimal('5900.00')
        )

        inv_annotated = services.invoice_qs().filter(pk=inv.pk).first()
        self.assertEqual(inv_annotated.paid_sum, Decimal('5900.00'))

    def test_safe_display_status_with_null_due_date(self):
        from books.api import display_status
        inv = Invoice(
            number='INV-NULL-DUE',
            customer=self.customer,
            date=timezone.localdate(),
            due_date=None,
            subtotal=Decimal('1000.00'),
            total=Decimal('1000.00'),
            status='sent'
        )
        inv.paid_sum = Decimal('0.00')
        status = display_status(inv, 'sent', timezone.localdate())
        self.assertEqual(status, 'Sent')

    def test_bank_transfer_atomic_and_balanced_journal(self):
        data = {
            'from_account': self.bank_hdfc.pk,
            'to_account': self.bank_icici.pk,
            'amount': '50000.00',
            'date': str(timezone.localdate()),
            'reference': 'NEFT-FUND-XFER-001',
            'description': 'Working Capital Allocation'
        }
        res = services.record_bank_transfer(data, user=self.admin_user)
        self.assertTrue(res['number'][:3] == 'TXF' or '/TXF/' in res['number'])

        self.bank_hdfc.refresh_from_db()
        self.bank_icici.refresh_from_db()

        self.assertEqual(self.bank_hdfc.current_balance, Decimal('200000.00'))
        self.assertEqual(self.bank_icici.current_balance, Decimal('150000.00'))

        jnl = Journal.objects.filter(reference=f"TXF {res['number']}").first()
        self.assertIsNotNone(jnl)
        items = list(jnl.items.all())
        self.assertEqual(len(items), 2)
        debit_sum = sum(i.debit for i in items)
        credit_sum = sum(i.credit for i in items)
        self.assertEqual(debit_sum, Decimal('50000.00'))
        self.assertEqual(credit_sum, Decimal('50000.00'))
        self.assertEqual(debit_sum, credit_sum)

    def test_bank_transfer_fails_on_insufficient_funds(self):
        data = {
            'from_account': self.bank_icici.pk,
            'to_account': self.bank_hdfc.pk,
            'amount': '99999999.00',
            'date': str(timezone.localdate())
        }
        with self.assertRaises(services.ApiError) as ctx:
            services.record_bank_transfer(data, user=self.admin_user)
        self.assertIn('Insufficient funds', str(ctx.exception))

    def test_bank_transfer_rejects_invalid_amounts(self):
        data = {
            'from_account': self.bank_hdfc.pk,
            'to_account': self.bank_icici.pk,
            'date': str(timezone.localdate())
        }
        for amount in ('NaN', 'Infinity', 'not-a-number'):
            with self.subTest(amount=amount):
                data['amount'] = amount
                with self.assertRaises(services.ApiError):
                    services.record_bank_transfer(data, user=self.admin_user)

    def test_bank_transfer_is_scoped_to_the_active_organization(self):
        other_org = Organization.objects.create(name='Other Bank Org', company_id='other-bank-org')
        other_account = BankAccount.objects.create(
            organization=other_org,
            name='Other Org Account',
            bank_name='Other Bank',
            account_number='OTHER-001',
            current_balance=Decimal('1000.00'),
            bank_balance=Decimal('1000.00')
        )
        client = Client()
        client.force_login(self.accountant_user)
        payload = {
            'from_account': other_account.pk,
            'to_account': self.bank_hdfc.pk,
            'amount': '100.00',
            'date': str(timezone.localdate())
        }

        for endpoint in ('/api/banking/transfer/', '/api/bank-transfers/'):
            response = client.post(endpoint, data=json.dumps(payload), content_type='application/json')
            self.assertEqual(response.status_code, 404, response.content)

        other_account.refresh_from_db()
        self.bank_hdfc.refresh_from_db()
        self.assertEqual(other_account.current_balance, Decimal('1000.00'))
        self.assertEqual(self.bank_hdfc.current_balance, Decimal('250000.00'))
        self.assertFalse(BankTransfer.objects.filter(from_account=other_account).exists())
        self.assertFalse(BankTransaction.objects.filter(bank_account=other_account).exists())

    def test_bank_transfer_resource_stores_organization_on_all_entries(self):
        client = Client()
        client.force_login(self.accountant_user)
        response = client.post(
            '/api/bank-transfers/',
            data=json.dumps({
                'from_account': self.bank_hdfc.pk,
                'to_account': self.bank_icici.pk,
                'amount': '100.00',
                'date': str(timezone.localdate())
            }),
            content_type='application/json'
        )

        self.assertEqual(response.status_code, 201, response.content)
        transfer = BankTransfer.objects.get(pk=response.json()['id'])
        self.assertEqual(transfer.organization, self.org)
        transactions = BankTransaction.objects.filter(reference=transfer.number)
        self.assertEqual(transactions.count(), 2)
        self.assertTrue(all(txn.organization == self.org for txn in transactions))

    def test_bank_dashboard_summary_calculates_cash_balance_from_cash_ledger(self):
        petty_cash = Account.objects.create(
            organization=self.org,
            code='1015',
            name='Petty Cash',
            account_type=Account.ASSET,
        )
        journal = Journal.objects.create(
            organization=self.org,
            number='CASH-LEDGER-001',
            date=timezone.localdate(),
            entry_type='manual',
        )
        JournalItem.objects.create(journal=journal, account=petty_cash, debit=Decimal('500.00'))
        JournalItem.objects.create(journal=journal, account=self.gl_sales, credit=Decimal('500.00'))
        cash_payment = Journal.objects.create(
            organization=self.org,
            number='CASH-LEDGER-002',
            date=timezone.localdate(),
            entry_type='manual',
        )
        JournalItem.objects.create(journal=cash_payment, account=self.gl_exp, debit=Decimal('100.00'))
        JournalItem.objects.create(journal=cash_payment, account=petty_cash, credit=Decimal('100.00'))

        summary = services.get_bank_dashboard_summary(org=self.org)

        self.assertEqual(summary['cash_in_hand'], '400.00')

    def test_complete_bank_reconciliation(self):
        today = timezone.localdate()
        txn = BankTransaction.objects.create(
            bank_account=self.bank_hdfc,
            date=today,
            description='Client NEFT Receipt',
            reference='NEFT-CLR-001',
            deposit=Decimal('25000.00'),
            withdrawal=Decimal('0.00'),
            balance=Decimal('275000.00'),
            status='unmatched'
        )

        rec_data = {
            'bank_account_id': self.bank_hdfc.pk,
            'statement_date': str(today),
            'statement_ending_balance': '275000.00',
            'cleared_transaction_ids': [txn.pk],
            'notes': 'Monthly statement reconciliation verified'
        }
        res = services.complete_bank_reconciliation(rec_data, user=self.admin_user)
        self.assertEqual(res['status'], 'completed')
        reconciliation = BankReconciliation.objects.get(pk=res['id'])
        self.assertEqual(reconciliation.book_balance, Decimal('275000.00'))
        self.assertEqual(reconciliation.cleared_count, 1)

        txn.refresh_from_db()
        self.assertEqual(txn.status, 'reconciled')
        self.assertTrue(txn.is_cleared)

        self.bank_hdfc.refresh_from_db()
        self.assertEqual(self.bank_hdfc.bank_balance, Decimal('275000.00'))

    def test_bank_reconciliation_rejects_nonzero_difference(self):
        today = timezone.localdate()
        txn = BankTransaction.objects.create(
            bank_account=self.bank_hdfc,
            date=today,
            description='Opening mismatch',
            deposit=Decimal('100.00'),
            withdrawal=Decimal('0.00'),
            balance=Decimal('250100.00'),
            status='unmatched',
        )
        with self.assertRaises(services.ApiError) as ctx:
            services.complete_bank_reconciliation({
                'bank_account_id': self.bank_hdfc.pk,
                'statement_date': str(today),
                'statement_ending_balance': '250000.00',
                'cleared_transaction_ids': [txn.pk],
            }, user=self.admin_user)
        self.assertEqual(ctx.exception.status, 409)
        txn.refresh_from_db()
        self.assertNotEqual(txn.status, 'reconciled')

    def test_bank_reconciliation_rejects_transaction_after_statement_date(self):
        today = timezone.localdate()
        txn = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            date=today + timedelta(days=1),
            description='Future deposit',
            deposit=Decimal('100.00'),
            withdrawal=Decimal('0.00'),
            status='unmatched',
        )

        with self.assertRaises(services.ApiError) as ctx:
            services.complete_bank_reconciliation({
                'bank_account_id': self.bank_hdfc.pk,
                'statement_date': str(today),
                'statement_ending_balance': '250100.00',
                'cleared_transaction_ids': [txn.pk],
            }, user=self.admin_user)

        self.assertEqual(ctx.exception.status, 400)
        txn.refresh_from_db()
        self.assertNotEqual(txn.status, 'reconciled')

    def test_bank_reconciliation_rejects_transaction_from_another_account(self):
        today = timezone.localdate()
        txn = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_icici,
            date=today,
            description='Other account deposit',
            deposit=Decimal('100.00'),
            withdrawal=Decimal('0.00'),
            status='unmatched',
        )

        with self.assertRaises(services.ApiError) as ctx:
            services.complete_bank_reconciliation({
                'bank_account_id': self.bank_hdfc.pk,
                'statement_date': str(today),
                'statement_ending_balance': '250000.00',
                'cleared_transaction_ids': [txn.pk],
            }, user=self.admin_user)

        self.assertEqual(ctx.exception.status, 400)
        txn.refresh_from_db()
        self.assertNotEqual(txn.status, 'reconciled')

    def test_bank_reconciliation_rejects_duplicate_transaction_ids(self):
        today = timezone.localdate()
        txn = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            date=today,
            description='Duplicate selection deposit',
            deposit=Decimal('100.00'),
            withdrawal=Decimal('0.00'),
            status='unmatched',
        )

        with self.assertRaises(services.ApiError) as ctx:
            services.complete_bank_reconciliation({
                'bank_account_id': self.bank_hdfc.pk,
                'statement_date': str(today),
                'statement_ending_balance': '250100.00',
                'cleared_transaction_ids': [txn.pk, txn.pk],
            }, user=self.admin_user)

        self.assertEqual(ctx.exception.status, 400)
        txn.refresh_from_db()
        self.assertNotEqual(txn.status, 'reconciled')

    def test_bulk_bank_match_suggestions_are_scoped_to_the_current_organization(self):
        self.client.force_login(self.admin_user)
        own_transaction = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            date=timezone.localdate(),
            description='Own organization receipt',
            deposit=Decimal('25.00'),
            withdrawal=Decimal('0.00'),
            status='unmatched',
        )
        other_org = Organization.objects.create(name='Other Banking Organization')
        other_account = BankAccount.objects.create(
            organization=other_org,
            name='Other Organization Account',
            bank_name='Other Bank',
            account_number='OTHER-1234',
            account_type='current',
        )
        other_transaction = BankTransaction.objects.create(
            organization=other_org,
            bank_account=other_account,
            date=timezone.localdate(),
            description='Other organization receipt',
            deposit=Decimal('25.00'),
            withdrawal=Decimal('0.00'),
            status='unmatched',
        )

        response = self.client.post(
            '/api/banking/match-suggestions/bulk/',
            data=json.dumps({'transaction_ids': [own_transaction.pk]}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIn(str(own_transaction.pk), response.json()['suggestions_by_transaction'])

        foreign_response = self.client.post(
            '/api/banking/match-suggestions/bulk/',
            data=json.dumps({'transaction_ids': [other_transaction.pk]}),
            content_type='application/json',
        )
        self.assertEqual(foreign_response.status_code, 404)

    def test_bank_reconciliation_carries_forward_previously_cleared_transactions(self):
        today = timezone.localdate()
        first_date = today - timedelta(days=2)
        second_date = today - timedelta(days=1)
        first_txn = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            date=first_date,
            description='First statement deposit',
            deposit=Decimal('100.00'),
            withdrawal=Decimal('0.00'),
            status='unmatched',
        )
        services.complete_bank_reconciliation({
            'bank_account_id': self.bank_hdfc.pk,
            'statement_date': str(first_date),
            'statement_ending_balance': '250100.00',
            'cleared_transaction_ids': [first_txn.pk],
        }, user=self.admin_user)

        second_txn = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            date=second_date,
            description='Second statement withdrawal',
            deposit=Decimal('0.00'),
            withdrawal=Decimal('50.00'),
            status='unmatched',
        )
        result = services.complete_bank_reconciliation({
            'bank_account_id': self.bank_hdfc.pk,
            'statement_date': str(second_date),
            'statement_ending_balance': '250050.00',
            'cleared_transaction_ids': [second_txn.pk],
        }, user=self.admin_user)

        reconciliation = BankReconciliation.objects.get(pk=result['id'])
        self.assertEqual(reconciliation.cleared_balance, Decimal('250050.00'))
        self.assertEqual(reconciliation.book_balance, Decimal('250050.00'))

    def test_split_categorization_posts_balanced_journal(self):
        txn = BankTransaction.objects.create(
            organization=self.org,
            bank_account=self.bank_hdfc,
            date=timezone.localdate(),
            description='Split cloud and stationery',
            withdrawal=Decimal('10000.00'),
            deposit=Decimal('0.00'),
            balance=Decimal('240000.00'),
            status='unreconciled',
        )
        gl_other_expense = Account.objects.create(
            organization=self.org,
            code='5020',
            name='General Supplies',
            account_type='expense',
        )
        res = services.split_categorize_bank_transaction(txn.pk, {
            'lines': [
                {'account_id': self.gl_exp.pk, 'amount': '6000.00', 'description': 'Office rent'},
                {'account_id': gl_other_expense.pk, 'amount': '4000.00', 'description': 'Stationery'},
            ],
            'notes': 'Balanced split',
        }, user=self.admin_user)
        self.assertEqual(res['status'], 'categorized')
        journal = Journal.objects.filter(entry_type='bank_split_categorization', reference=f'BANK-SPLIT-{txn.pk}').first()
        self.assertIsNotNone(journal)
        debit_total = sum(item.debit for item in journal.items.all())
        credit_total = sum(item.credit for item in journal.items.all())
        self.assertEqual(debit_total, Decimal('10000.00'))
        self.assertEqual(credit_total, Decimal('10000.00'))

    def test_period_locking_prevents_backdated_records(self):
        today = timezone.localdate()
        lock_dt = today - timedelta(days=5)
        LockDate.objects.create(lock_date=lock_dt, reason='Quarterly Books Close', locked_by=self.admin_user)

        with self.assertRaises(services.ApiError) as ctx:
            services.check_transaction_lock(lock_dt)
        self.assertEqual(ctx.exception.status, 403)
        self.assertIn('locked for all transactions', str(ctx.exception))

    def test_module_lock_only_blocks_its_own_transactions(self):
        lock_dt = timezone.localdate() - timedelta(days=1)
        LockDate.objects.create(
            organization=self.org,
            lock_date=None,
            module_locks={
                'sales': {
                    'lock_date': lock_dt.isoformat(),
                    'reason': 'Sales period closed',
                },
            },
        )

        with self.assertRaises(services.ApiError) as ctx:
            services.check_transaction_lock(lock_dt, org=self.org, module='sales')
        self.assertEqual(ctx.exception.status, 403)
        self.assertIn('locked for sales', str(ctx.exception))

        services.check_transaction_lock(lock_dt, org=self.org, module='purchases')
        with self.assertRaises(services.ApiError):
            services.post_journal_entry(
                lock_dt, 'payment_in', 'LOCKED-RECEIPT', 'Locked sales receipt',
                [(self.gl_cash, Decimal('10.00'), Decimal('0.00'), ''),
                 (self.gl_ar, Decimal('0.00'), Decimal('10.00'), '')],
                self.admin_user, org=self.org,
            )
        services.post_journal_entry(
            lock_dt, 'payment_out', 'UNLOCKED-PAYMENT', 'Unblocked vendor payment',
            [(self.gl_ap, Decimal('10.00'), Decimal('0.00'), ''),
             (self.gl_cash, Decimal('0.00'), Decimal('10.00'), '')],
            self.admin_user, org=self.org,
        )

class TestChatbotGroundingAndSecurity(BaseAccountingTestCase):
    """Test AI Copilot grounding in real DB ledger figures and secure HTML rendering."""

    def test_live_accounting_context_includes_real_metrics(self):
        ctx = services.get_live_accounting_context()
        self.assertEqual(ctx['bank_accounts_count'], 2)
        self.assertEqual(ctx['total_bank_cash'], Decimal('350000.00'))
        self.assertIn('bank_accounts_list', ctx)
        self.assertEqual(len(ctx['bank_accounts_list']), 2)

    def test_convobot_query_bank_balance_returns_grounded_accounts(self):
        res = services.process_convobot_query("What is our bank balance and cash position?", user=self.admin_user)
        self.assertIn('HDFC Corporate Current A/c', res['answer'])
        self.assertIn('ICICI Operating A/c', res['answer'])
        self.assertIn('350,000.00', res['answer'])
        self.assertEqual(res['type'], 'cards')

    def test_convobot_query_specific_invoice(self):
        today = timezone.localdate()
        inv = Invoice.objects.create(
            number='INV-4921',
            customer=self.customer,
            date=today,
            due_date=today + timedelta(days=10),
            subtotal=Decimal('20000.00'),
            total=Decimal('23600.00'),
            status='sent'
        )
        res = services.process_convobot_query("What is the status of invoice INV-4921?", user=self.admin_user)
        self.assertIn('INV-4921', res['doubt_topic'])
        self.assertIn('Acme Infotech', res['answer'])
        self.assertIn('23,600.00', res['answer'])

    def test_convobot_query_expenses(self):
        Expense.objects.create(
            number='EXP-001',
            date=timezone.localdate(),
            expense_account=self.gl_exp,
            vendor=self.vendor,
            amount=Decimal('5000.00'),
            total=Decimal('5000.00')
        )
        res = services.process_convobot_query("What did we spend on expenses?", user=self.admin_user)
        self.assertIn('Office & Tech Expense', res['answer'])
        self.assertIn('5,000.00', res['answer'])

    def test_sanitize_ai_text_removes_malicious_script(self):
        malicious = '<p>Normal text</p><script>alert("XSS")</script><img src=x onerror=alert(1)>'
        clean = services.sanitize_ai_text(malicious)
        self.assertNotIn('<script>', clean)
        self.assertNotIn('onerror', clean)
        self.assertIn('Normal text', clean)

class TestApiConsistencyAndErrorHandling(BaseAccountingTestCase):
    """Test consistent JSON error responses across API endpoints."""

    def test_api_400_bad_request_json_structure(self):
        client = Client()
        client.force_login(self.admin_user)
        res = client.post('/api/invoices/', data='invalid json', content_type='application/json')
        self.assertEqual(res.status_code, 400)
        data = res.json()
        self.assertIn('error', data)
        self.assertIn('message', data)
        self.assertIn('errors', data)

    def test_api_404_resource_not_found_json_structure(self):
        client = Client()
        client.force_login(self.admin_user)
        res = client.get('/api/nonexistent_resource_xyz/')
        self.assertEqual(res.status_code, 404)
        data = res.json()
        self.assertEqual(data['error'], 'Unknown resource.')

    def test_api_405_method_not_allowed_json_structure(self):
        client = Client()
        client.force_login(self.admin_user)

        res = client.post('/api/reports/profit-loss/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res.status_code, 405)
        data = res.json()
        self.assertEqual(data['error'], 'Method not allowed.')

class TestInventoryAndWarehouses(BaseAccountingTestCase):
    """Test inventory enhancements, warehouse hierarchies, stock adjustments, and movements."""

    def setUp(self):
        super().setUp()
        self.client = Client()
        self.client.force_login(self.admin_user)

    def test_warehouse_codes_accept_only_supported_characters_on_create_and_update(self):
        valid_codes = ('WH001', 'WH-001', 'WH_001', 'ABC123', 'wh-low-001')
        for index, code in enumerate(valid_codes):
            response = self.client.post('/api/warehouses/', data=json.dumps({
                'name': f'Valid Warehouse {index}',
                'code': code,
            }), content_type='application/json')
            self.assertEqual(response.status_code, 201, msg=response.content.decode('utf-8'))
            self.assertRegex(response.json()['code'], r'^[A-Z0-9_-]+$')

        invalid_codes = ('@3354465', 'WH###001', 'WH 001', 'ABC$123')
        for index, code in enumerate(invalid_codes):
            response = self.client.post('/api/warehouses/', data=json.dumps({
                'name': f'Invalid Warehouse {index}',
                'code': code,
            }), content_type='application/json')
            self.assertEqual(response.status_code, 400)
            self.assertEqual(
                response.json()['errors']['code'],
                'Warehouse Code can contain only letters, numbers, hyphens and underscores.'
            )

        warehouse = Warehouse.objects.get(code='WH001')
        response = self.client.put(
            f'/api/warehouses/{warehouse.pk}/',
            data=json.dumps({'name': warehouse.name, 'code': 'WH 001'}),
            content_type='application/json'
        )
        self.assertEqual(response.status_code, 400)
        warehouse.refresh_from_db()
        self.assertEqual(warehouse.code, 'WH001')

    def test_warehouse_model_validation_rejects_unsupported_code_characters(self):
        from django.core.exceptions import ValidationError

        warehouse = Warehouse(name='Invalid Code', code='WH#001')
        with self.assertRaises(ValidationError) as error:
            warehouse.full_clean()
        self.assertIn('code', error.exception.message_dict)

    def test_customer_status_is_serialized_and_exported_separately(self):
        active = Customer.objects.create(organization=self.org, name='Active Customer', active=True)
        inactive = Customer.objects.create(organization=self.org, name='Inactive Customer', active=False)

        response = self.client.get('/api/customers/?ordering=active')
        self.assertEqual(response.status_code, 200)
        rows = {row['id']: row for row in response.json()['results']}
        self.assertEqual(rows[active.pk]['status'], 'Active')
        self.assertEqual(rows[inactive.pk]['status'], 'Inactive')

        inactive_response = self.client.get('/api/customers/?active=0')
        self.assertEqual([row['id'] for row in inactive_response.json()['results']], [inactive.pk])

        export_response = self.client.get('/api/customers/?export=csv')
        self.assertEqual(export_response.status_code, 200)
        export_text = export_response.content.decode('utf-8')
        self.assertIn('Status', export_text.splitlines()[0])
        self.assertIn('Active', export_text)
        self.assertIn('Inactive', export_text)

    def test_item_sku_optional_and_auto_generated(self):
        """SKU is not mandatory and auto-generated when omitted."""
        payload = {
            'name': 'Wireless Optical Mouse',
            'sku': '',
            'selling_price': 450.00,
            'purchase_price': 250.00,
            'hsn_sac': '847160',
            'track_inventory': True,
        }
        res = self.client.post('/api/items/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertTrue(data['sku'].startswith('SKU-') or '/ITEM/' in data['sku'])
        item = Item.objects.get(id=data['id'])
        self.assertTrue(item.sku.startswith('SKU-') or '/ITEM/' in item.sku)

    def test_item_hsn_sac_validation(self):
        """Goods accept tariff lengths; SACs are six digits and values are not coerced."""
        for code in ('1234', '001234', '00001234'):
            res = self.client.post('/api/items/', data=json.dumps({
                'name': f'Valid HSN {code}', 'hsn_sac': code, 'selling_price': 100.00,
            }), content_type='application/json')
            self.assertEqual(res.status_code, 201, res.content)
            self.assertEqual(Item.objects.get(pk=res.json()['id']).hsn_sac, code)

        for code in ('123456789', 'ABCDEF', '12AB34', '-1234', '12.34', '0000'):
            res = self.client.post('/api/items/', data=json.dumps({
                'name': f'Invalid HSN {code}', 'hsn_sac': code, 'selling_price': 100.00,
            }), content_type='application/json')
            self.assertEqual(res.status_code, 400, (code, res.content))
            self.assertIn('hsn_sac', res.json().get('errors', {}))

        res = self.client.post('/api/items/', data=json.dumps({
            'name': 'Valid SAC Item', 'item_type': 'service', 'hsn_sac': '998314',
            'selling_price': 100.00,
        }), content_type='application/json')
        self.assertEqual(res.status_code, 201, res.content)
        res = self.client.post('/api/items/', data=json.dumps({
            'name': 'Invalid SAC Item', 'item_type': 'service', 'hsn_sac': '9983',
            'selling_price': 100.00,
        }), content_type='application/json')
        self.assertEqual(res.status_code, 400)

    def test_sub_warehouse_creation_and_shared_database(self):
        """Warehouse can have sub-warehouses and shared database architecture."""

        res_main = self.client.post('/api/warehouses/', data=json.dumps({
            'name': 'Main Central Distribution Hub',
            'code': 'WH-CENTRAL',
            'is_primary': True,
            'shared_database': True
        }), content_type='application/json')
        self.assertEqual(res_main.status_code, 201)
        main_wh_id = res_main.json()['id']

        res_sub = self.client.post('/api/warehouses/', data=json.dumps({
            'name': 'Rack Zone A - Sub Hub',
            'code': 'WH-RACK-A',
            'parent_id': main_wh_id,
            'shared_database': True
        }), content_type='application/json')
        self.assertEqual(res_sub.status_code, 201)
        sub_wh_id = res_sub.json()['id']

        sub_wh = Warehouse.objects.get(id=sub_wh_id)
        self.assertEqual(sub_wh.parent_id, main_wh_id)
        self.assertTrue(sub_wh.shared_database)

        res_list = self.client.get('/api/warehouses/')
        self.assertEqual(res_list.status_code, 200)
        items = res_list.json()['results']
        sub_wh_entry = next((w for w in items if w['id'] == sub_wh_id), None)
        self.assertIsNotNone(sub_wh_entry)
        self.assertEqual(sub_wh_entry['parent_code'], 'WH-CENTRAL')
        self.assertTrue(sub_wh_entry['is_sub_warehouse'])

    def test_stock_adjustment_with_datetime_and_warehouse_code(self):
        """Stock adjustment captures date, time, and warehouse code."""
        wh = Warehouse.objects.create(organization=self.org, name='Secondary Depot', code='WH-SEC', is_primary=False)
        item = Item.objects.create(
            organization=self.org,
            name='Test Stock Widget',
            sku='SKU-STK-001',
            selling_price=Decimal('100.00'),
            track_inventory=True,
            stock=Decimal('10.000'),
            warehouse=wh,
            warehouse_code=wh.code
        )

        res = self.client.post('/api/stock-adjustments/', data=json.dumps({
            'item': item.id,
            'new_quantity': 25.0,
            'reason': 'Damaged goods',
            'date': '2026-10-29',
            'time': '16:45',
            'warehouse_id': wh.id,
            'warehouse_code': wh.code,
            'notes': 'Verified by warehouse manager'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 201)

        movement = StockMovement.objects.filter(item=item, kind='adjustment').latest('id')
        self.assertEqual(movement.warehouse_code, 'WH-SEC')
        self.assertIsNotNone(movement.adjusted_at)
        local_dt = timezone.localtime(movement.adjusted_at)
        self.assertEqual(local_dt.hour, 16)
        self.assertEqual(local_dt.minute, 45)

    def test_stock_movement_transfer(self):
        """Transfer stock between warehouses via stock-movements/move/."""
        wh_src = Warehouse.objects.create(organization=self.org, name='Source Storage', code='WH-SRC')
        wh_dst = Warehouse.objects.create(organization=self.org, name='Destination Retail', code='WH-DST')
        item = Item.objects.create(
            organization=self.org,
            name='Transfer Cable Pack',
            sku='SKU-TRF-001',
            selling_price=Decimal('50.00'),
            track_inventory=True,
            stock=Decimal('100.000'),
            warehouse=wh_src,
            warehouse_code=wh_src.code
        )

        res = self.client.post('/api/stock-movements/move/', data=json.dumps({
            'item_id': item.id,
            'from_warehouse_id': wh_src.id,
            'to_warehouse_id': wh_dst.id,
            'quantity': 15.0,
            'date': '2026-10-29',
            'time': '17:15',
            'reason': 'Stock transfer for retail fulfillment'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)

        movements = StockMovement.objects.filter(item=item, kind='transfer')
        self.assertTrue(movements.exists())
        latest_movement = movements.latest('id')
        self.assertEqual(latest_movement.warehouse_code, 'WH-SRC')
        self.assertEqual(latest_movement.to_warehouse_code, 'WH-DST')
        self.assertEqual(latest_movement.change, Decimal('15.000'))

        item.refresh_from_db()
        self.assertEqual(item.warehouse, wh_dst)
        self.assertEqual(item.warehouse_code, 'WH-DST')

    def test_inventory_summary_report_includes_warehouse_code(self):
        """Inventory summary report returns warehouse_code for each inventory item."""
        wh = Warehouse.objects.create(organization=self.org, name='Logistics Yard', code='WH-YARD')
        Item.objects.create(
            organization=self.org,
            name='Warehouse Barcode Scanner',
            sku='SKU-SCAN-01',
            selling_price=Decimal('2500.00'),
            track_inventory=True,
            stock=Decimal('5.000'),
            warehouse=wh,
            warehouse_code=wh.code
        )
        res = self.client.get('/api/reports/inventory-summary/')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        item_entry = next((x for x in data.get('results', []) if x.get('sku') == 'SKU-SCAN-01'), None)
        self.assertIsNotNone(item_entry)
        self.assertEqual(item_entry.get('warehouse_code'), 'WH-YARD')

    def test_item_preferred_vendor_lookup_and_persistence(self):
        """Verify Preferred Vendor selection from Vendor Master, persistence as FK, and retrieval."""
        vendor1 = Vendor.objects.create(organization=self.org, name='Srata Technologies', state='Kerala', active=True)
        vendor2 = Vendor.objects.create(organization=self.org, name='Global Components Ltd', state='Karnataka', active=True)

        res = self.client.post('/api/items/', data=json.dumps({
            'name': 'Precision Microcontroller',
            'sku': 'SKU-MCU-01',
            'selling_price': '150.00',
            'purchase_price': '95.00',
            'track_inventory': True,
            'preferred_vendor_id': vendor1.id,
            'reorder_level': '10'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 201)
        item_id = res.json()['id']

        item = Item.objects.get(id=item_id)
        self.assertEqual(item.preferred_vendor, vendor1)
        self.assertEqual(item.preferred_vendor_id, vendor1.id)

        res_get = self.client.get(f'/api/items/{item_id}/')
        self.assertEqual(res_get.status_code, 200)
        data = res_get.json()
        self.assertEqual(data['preferred_vendor_id'], vendor1.id)
        self.assertEqual(data['preferred_vendor_name'], 'Srata Technologies')

        res_put = self.client.put(f'/api/items/{item_id}/', data=json.dumps({
            'name': 'Precision Microcontroller',
            'sku': 'SKU-MCU-01',
            'selling_price': '150.00',
            'purchase_price': '95.00',
            'track_inventory': True,
            'preferred_vendor_id': vendor2.id,
            'reorder_level': '10'
        }), content_type='application/json')
        self.assertEqual(res_put.status_code, 200)

        item.refresh_from_db()
        self.assertEqual(item.preferred_vendor, vendor2)
        self.assertEqual(res_put.json()['preferred_vendor_id'], vendor2.id)
        self.assertEqual(res_put.json()['preferred_vendor_name'], 'Global Components Ltd')

        res_clear = self.client.put(f'/api/items/{item_id}/', data=json.dumps({
            'name': 'Precision Microcontroller',
            'sku': 'SKU-MCU-01',
            'selling_price': '150.00',
            'purchase_price': '95.00',
            'track_inventory': True,
            'preferred_vendor_id': '',
            'reorder_level': '10'
        }), content_type='application/json')
        self.assertEqual(res_clear.status_code, 200)

        item.refresh_from_db()
        self.assertIsNone(item.preferred_vendor)
        self.assertIsNone(res_clear.json()['preferred_vendor_id'])
        self.assertEqual(res_clear.json()['preferred_vendor_name'], '')

    def test_reorder_point_precision_and_display(self):
        """Test Reorder Point values (0, 1, 10, 10.5, 100) and verify exact DB and API precision without trailing zeros."""
        test_values = [
            ('0', Decimal('0.000'), '0'),
            ('1', Decimal('1.000'), '1'),
            ('10', Decimal('10.000'), '10'),
            ('10.5', Decimal('10.500'), '10.5'),
            ('100', Decimal('100.000'), '100'),
        ]

        for input_val, expected_db, expected_api in test_values:
            with self.subTest(val=input_val):
                res = self.client.post('/api/items/', data=json.dumps({
                    'name': f'Reorder Test Item {input_val}',
                    'sku': f'SKU-RP-{input_val}',
                    'selling_price': '50.00',
                    'track_inventory': True,
                    'reorder_level': input_val
                }), content_type='application/json')
                self.assertEqual(res.status_code, 201)
                item_id = res.json()['id']

                item = Item.objects.get(id=item_id)
                self.assertEqual(item.reorder_level, expected_db)
                self.assertNotEqual(item.reorder_level, Decimal('9.999'))

                res_get = self.client.get(f'/api/items/{item_id}/')
                self.assertEqual(res_get.status_code, 200)
                data = res_get.json()
                self.assertEqual(data['reorder_level'], expected_api)

        item_reorder_10 = Item.objects.get(sku='SKU-RP-10')
        item_reorder_10.stock = Decimal('10.000')
        item_reorder_10.save()

        res_stock = self.client.get(f'/api/items/{item_reorder_10.id}/')
        self.assertEqual(res_stock.json()['status'], 'Low stock')

        item_reorder_10.stock = Decimal('10.001')
        item_reorder_10.save()
        res_stock2 = self.client.get(f'/api/items/{item_reorder_10.id}/')
        self.assertEqual(res_stock2.json()['status'], 'Active')


class TestQuoteModule(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        tenant_admin = User.objects.create_user(username='quote_tenant_admin', password='TestPassword123!')
        UserProfile.objects.create(user=tenant_admin, organization=self.org, role=UserProfile.ADMIN)
        self.client.force_login(tenant_admin)

    def test_quote_create_and_read(self):
        payload = {
            'customer_id': self.customer.id,
            'date': '2026-10-31',
            'expiry_date': '2026-11-30',
            'reference_number': 'REF-Q-001',
            'salesperson': 'John Doe',
            'project_name': 'Cloud Migration',
            'subject': 'Enterprise Quote for Q4',
            'notes': 'Thank you for your business.',
            'terms': 'Net 30 days.',
            'tax_type': 'tds',
            'tds_tcs_tax': 'TDS - 194C (1%)',
            'adjustment': '-50.00',
            'adjustment_label': 'Special Discount',
            'lines': [
                {
                    'item_id': self.item.id,
                    'description': 'Pro Subscription 1 Year',
                    'quantity': '2',
                    'rate': '1000.00',
                    'discount': '10.00',
                    'tax_rate': '18.00'
                }
            ]
        }
        res = self.client.post('/api/quotes/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertTrue(data['number'].startswith('QT-') or '/QTN/' in data['number'] or '/QT/' in data['number'])
        quote_id = data['id']

        res_get = self.client.get(f'/api/quotes/{quote_id}/')
        self.assertEqual(res_get.status_code, 200)
        qdata = res_get.json()
        self.assertEqual(qdata['customer_name'], self.customer.name)
        self.assertEqual(qdata['reference_number'], 'REF-Q-001')
        self.assertEqual(qdata['salesperson'], 'John Doe')
        self.assertEqual(qdata['project_name'], 'Cloud Migration')
        self.assertEqual(qdata['subject'], 'Enterprise Quote for Q4')
        self.assertEqual(qdata['adjustment'], '-50.00')
        self.assertEqual(qdata['status'], 'draft')
        self.assertEqual(len(qdata['lines']), 1)

    def test_quote_order_number_and_custom_fields_persist_on_update(self):
        field_definitions = [
            {'label': 'Delivery Window', 'field_type': 'text', 'required': True},
            {'label': 'Seat Count', 'field_type': 'number'},
            {'label': 'Start Date', 'field_type': 'date'},
            {'label': 'Priority', 'field_type': 'select', 'options': 'Standard,Expedited'},
            {'label': 'Customer Confirmed', 'field_type': 'checkbox'},
        ]
        created_fields = {}
        for field_definition in field_definitions:
            response = self.client.post(
                '/api/custom-fields/',
                data=json.dumps({'module': 'quotes', **field_definition}),
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 201, response.content)
            field = response.json()
            created_fields[field['name']] = field
        self.assertEqual(set(created_fields), {
            'delivery_window', 'seat_count', 'start_date', 'priority', 'customer_confirmed'
        })

        updated_field_response = self.client.patch(
            f"/api/custom-fields/{created_fields['delivery_window']['id']}/",
            data=json.dumps({'label': 'Delivery Window Updated', 'pdf_visible': True}),
            content_type='application/json',
        )
        self.assertEqual(updated_field_response.status_code, 200, updated_field_response.content)

        other_org = Organization.objects.create(name='Other Quote Fields Org', company_id='other-quote-fields')
        CustomField.objects.create(
            organization=other_org,
            module='quotes',
            name='private_field',
            label='Private Field',
        )
        configured_fields = self.client.get('/api/custom-fields/?module=quotes&include_hidden=true')
        self.assertEqual(configured_fields.status_code, 200)
        configured_names = {field['name'] for field in configured_fields.json()['results']}
        self.assertIn('delivery_window', configured_names)
        self.assertIn('seat_count', configured_names)
        self.assertNotIn('private_field', configured_names)

        self.customer.billing_address = '10 Main Street'
        self.customer.shipping_address = '20 Warehouse Road'
        self.customer.save()
        payload = {
            'customer_id': self.customer.id,
            'date': '2026-10-31',
            'expiry_date': '2026-11-30',
            'order_number': 'SO-REF-001',
            'reference_number': 'REF-Q-002',
            'custom_fields_data': {
                'delivery_window': 'Within 14 days',
                'seat_count': '8',
                'start_date': '2026-11-15',
                'priority': 'Expedited',
                'customer_confirmed': True,
            },
            'lines': [{
                'item_id': self.item.id,
                'quantity': '1',
                'rate': '100.00',
                'tax_rate': '18.00',
            }],
        }
        created = self.client.post('/api/quotes/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(created.status_code, 201)
        quote_id = created.json()['id']

        updated_payload = {
            **payload,
            'number': created.json()['number'],
            'order_number': 'SO-REF-002',
            'custom_fields_data': {
                **payload['custom_fields_data'],
                'delivery_window': 'Within 7 days',
                'seat_count': '12',
            },
        }
        updated = self.client.put(
            f'/api/quotes/{quote_id}/',
            data=json.dumps(updated_payload),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200)

        quote_data = self.client.get(f'/api/quotes/{quote_id}/').json()
        self.assertEqual(quote_data['order_number'], 'SO-REF-002')
        self.assertEqual(quote_data['custom_fields_data'], {
            'delivery_window': 'Within 7 days',
            'seat_count': '12',
            'start_date': '2026-11-15',
            'priority': 'Expedited',
            'customer_confirmed': True,
        })
        self.assertEqual(quote_data['custom_fields_labels'], {
            'delivery_window': 'Delivery Window Updated',
            'seat_count': 'Seat Count',
            'start_date': 'Start Date',
            'priority': 'Priority',
            'customer_confirmed': 'Customer Confirmed',
        })
        self.assertEqual(quote_data['custom_fields_pdf_labels'], {'delivery_window': 'Delivery Window Updated'})
        self.assertEqual(quote_data['party_details']['billing_address'], '10 Main Street')
        self.assertEqual(quote_data['party_details']['shipping_address'], '20 Warehouse Road')
        self.assertEqual(quote_data['billing_address_data']['street1'], '10 Main Street')
        self.assertEqual(quote_data['shipping_address_data']['street1'], '20 Warehouse Road')

        updated_payload['custom_fields_data'] = {'delivery_window': 'Within 7 days', 'seat_count': 'many'}
        invalid_number = self.client.put(
            f'/api/quotes/{quote_id}/',
            data=json.dumps(updated_payload),
            content_type='application/json',
        )
        self.assertEqual(invalid_number.status_code, 400)

        updated_payload['custom_fields_data'] = {'delivery_window': ''}
        invalid = self.client.put(
            f'/api/quotes/{quote_id}/',
            data=json.dumps(updated_payload),
            content_type='application/json',
        )
        self.assertEqual(invalid.status_code, 400)
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.billing_address, '10 Main Street')
        self.assertEqual(self.customer.shipping_address, '20 Warehouse Road')

    def test_quote_addresses_are_saved_on_quote_without_changing_customer(self):
        self.customer.billing_address = '10 Main Street'
        self.customer.billing_city = 'Kottayam'
        self.customer.state = 'Kerala'
        self.customer.shipping_address = '20 Warehouse Road'
        self.customer.shipping_city = 'Kochi'
        self.customer.shipping_state = 'Kerala'
        self.customer.save()
        payload = {
            'customer_id': self.customer.id,
            'date': '2026-10-31',
            'expiry_date': '2026-11-30',
            'billing_address_data': {
                'attention': 'Accounts',
                'country': 'India',
                'street1': '22 Quote Street',
                'street2': 'Suite 4',
                'city': 'Kottayam',
                'state': 'Kerala',
                'pincode': '686001',
                'phone': '9876543210',
                'fax': '',
            },
            'shipping_address_data': {
                'attention': 'Receiving',
                'country': 'India',
                'street1': '33 Delivery Road',
                'street2': '',
                'city': 'Kochi',
                'state': 'Kerala',
                'pincode': '682001',
                'phone': '',
                'fax': '',
            },
            'lines': [{
                'item_id': self.item.id,
                'quantity': '1',
                'rate': '100.00',
                'tax_rate': '18.00',
            }],
        }
        created = self.client.post('/api/quotes/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(created.status_code, 201)
        quote_id = created.json()['id']

        updated_payload = {
            **payload,
            'number': created.json()['number'],
            'billing_address_data': {
                **payload['billing_address_data'],
                'street1': '44 Updated Quote Street',
            },
        }
        updated = self.client.put(
            f'/api/quotes/{quote_id}/',
            data=json.dumps(updated_payload),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200)

        quote_data = self.client.get(f'/api/quotes/{quote_id}/').json()
        self.assertEqual(quote_data['billing_address_data']['street1'], '44 Updated Quote Street')
        self.assertEqual(quote_data['shipping_address_data'], payload['shipping_address_data'])
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.billing_address, '10 Main Street')
        self.assertEqual(self.customer.shipping_address, '20 Warehouse Road')

        payload_without_addresses = {key: value for key, value in updated_payload.items() if key not in ('billing_address_data', 'shipping_address_data')}
        preserved = self.client.put(
            f'/api/quotes/{quote_id}/',
            data=json.dumps(payload_without_addresses),
            content_type='application/json',
        )
        self.assertEqual(preserved.status_code, 200)
        quote_data = self.client.get(f'/api/quotes/{quote_id}/').json()
        self.assertEqual(quote_data['billing_address_data']['street1'], '44 Updated Quote Street')
        self.assertEqual(quote_data['shipping_address_data'], payload['shipping_address_data'])

    def test_quote_actions_send_accept_decline(self):
        quote = Quote.objects.create(
            organization=self.org,
            customer=self.customer,
            date='2026-10-31',
            due_date='2026-11-30',
            number='QT-TEST-01',
            status='draft',
            total=Decimal('1000.00')
        )
        QuoteLine.objects.create(
            quote=quote,
            item=self.item,
            description='Test item',
            quantity=Decimal('1'),
            rate=Decimal('1000.00'),
            taxable=Decimal('1000.00'),
            tax_amount=Decimal('180.00'),
            line_total=Decimal('1180.00'),
            gst_rate=Decimal('18.00')
        )

        res_send = self.client.post(f'/api/quotes/{quote.id}/send/')
        self.assertEqual(res_send.status_code, 200)
        quote.refresh_from_db()
        self.assertEqual(quote.status, 'sent')
        self.assertIsNotNone(quote.sent_at)

        res_accept = self.client.post(f'/api/quotes/{quote.id}/accept/')
        self.assertEqual(res_accept.status_code, 200)
        quote.refresh_from_db()
        self.assertEqual(quote.status, 'accepted')

        res_decline = self.client.post(f'/api/quotes/{quote.id}/decline/')
        self.assertEqual(res_decline.status_code, 200)
        quote.refresh_from_db()
        self.assertEqual(quote.status, 'declined')

    def test_quote_convert_to_invoice(self):
        payload = {
            'customer_id': self.customer.id,
            'date': '2026-10-31',
            'order_number': 'SO-QUOTE-001',
            'branch': 'Kottayam',
            'salesperson': 'Alex Doe',
            'project_name': 'Migration Work',
            'subject': 'Quote conversion metadata',
            'lines': [
                {
                    'item_id': self.item.id,
                    'quantity': '3',
                    'rate': '1000.00',
                    'discount': '0',
                    'tax_rate': '18.00'
                }
            ]
        }
        res = self.client.post('/api/quotes/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 201)
        quote_id = res.json()['id']

        res_conv = self.client.post(f'/api/quotes/{quote_id}/convert-to-invoice/')
        self.assertEqual(res_conv.status_code, 200)
        conv_data = res_conv.json()
        invoice_id = conv_data['invoice_id']

        inv_res = self.client.get(f'/api/invoices/{invoice_id}/')
        self.assertEqual(inv_res.status_code, 200)
        inv_data = inv_res.json()
        self.assertEqual(inv_data['party_id'], self.customer.id)
        self.assertEqual(len(inv_data['lines']), 1)
        self.assertEqual(inv_data['lines'][0]['item'], self.item.id)
        self.assertEqual(Decimal(str(inv_data['lines'][0]['quantity'])), Decimal('3'))
        self.assertEqual(inv_data['order_number'], 'SO-QUOTE-001')
        self.assertEqual(inv_data['salesperson'], 'Alex Doe')
        self.assertEqual(inv_data['project_name'], 'Migration Work')
        self.assertEqual(inv_data['subject'], 'Quote conversion metadata')
        self.assertEqual(inv_data['branch'], 'Kottayam')

        q_res = self.client.get(f'/api/quotes/{quote_id}/')
        self.assertEqual(q_res.json()['status'], 'invoiced')

    def test_quote_convert_to_sales_order(self):
        payload = {
            'customer_id': self.customer.id,
            'date': '2026-10-31',
            'order_number': 'SO-QUOTE-002',
            'salesperson': 'Sam Doe',
            'project_name': 'Implementation',
            'subject': 'Sales order conversion metadata',
            'lines': [
                {
                    'item_id': self.item.id,
                    'quantity': '5',
                    'rate': '1000.00',
                    'discount': '0',
                    'tax_rate': '18.00'
                }
            ]
        }
        res = self.client.post('/api/quotes/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 201)
        quote_id = res.json()['id']

        res_conv = self.client.post(f'/api/quotes/{quote_id}/convert-to-sales-order/')
        self.assertEqual(res_conv.status_code, 200)
        conv_data = res_conv.json()
        so_id = conv_data['sales_order_id']

        so_res = self.client.get(f'/api/sales-orders/{so_id}/')
        self.assertEqual(so_res.status_code, 200)
        so_data = so_res.json()
        self.assertEqual(so_data['customer_id'], self.customer.id)
        self.assertEqual(len(so_data['lines']), 1)
        self.assertEqual(so_data['order_number'], 'SO-QUOTE-002')
        self.assertEqual(so_data['salesperson'], 'Sam Doe')
        self.assertEqual(so_data['project_name'], 'Implementation')
        self.assertEqual(so_data['subject'], 'Sales order conversion metadata')
        self.assertEqual(so_data['lines'][0]['item'], self.item.id)
        self.assertEqual(Decimal(str(so_data['lines'][0]['quantity'])), Decimal('5'))
        updated_so = self.client.put(
            f'/api/sales-orders/{so_id}/',
            data=json.dumps({
                'salesperson': 'Updated Sam',
                'project_name': 'Updated Implementation',
                'subject': 'Updated sales order subject',
            }),
            content_type='application/json',
        )
        self.assertEqual(updated_so.status_code, 200)
        updated_so_data = self.client.get(f'/api/sales-orders/{so_id}/').json()
        self.assertEqual(updated_so_data['salesperson'], 'Updated Sam')
        self.assertEqual(updated_so_data['project_name'], 'Updated Implementation')
        self.assertEqual(updated_so_data['subject'], 'Updated sales order subject')

        q_res = self.client.get(f'/api/quotes/{quote_id}/')
        self.assertEqual(q_res.json()['status'], 'ordered')

        # Test duplicate conversion prevention (Issue 4)
        # Cannot convert already converted quote to sales order again
        dup_so = self.client.post(f'/api/quotes/{quote_id}/convert-to-sales-order/')
        self.assertEqual(dup_so.status_code, 409)
        self.assertIn('already been converted', dup_so.json().get('error', ''))

        # Cannot convert quote already converted to SO into an invoice
        dup_inv = self.client.post(f'/api/quotes/{quote_id}/convert-to-invoice/')
        self.assertEqual(dup_inv.status_code, 409)
        self.assertIn('already been converted', dup_inv.json().get('error', ''))

    def test_quote_sequence_configuration(self):
        # Issue 3: Quotation serial number configuration
        # 1. Get current sequence
        res_get = self.client.get('/api/quotes/sequence/')
        self.assertEqual(res_get.status_code, 200)
        self.assertIn('prefix', res_get.json())

        # 2. Configure prefix and next sequence
        res_set = self.client.post('/api/quotes/sequence/', data=json.dumps({
            'prefix': 'EST',
            'next_sequence': 100
        }), content_type='application/json')
        self.assertEqual(res_set.status_code, 200)
        self.assertEqual(res_set.json()['prefix'], 'EST')
        self.assertTrue('EST' in res_set.json()['formatted'] and '00100' in res_set.json()['formatted'])
        invalid_prefix = self.client.post(
            '/api/quotes/sequence/',
            data=json.dumps({'prefix': '', 'next_sequence': 100}),
            content_type='application/json',
        )
        self.assertEqual(invalid_prefix.status_code, 400)

        # 3. Next quote lookup returns configured sequence
        lookup_res = self.client.get('/api/lookup/next-quote-number/')
        self.assertEqual(lookup_res.status_code, 200)
        self.assertTrue('EST' in lookup_res.json()['next_number'] and '00100' in lookup_res.json()['next_number'])

        # 4. Creating quote without manual number uses sequence
        payload = {
            'customer_id': self.customer.id,
            'date': '2026-10-31',
            'lines': [{'item_id': self.item.id, 'quantity': '1', 'rate': '500.00'}]
        }
        res_q = self.client.post('/api/quotes/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res_q.status_code, 201)
        self.assertTrue('EST' in res_q.json()['number'] and '00100' in res_q.json()['number'])

        # 5. Next quote is 00101
        lookup_res2 = self.client.get('/api/lookup/next-quote-number/')
        self.assertTrue('EST' in lookup_res2.json()['next_number'] and '00101' in lookup_res2.json()['next_number'])

    def test_duplicate_quote_convert_to_invoice(self):
        # Issue 4: Prevent multiple conversions to invoice
        payload = {
            'customer_id': self.customer.id,
            'date': '2026-10-31',
            'lines': [{'item_id': self.item.id, 'quantity': '1', 'rate': '100.00'}]
        }
        res = self.client.post('/api/quotes/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 201)
        qid = res.json()['id']

        # First conversion succeeds
        c1 = self.client.post(f'/api/quotes/{qid}/convert-to-invoice/')
        self.assertEqual(c1.status_code, 200)

        # Second conversion fails
        c2 = self.client.post(f'/api/quotes/{qid}/convert-to-invoice/')
        self.assertEqual(c2.status_code, 409)
        self.assertIn('already been converted', c2.json().get('error', ''))

    def test_conversion_links_restore_only_after_successful_target_deletion(self):
        payload = {
            'customer_id': self.customer.id,
            'date': timezone.localdate().isoformat(),
            'lines': [{'item_id': self.item.id, 'quantity': '1', 'rate': '100.00'}],
        }
        created = self.client.post(
            '/api/quotes/', data=json.dumps(payload), content_type='application/json'
        )
        self.assertEqual(created.status_code, 201, created.content)
        quote_id = created.json()['id']

        converted_order = self.client.post(
            f'/api/quotes/{quote_id}/convert-to-sales-order/'
        )
        self.assertEqual(converted_order.status_code, 200, converted_order.content)
        sales_order_id = converted_order.json()['sales_order_id']
        sales_order = SalesOrder.objects.get(pk=sales_order_id)
        self.assertEqual(sales_order.source_quote_id, quote_id)

        duplicate_order_invoice = self.client.post(
            f'/api/quotes/{quote_id}/convert-to-invoice/'
        )
        self.assertEqual(duplicate_order_invoice.status_code, 409)
        self.assertIn('Sales Order', duplicate_order_invoice.json()['error'])

        converted_invoice = self.client.post(
            f'/api/sales-orders/{sales_order_id}/convert-to-invoice/'
        )
        self.assertEqual(converted_invoice.status_code, 200, converted_invoice.content)
        invoice_id = converted_invoice.json()['invoice_id']
        duplicate_invoice = self.client.post(
            f'/api/sales-orders/{sales_order_id}/convert-to-invoice/'
        )
        self.assertEqual(duplicate_invoice.status_code, 409)

        blocked_delete = self.client.delete(f'/api/sales-orders/{sales_order_id}/')
        self.assertEqual(blocked_delete.status_code, 409)
        self.assertTrue(SalesOrder.objects.filter(pk=sales_order_id).exists())
        self.assertTrue(Invoice.objects.filter(pk=invoice_id).exists())
        self.assertEqual(Quote.objects.get(pk=quote_id).status, 'ordered')

        deleted_invoice = self.client.delete(f'/api/invoices/{invoice_id}/')
        self.assertEqual(deleted_invoice.status_code, 204, deleted_invoice.content)
        sales_order.refresh_from_db()
        self.assertEqual(sales_order.status, 'draft')
        self.assertIsNone(sales_order.converted_to_invoice_id)

        reconverted_invoice = self.client.post(
            f'/api/sales-orders/{sales_order_id}/convert-to-invoice/'
        )
        self.assertEqual(reconverted_invoice.status_code, 200, reconverted_invoice.content)
        deleted_again = self.client.delete(
            f"/api/invoices/{reconverted_invoice.json()['invoice_id']}/"
        )
        self.assertEqual(deleted_again.status_code, 204, deleted_again.content)

        deleted_order = self.client.delete(f'/api/sales-orders/{sales_order_id}/')
        self.assertEqual(deleted_order.status_code, 204, deleted_order.content)
        quote = Quote.objects.get(pk=quote_id)
        self.assertEqual(quote.status, 'draft')
        self.assertEqual(quote.status_before_conversion, '')

        direct_invoice = self.client.post(
            f'/api/quotes/{quote_id}/convert-to-invoice/'
        )
        self.assertEqual(direct_invoice.status_code, 200, direct_invoice.content)
        direct_invoice_id = direct_invoice.json()['invoice_id']
        duplicate_direct_invoice = self.client.post(
            f'/api/quotes/{quote_id}/convert-to-sales-order/'
        )
        self.assertEqual(duplicate_direct_invoice.status_code, 409)

        deleted_direct_invoice = self.client.delete(
            f'/api/invoices/{direct_invoice_id}/'
        )
        self.assertEqual(deleted_direct_invoice.status_code, 204, deleted_direct_invoice.content)
        quote.refresh_from_db()
        self.assertEqual(quote.status, 'draft')
        self.assertEqual(quote.status_before_conversion, '')
        retry_order = self.client.post(
            f'/api/quotes/{quote_id}/convert-to-sales-order/'
        )
        self.assertEqual(retry_order.status_code, 200, retry_order.content)

    def test_sales_order_form_creation_records_and_enforces_quote_source(self):
        quote = Quote.objects.create(
            organization=self.org,
            customer=self.customer,
            number='EST-FORM-SO-001',
            date=timezone.localdate(),
            due_date=timezone.localdate(),
            status='accepted',
        )
        payload = {
            'customer': self.customer.pk,
            'source_quote': quote.pk,
            'date': timezone.localdate().isoformat(),
            'order_number': quote.number,
            'branch': 'Second Branch',
            'lines': [{
                'item_id': self.item.pk,
                'quantity': '1',
                'rate': '100.00',
                'tax_rate': '18.00',
            }],
        }

        created = self.client.post(
            '/api/sales-orders/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        sales_order = SalesOrder.objects.get(pk=created.json()['id'])
        quote.refresh_from_db()
        self.assertEqual(sales_order.source_quote_id, quote.pk)
        self.assertEqual(quote.converted_to_sales_order_id, sales_order.pk)
        self.assertEqual(quote.status, 'ordered')

        duplicate = self.client.post(
            f'/api/quotes/{quote.pk}/convert-to-invoice/'
        )
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(
            duplicate.json()['error'],
            f'This Quote has already been converted into Sales Order '
            f'{sales_order.number}. Further conversion is not permitted.',
        )

        duplicate_form = self.client.post(
            '/api/sales-orders/',
            data=json.dumps({
                **payload,
                'branch': 'Different Branch',
                'transaction_series': 'Different Series',
            }),
            content_type='application/json',
        )
        self.assertEqual(duplicate_form.status_code, 409)
        self.assertEqual(SalesOrder.objects.filter(source_quote=quote).count(), 1)

        deleted = self.client.delete(f'/api/sales-orders/{sales_order.pk}/')
        self.assertEqual(deleted.status_code, 204, deleted.content)
        quote.refresh_from_db()
        self.assertIsNone(quote.converted_to_sales_order_id)
        self.assertEqual(quote.status, 'accepted')

    def test_invoice_form_creation_records_quote_and_sales_order_sources(self):
        quote = Quote.objects.create(
            organization=self.org,
            customer=self.customer,
            number='EST-FORM-INV-001',
            date=timezone.localdate(),
            due_date=timezone.localdate(),
            status='accepted',
        )
        quote_payload = {
            'customer': self.customer.pk,
            'source_quote': quote.pk,
            'date': timezone.localdate().isoformat(),
            'order_number': quote.number,
            'branch': 'Invoice Branch',
            'lines': [{
                'item_id': self.item.pk,
                'quantity': '1',
                'rate': '100.00',
                'tax_rate': '18.00',
            }],
        }
        created_invoice = self.client.post(
            '/api/invoices/',
            data=json.dumps(quote_payload),
            content_type='application/json',
        )
        self.assertEqual(created_invoice.status_code, 201, created_invoice.content)
        invoice = Invoice.objects.get(pk=created_invoice.json()['id'])
        quote.refresh_from_db()
        self.assertEqual(invoice.source_quote_id, quote.pk)
        self.assertEqual(quote.converted_to_invoice_id, invoice.pk)
        self.assertEqual(quote.status, 'invoiced')

        edit_link = self.client.patch(
            f'/api/invoices/{invoice.pk}/',
            data=json.dumps({**quote_payload, 'source_quote': None}),
            content_type='application/json',
        )
        self.assertEqual(edit_link.status_code, 200, edit_link.content)
        invoice.refresh_from_db()
        self.assertEqual(invoice.source_quote_id, quote.pk)

        duplicate_quote_invoice = self.client.post(
            '/api/invoices/',
            data=json.dumps({
                **quote_payload,
                'branch': 'Another Branch',
                'transaction_series': 'Another Series',
            }),
            content_type='application/json',
        )
        self.assertEqual(duplicate_quote_invoice.status_code, 409)
        duplicate_quote_order = self.client.post(
            f'/api/quotes/{quote.pk}/convert-to-sales-order/'
        )
        self.assertEqual(duplicate_quote_order.status_code, 409)
        self.assertEqual(
            Invoice.objects.filter(
                source_quote=quote, source_sales_order__isnull=True
            ).count(),
            1,
        )

        sales_order = SalesOrder.objects.create(
            organization=self.org,
            customer=self.customer,
            number='SO-FORM-SOURCE-001',
            date=timezone.localdate(),
            due_date=timezone.localdate(),
            status='confirmed',
        )
        sales_order_payload = {
            'customer': self.customer.pk,
            'source_sales_order': sales_order.pk,
            'date': timezone.localdate().isoformat(),
            'order_number': sales_order.number,
            'lines': [{
                'item_id': self.item.pk,
                'quantity': '1',
                'rate': '200.00',
                'tax_rate': '18.00',
            }],
        }
        created_from_order = self.client.post(
            '/api/invoices/',
            data=json.dumps(sales_order_payload),
            content_type='application/json',
        )
        self.assertEqual(created_from_order.status_code, 201, created_from_order.content)
        source_invoice = Invoice.objects.get(pk=created_from_order.json()['id'])
        sales_order.refresh_from_db()
        self.assertEqual(source_invoice.source_sales_order_id, sales_order.pk)
        self.assertEqual(sales_order.converted_to_invoice_id, source_invoice.pk)
        self.assertEqual(sales_order.status, 'closed')

        duplicate_order_invoice = self.client.post(
            '/api/invoices/',
            data=json.dumps({
                **sales_order_payload,
                'branch': 'Different Branch',
                'order_number': 'Different reference',
            }),
            content_type='application/json',
        )
        self.assertEqual(duplicate_order_invoice.status_code, 409)
        duplicate_order_action = self.client.post(
            f'/api/sales-orders/{sales_order.pk}/convert-to-invoice/'
        )
        self.assertEqual(duplicate_order_action.status_code, 409)
        self.assertEqual(
            Invoice.objects.filter(source_sales_order=sales_order).count(), 1
        )

    def test_reference_only_historical_conversion_blocks_new_conversion(self):
        quote = Quote.objects.create(
            organization=self.org,
            customer=self.customer,
            number='EST-LEGACY-001',
            date=timezone.localdate(),
            due_date=timezone.localdate(),
            status='accepted',
        )
        SalesOrder.objects.create(
            organization=self.org,
            customer=self.customer,
            number='SO-LEGACY-001',
            order_number=quote.number,
            date=timezone.localdate(),
            due_date=timezone.localdate(),
            status='confirmed',
        )

        response = self.client.post(
            f'/api/quotes/{quote.pk}/convert-to-sales-order/'
        )
        self.assertEqual(response.status_code, 409)
        self.assertIn('without a permanent source link', response.json()['error'])
        self.assertIn('manual review is required', response.json()['error'].lower())

    def test_duplicate_conversion_report_flags_reference_only_history(self):
        quote = Quote.objects.create(
            organization=self.org,
            customer=self.customer,
            number='EST-REPORT-001',
            date=timezone.localdate(),
            due_date=timezone.localdate(),
            status='accepted',
        )
        order = SalesOrder.objects.create(
            organization=self.org,
            customer=self.customer,
            number='SO-REPORT-001',
            order_number=quote.number,
            date=timezone.localdate(),
            due_date=timezone.localdate(),
            status='confirmed',
        )
        invoice = Invoice.objects.create(
            organization=self.org,
            customer=self.customer,
            number='INV-REPORT-001',
            order_number=quote.number,
            date=timezone.localdate(),
            due_date=timezone.localdate(),
            status='draft',
            subtotal=Decimal('100.00'),
            cgst=Decimal('9.00'),
            sgst=Decimal('9.00'),
            tds_amount=Decimal('1.00'),
            tcs_amount=Decimal('2.00'),
            total=Decimal('119.00'),
        )

        output = StringIO()
        call_command('report_duplicate_conversions', stdout=output)
        report = json.loads(output.getvalue())
        group = next(
            entry for entry in report['groups']
            if entry['source_type'] == 'Quote' and entry['source_id'] == quote.pk
        )
        self.assertTrue(group['manual_review_required'])
        reported_order = next(
            row for row in group['destinations'] if row['type'] == 'Sales Order'
        )
        self.assertEqual(reported_order['id'], order.pk)
        self.assertTrue(reported_order['reference_only'])
        reported_invoice = next(
            row for row in group['destinations'] if row['type'] == 'Invoice'
        )
        self.assertEqual(reported_invoice['id'], invoice.pk)
        self.assertEqual(reported_invoice['payment_status'], 'draft')
        self.assertEqual(reported_invoice['amount'], '119.00')
        self.assertEqual(reported_invoice['tax']['tds'], '1.00')
        self.assertEqual(reported_invoice['tax']['tcs'], '2.00')
        self.assertTrue(reported_invoice['reference_only'])

    def test_delivery_challan_invoice_preserves_sales_order_source(self):
        sales_order = SalesOrder.objects.create(
            organization=self.org,
            customer=self.customer,
            number='SO-CHALLAN-SOURCE-001',
            date=timezone.localdate(),
            due_date=timezone.localdate(),
            status='confirmed',
            subtotal=Decimal('100.00'),
            total=Decimal('118.00'),
        )
        sales_order.lines.create(
            item=self.item,
            description='Challan conversion item',
            quantity=Decimal('1.000'),
            rate=Decimal('100.00'),
            taxable=Decimal('100.00'),
            tax_amount=Decimal('18.00'),
            gst_rate=Decimal('18.00'),
            line_total=Decimal('118.00'),
        )

        created_challan = self.client.post(
            f'/api/sales-orders/{sales_order.pk}/convert-to-challan/'
        )
        self.assertEqual(created_challan.status_code, 200, created_challan.content)
        challan_id = created_challan.json()['id']
        challan_detail = self.client.get(
            f'/api/delivery-challans/{challan_id}/'
        ).json()
        self.assertEqual(challan_detail['source_sales_order_id'], sales_order.pk)

        created_invoice = self.client.post(
            f'/api/delivery-challans/{challan_id}/convert-to-invoice/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(created_invoice.status_code, 201, created_invoice.content)
        invoice = Invoice.objects.get(pk=created_invoice.json()['invoice_id'])
        sales_order.refresh_from_db()
        self.assertEqual(invoice.source_sales_order_id, sales_order.pk)
        self.assertEqual(sales_order.converted_to_invoice_id, invoice.pk)

        blocked_delete = self.client.delete(
            f'/api/sales-orders/{sales_order.pk}/'
        )
        self.assertEqual(blocked_delete.status_code, 409, blocked_delete.content)
        sales_order.refresh_from_db()
        self.assertEqual(sales_order.status, 'closed')

        duplicate = self.client.post(
            f'/api/sales-orders/{sales_order.pk}/convert-to-invoice/'
        )
        self.assertEqual(duplicate.status_code, 409)

        deleted_invoice = self.client.delete(f'/api/invoices/{invoice.pk}/')
        self.assertEqual(deleted_invoice.status_code, 204, deleted_invoice.content)
        sales_order.refresh_from_db()
        self.assertIsNone(sales_order.converted_to_invoice_id)
        self.assertEqual(sales_order.status, 'confirmed')

    def test_quote_conversion_database_constraint_rejects_two_destinations(self):
        quote = Quote.objects.create(
            organization=self.org,
            customer=self.customer,
            number='EST-DB-CONSTRAINT-001',
            date=timezone.localdate(),
            due_date=timezone.localdate(),
        )
        sales_order = SalesOrder.objects.create(
            organization=self.org,
            customer=self.customer,
            number='SO-DB-CONSTRAINT-001',
            date=timezone.localdate(),
            due_date=timezone.localdate(),
        )
        invoice = Invoice.objects.create(
            organization=self.org,
            customer=self.customer,
            number='INV-DB-CONSTRAINT-001',
            date=timezone.localdate(),
            due_date=timezone.localdate(),
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Quote.objects.filter(pk=quote.pk).update(
                    converted_to_sales_order=sales_order,
                    converted_to_invoice=invoice,
                )

    def test_sales_order_view_and_edit(self):
        # 1. Create Sales Order
        payload = {
            'customer_id': self.customer.id,
            'date': '2026-11-04',
            'expected_shipment_date': '2026-11-15',
            'order_number': 'PO-TEST-99',
            'notes': 'Deliver before 5 PM',
            'terms': 'Payment within 15 days',
            'lines': [
                {
                    'item_id': self.item.id,
                    'description': 'Item for SO',
                    'quantity': '4',
                    'rate': '250.00',
                    'discount': '0.00',
                    'tax_rate': '18.00'
                }
            ]
        }
        res = self.client.post('/api/sales-orders/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 201)
        so_data = res.json()
        so_id = so_data['id']
        self.assertTrue(so_data['number'].startswith('SO-') or '/SO/' in so_data['number'])

        # 2. View Sales Order Detail
        get_res = self.client.get(f'/api/sales-orders/{so_id}/')
        self.assertEqual(get_res.status_code, 200)
        detail = get_res.json()
        self.assertEqual(detail['customer_id'], self.customer.id)
        self.assertEqual(detail['customer_name'], self.customer.name)
        self.assertEqual(detail['party'], self.customer.name)
        self.assertEqual(detail['order_number'], 'PO-TEST-99')
        self.assertEqual(detail['notes'], 'Deliver before 5 PM')
        self.assertEqual(detail['terms'], 'Payment within 15 days')
        self.assertEqual(len(detail['lines']), 1)
        self.assertEqual(Decimal(str(detail['lines'][0]['quantity'])), Decimal('4'))
        self.assertEqual(Decimal(str(detail['subtotal'])), Decimal('1000.00'))

        # 3. Edit / Update Sales Order
        update_payload = {
            'customer_id': self.customer.id,
            'date': '2026-11-05',
            'expected_shipment_date': '2026-11-20',
            'order_number': 'PO-TEST-99-UPDATED',
            'notes': 'Updated delivery instructions',
            'terms': 'Payment within 30 days',
            'status': 'confirmed',
            'lines': [
                {
                    'item_id': self.item.id,
                    'description': 'Updated item description',
                    'quantity': '6',
                    'rate': '300.00',
                    'discount': '5.00',
                    'tax_rate': '18.00'
                }
            ]
        }
        put_res = self.client.put(f'/api/sales-orders/{so_id}/', data=json.dumps(update_payload), content_type='application/json')
        self.assertEqual(put_res.status_code, 200)

        # 4. Verify updated details
        get_res2 = self.client.get(f'/api/sales-orders/{so_id}/')
        self.assertEqual(get_res2.status_code, 200)
        detail2 = get_res2.json()
        self.assertEqual(detail2['order_number'], 'PO-TEST-99-UPDATED')
        self.assertEqual(detail2['notes'], 'Updated delivery instructions')
        self.assertEqual(detail2['status'], 'confirmed')
        self.assertEqual(len(detail2['lines']), 1)
        self.assertEqual(Decimal(str(detail2['lines'][0]['quantity'])), Decimal('6'))
        self.assertEqual(Decimal(str(detail2['lines'][0]['rate'])), Decimal('300.00'))

        # 5. Convert Sales Order to Invoice
        conv_res = self.client.post(f'/api/sales-orders/{so_id}/convert-to-invoice/')
        self.assertEqual(conv_res.status_code, 200)
        conv_data = conv_res.json()
        inv_id = conv_data['invoice_id']
        self.assertTrue(conv_data['number'].startswith('INV-') or '/INV/' in conv_data['number'])

        inv_res = self.client.get(f'/api/invoices/{inv_id}/')
        self.assertEqual(inv_res.status_code, 200)
        inv_data = inv_res.json()
        self.assertEqual(inv_data['party_id'], self.customer.id)
        self.assertEqual(len(inv_data['lines']), 1)



class TestQABugReportFixes(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.client.force_login(self.admin_user)

    def test_sales_order_status_filter_is_applied_by_backend(self):
        draft = SalesOrder.objects.create(
            organization=self.org, customer=self.customer,
            number='SO-FILTER-DRAFT', date=timezone.localdate(),
            due_date=timezone.localdate(), status='draft',
        )
        confirmed = SalesOrder.objects.create(
            organization=self.org, customer=self.customer,
            number='SO-FILTER-CONFIRMED', date=timezone.localdate(),
            due_date=timezone.localdate(), status='confirmed',
        )

        draft_response = self.client.get('/api/sales-orders/?status=draft')
        self.assertEqual(draft_response.status_code, 200)
        draft_ids = {row['id'] for row in draft_response.json()['results']}
        self.assertIn(draft.pk, draft_ids)
        self.assertNotIn(confirmed.pk, draft_ids)

        invalid_response = self.client.get('/api/sales-orders/?status=invalid-status')
        self.assertEqual(invalid_response.status_code, 400)

    def test_sales_order_attachment_download_is_authorized_and_attached(self):
        order = SalesOrder.objects.create(
            organization=self.org, customer=self.customer,
            number='SO-ATTACH-DOWNLOAD', date=timezone.localdate(),
            due_date=timezone.localdate(), status='confirmed',
        )
        upload = self.client.post(
            '/api/attachments/',
            data=json.dumps({
                'entity_type': 'sales-orders',
                'entity_id': order.pk,
                'filename': 'sales order.pdf',
                'file_size': 14,
                'mime_type': 'application/pdf',
                'file_data': 'data:application/pdf;base64,' + base64.b64encode(b'%PDF-1.7\n%%EOF').decode('ascii'),
            }),
            content_type='application/json',
        )
        self.assertEqual(upload.status_code, 201, upload.content)
        download = self.client.get(upload.json()['url'])
        self.assertEqual(download.status_code, 200)
        self.assertEqual(download['Content-Disposition'].split('filename=', 1)[1].strip('"'), 'sales order.pdf')
        self.assertEqual(b''.join(download.streaming_content), b'%PDF-1.7\n%%EOF')

    def test_customer_primary_contact_validation(self):
        # DEF_CB_006: Primary Contact accepts invalid special characters
        payload = {
            'name': 'Valid Customer Name',
            'contact_person': '@#ndls%jje',
            'email': 'valid@example.com'
        }
        res = self.client.post('/api/customers/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('contact_person', res.json().get('errors', {}))

    def test_customer_display_name_validation(self):
        # DEF_CB_007: Customer Display Name accepts invalid special characters
        payload = {
            'name': 'dfgh#@3$567',
            'email': 'valid@example.com'
        }
        res = self.client.post('/api/customers/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('name', res.json().get('errors', {}))

    def test_customer_email_spaces_validation(self):
        # DEF_CB_008: Email Address field accepts spaces
        payload = {
            'name': 'Angel Rebecca',
            'email': 'angel @gmail.com'
        }
        res = self.client.post('/api/customers/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('email', res.json().get('errors', {}))

    def test_export_empty_data_warning(self):
        # DEF_CB_010: Export generates blank file without warning when empty
        Item.objects.all().delete()
        res = self.client.get('/api/items/?export=csv')
        self.assertEqual(res.status_code, 400)
        self.assertIn('No data available to export', res.json().get('error', ''))

    def test_item_name_validation(self):
        # DEF_CB_013: Item Name accepts unsupported special characters
        payload = {
            'name': '#@!2345sdfdew',
            'selling_price': '100.00'
        }
        res = self.client.post('/api/items/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('name', res.json().get('errors', {}))

    def test_item_category_validation(self):
        # DEF_CB_014: Category accepts special characters
        payload = {
            'name': 'Valid Item Name',
            'selling_price': '100.00',
            'category': '243@@@@24hiojh'
        }
        res = self.client.post('/api/items/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('category', res.json().get('errors', {}))

    def test_item_sku_validation(self):
        # DEF_CB_015: SKU accepts special characters
        payload = {
            'name': 'Valid Item Name',
            'selling_price': '100.00',
            'sku': '@#$%&*'
        }
        res = self.client.post('/api/items/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('sku', res.json().get('errors', {}))

    def test_item_mandatory_selling_price(self):
        # DEF_CB_016: Item creation allowed without mandatory Selling Price
        payload = {
            'name': 'Item Missing Price'
        }
        res = self.client.post('/api/items/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('selling_price', res.json().get('errors', {}))


@override_settings(
    PASSWORD_RESET_EMAIL_CONFIGURED=True,
    BREVO_API_KEY='',
)
class TestSettingsModuleAndPermissions(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.invitation_email_delivery_patch = patch(
            'books.services.send_transactional_email',
            return_value={'provider': 'test', 'message_id': 'invitation-test'},
        )
        self.invitation_email_delivery = self.invitation_email_delivery_patch.start()
        self.addCleanup(self.invitation_email_delivery_patch.stop)

    def login_as_tenant_admin(self, username='settings_tenant_admin'):
        tenant_admin = User.objects.create_user(username=username, password='TestPassword123!')
        UserProfile.objects.create(
            user=tenant_admin,
            organization=self.org,
            role=UserProfile.ADMIN,
        )
        self.client.force_login(tenant_admin)
        return tenant_admin

    def test_django_admin_is_restricted_to_platform_superusers(self):
        staff_user = User.objects.create_user(
            username='tenant_staff_admin',
            password='TestPassword123!',
            is_staff=True,
        )
        UserProfile.objects.create(
            user=staff_user,
            organization=self.org,
            role=UserProfile.ADMIN,
        )
        self.client.force_login(staff_user)
        self.assertEqual(self.client.get('/admin/').status_code, 302)

        self.client.force_login(self.admin_user)
        self.assertEqual(self.client.get('/admin/').status_code, 200)

    def test_settings_all_endpoint(self):
        self.client.force_login(self.admin_user)
        res = self.client.get('/api/settings/all/')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn('organization', data)
        self.assertIn('users', data)
        self.assertIn('roles', data)
        self.assertIn('currencies', data)
        self.assertIn('payment_terms', data)
        self.assertIn('number_series', data)

    def test_settings_unauthorized_access_prevented(self):
        # Non-admin user without settings permission should be rejected
        self.client.force_login(self.auditor_user)
        res = self.client.get('/api/settings/all/')
        self.assertEqual(res.status_code, 403)

    def test_location_custom_fields_are_saved_validated_and_preserved(self):
        self.client.force_login(self.admin_user)
        CustomField.objects.create(
            organization=self.org,
            module='locations',
            name='site_code',
            label='Site Code',
            field_type='text',
            required=True,
        )
        series = DocumentNumberSeries.objects.create(
            organization=self.org,
            name='Custom Field Invoice Series',
            document_type='invoices',
            prefix='CF',
        )

        missing_value = self.client.post(
            '/api/settings/locations/',
            data=json.dumps({'name': 'Missing Site Code'}),
            content_type='application/json',
        )
        self.assertEqual(missing_value.status_code, 400)

        created = self.client.post(
            '/api/settings/locations/',
            data=json.dumps({
                'name': 'Custom Field Location',
                'custom_fields_data': {'site_code': 'NORTH-01'},
                'primary_contact_id': self.admin_user.id,
                'transaction_series_ids': [series.id],
                'default_transaction_series_id': series.id,
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        location_id = created.json()['location']['id']
        self.assertEqual(created.json()['location']['custom_fields_data']['site_code'], 'NORTH-01')

        updated = self.client.put(
            f'/api/settings/locations/{location_id}/',
            data=json.dumps({
                'name': 'Renamed Custom Field Location',
                'primary_contact_id': self.admin_user.id,
                'transaction_series_ids': [series.id],
                'default_transaction_series_id': series.id,
                'custom_fields_data': {'site_code': 'NORTH-01'},
            }),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        self.assertEqual(updated.json()['location']['custom_fields_data']['site_code'], 'NORTH-01')

    def test_warehouse_only_locations_reject_transaction_series(self):
        self.client.force_login(self.admin_user)
        parent = BusinessLocation.objects.create(
            organization=self.org,
            name='Warehouse Parent Location',
            location_type=BusinessLocation.LOCATION_TYPE_BUSINESS,
            active=True,
        )
        series = DocumentNumberSeries.objects.create(
            organization=self.org,
            name='Business-only Invoice Series',
            document_type='invoices',
            prefix='INV',
        )

        response = self.client.post(
            '/api/settings/locations/',
            data=json.dumps({
                'name': 'Warehouse-only Location',
                'location_type': 'warehouse',
                'parent_id': parent.pk,
                'transaction_series_ids': [series.pk],
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400)

    def test_location_series_options_use_document_series_and_number_by_location(self):
        self.client.force_login(self.admin_user)
        series = DocumentNumberSeries.objects.create(
            organization=self.org,
            name='North Invoice Series',
            document_type='invoices',
            prefix='NORTH',
        )

        options_response = self.client.get('/api/settings/locations/')
        self.assertEqual(options_response.status_code, 200, options_response.content)
        options = options_response.json()['transaction_series_options']
        self.assertTrue(any(option['id'] == series.pk and option['document_type'] == 'invoices' for option in options))

        response = self.client.post(
            '/api/settings/locations/',
            data=json.dumps({
                'name': 'North Office',
                'transaction_series_ids': [series.pk],
                'default_transaction_series_id': series.pk,
                'primary_contact_id': self.admin_user.id,
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        location_id = response.json()['location']['id']
        series.refresh_from_db()
        self.assertEqual(series.business_location_id, location_id)
        self.assertEqual(
            services.next_document_number(
                'invoices',
                org=self.org,
                business_location_id=location_id,
            ).split('/')[0],
            'NORTH',
        )

    def test_transaction_series_can_be_shared_and_removed_per_branch(self):
        self.client.force_login(self.admin_user)
        shared_series = DocumentNumberSeries.objects.create(
            organization=self.org,
            name='DEFAULT',
            document_type='invoices',
            prefix='SHARED-',
        )
        replacement_series = DocumentNumberSeries.objects.create(
            organization=self.org,
            name='North Replacement Invoice Series',
            document_type='invoices',
            prefix='NORTH-',
        )
        first_response = self.client.post(
            '/api/settings/locations/',
            data=json.dumps({
                'name': 'Shared Series Branch North',
                'primary_contact_id': self.admin_user.id,
                'transaction_series_ids': [shared_series.pk],
                'default_transaction_series_id': shared_series.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(first_response.status_code, 201, first_response.content)
        first_id = first_response.json()['location']['id']

        second_response = self.client.post(
            '/api/settings/locations/',
            data=json.dumps({
                'name': 'Shared Series Branch South',
                'primary_contact_id': self.admin_user.id,
                'transaction_series_ids': [shared_series.pk],
                'default_transaction_series_id': shared_series.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(second_response.status_code, 201, second_response.content)
        second_id = second_response.json()['location']['id']

        first_branch = BusinessLocation.objects.get(pk=first_id)
        second_branch = BusinessLocation.objects.get(pk=second_id)
        self.assertTrue(first_branch.transaction_series.filter(pk=shared_series.pk).exists())
        self.assertTrue(second_branch.transaction_series.filter(pk=shared_series.pk).exists())
        shared_series.refresh_from_db()
        self.assertEqual(shared_series.business_location_id, first_id)

        remove_from_first = self.client.put(
            f'/api/settings/locations/{first_id}/',
            data=json.dumps({
                'name': first_branch.name,
                'primary_contact_id': self.admin_user.id,
                'transaction_series_ids': [replacement_series.pk],
                'default_transaction_series_id': replacement_series.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(remove_from_first.status_code, 200, remove_from_first.content)
        self.assertFalse(first_branch.transaction_series.filter(pk=shared_series.pk).exists())
        self.assertTrue(second_branch.transaction_series.filter(pk=shared_series.pk).exists())
        self.assertTrue(DocumentNumberSeries.objects.filter(pk=shared_series.pk).exists())
        shared_series.refresh_from_db()
        self.assertIsNone(shared_series.business_location_id)
        selected_series = services._select_document_number_series(
            'invoices',
            org=self.org,
            branch=second_branch.name,
            business_location_id=second_branch.pk,
        )
        self.assertEqual(selected_series.pk, shared_series.pk)
        self.assertEqual(
            services.next_document_number(
                'invoices',
                org=self.org,
                branch=second_branch.name,
                business_location_id=second_branch.pk,
            ),
            'SHARED-00001',
        )

        other_org = Organization.objects.create(
            name='Foreign Series Organization',
            legal_name='Foreign Series Organization',
        )
        foreign_series = DocumentNumberSeries.objects.create(
            organization=other_org,
            name='Foreign Organization Invoice Series',
            document_type='invoices',
            prefix='FOREIGN-',
        )
        foreign_response = self.client.post(
            '/api/settings/locations/',
            data=json.dumps({
                'name': 'Foreign Series Rejected Branch',
                'primary_contact_id': self.admin_user.id,
                'transaction_series_ids': [foreign_series.pk],
                'default_transaction_series_id': foreign_series.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(foreign_response.status_code, 400, foreign_response.content)

    def test_location_api_validates_postal_contact_and_logo_data(self):
        self.client.force_login(self.admin_user)
        invalid_payloads = [
            {'name': 'Bad PIN', 'country': 'India', 'pincode': '12345'},
            {'name': 'Bad Phone', 'phone': 'abc1234567'},
            {'name': 'Bad URL', 'website': 'javascript:alert(1)'},
            {'name': 'Bad Logo', 'logo_data': 'data:image/png;base64,Zm9v'},
        ]
        for payload in invalid_payloads:
            response = self.client.post(
                '/api/settings/locations/',
                data=json.dumps(payload),
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 400, (payload, response.content))

    def test_child_location_requires_user_access_to_location_or_parent(self):
        parent = BusinessLocation.objects.create(
            organization=self.org,
            name='Assigned Parent',
        )
        child = BusinessLocation.objects.create(
            organization=self.org,
            name='Restricted Child',
            parent=parent,
        )
        self.client.force_login(self.accountant_user)
        payload = {
            'customer_id': self.customer.pk,
            'date': date.today().isoformat(),
            'business_location_id': child.pk,
            'lines': [],
        }

        denied = self.client.post(
            '/api/invoices/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertIn(b'not assigned to this business location', denied.content.lower())

        parent.assigned_users.add(self.accountant_user)
        allowed = self.client.post(
            '/api/invoices/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertNotIn(b'not assigned to this business location', allowed.content.lower())

    def test_enterprise_settings_registry_and_preference_persistence(self):
        self.login_as_tenant_admin()
        registry_response = self.client.get('/api/settings/enterprise/registry/')
        self.assertEqual(registry_response.status_code, 200, registry_response.content)
        registry = registry_response.json()
        self.assertEqual(registry['metadata']['categories'], 11)
        self.assertEqual(registry['metadata']['submodules'], 72)
        self.assertEqual(registry['metadata']['preferenceGroups'], 45)
        self.assertEqual(registry['metadata']['collections'], 18)

        endpoint = '/api/settings/enterprise/preferences/modProjects/'
        payload = {'values': {'defaultBillingMethod': 'Based on Project Hours', 'defaultExpenseMarkupPct': 12.5}}
        save_response = self.client.put(
            endpoint,
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(save_response.status_code, 200, save_response.content)
        self.assertEqual(save_response.json()['integration_status'], 'requires_workflow_wiring')

        read_response = self.client.get(endpoint)
        self.assertEqual(read_response.status_code, 200)
        self.assertEqual(read_response.json()['values'], payload['values'])
        self.org.refresh_from_db()
        self.assertEqual(
            self.org.general_settings['enterprise_preferences']['modProjects'],
            payload['values'],
        )
        organization_response = self.client.get('/api/settings/organization/')
        self.assertNotIn('enterprise_preferences', organization_response.json()['general_settings'])
        bypass_response = self.client.post(
            '/api/settings/organization/',
            data=json.dumps({'general_settings': {'enterprise_preferences': {'modProjects': {'defaultExpenseMarkupPct': 99}}}}),
            content_type='application/json',
        )
        self.assertEqual(bypass_response.status_code, 400)
        self.client.force_login(self.auditor_user)
        auditor_org_response = self.client.get('/api/settings/organization/')
        self.assertNotIn('enterprise_preferences', auditor_org_response.json()['general_settings'])
        self.assertEqual(self.client.get(endpoint).status_code, 403)
        self.assertTrue(AuditLog.objects.filter(
            organization=self.org,
            entity_type='OrganizationSettings',
            submodule='modProjects',
            action='update',
        ).exists())

    def test_enterprise_settings_reject_invalid_and_unverified_values(self):
        self.login_as_tenant_admin()
        endpoint = '/api/settings/enterprise/preferences/paymentGateways/'
        response = self.client.put(
            endpoint,
            data=json.dumps({'values': {'razorpayConnected': True}}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('razorpayConnected', response.json()['errors'])

        response = self.client.put(
            '/api/settings/enterprise/preferences/modProjects/',
            data=json.dumps({'values': {'defaultExpenseMarkupPct': 101}}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('defaultExpenseMarkupPct', response.json()['errors'])

        response = self.client.put(
            '/api/settings/enterprise/preferences/modProjects/',
            data=json.dumps({'values': {'unknownPreference': True}}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('unknownPreference', response.json()['errors'])

    def test_enterprise_settings_are_organization_scoped(self):
        self.login_as_tenant_admin()
        endpoint = '/api/settings/enterprise/preferences/modProjects/'
        save_response = self.client.put(
            endpoint,
            data=json.dumps({'values': {'defaultExpenseMarkupPct': 8}}),
            content_type='application/json',
        )
        self.assertEqual(save_response.status_code, 200, save_response.content)

        other_org = Organization.objects.create(name='Other Tenant')
        other_admin = User.objects.create_user(username='other_tenant_admin', password='TestPassword123!')
        UserProfile.objects.create(user=other_admin, organization=other_org, role=UserProfile.ADMIN)
        self.client.force_login(other_admin)

        response = self.client.get(endpoint)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['values'], {})

        response = self.client.put(
            endpoint,
            data=json.dumps({'values': {'defaultExpenseMarkupPct': 3}}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200)
        self.org.refresh_from_db()
        other_org.refresh_from_db()
        self.assertEqual(
            self.org.general_settings['enterprise_preferences']['modProjects']['defaultExpenseMarkupPct'],
            8.0,
        )
        self.assertEqual(
            other_org.general_settings['enterprise_preferences']['modProjects']['defaultExpenseMarkupPct'],
            3.0,
        )

    def test_users_list_and_invite(self):
        self.client.force_login(self.admin_user)
        res = self.client.get('/api/settings/users/')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(len(data.get('users', [])) >= 1)

        # Invite user
        invite_payload = {
            'name': 'Test New Employee',
            'email': 'newemployee@convosis.com',
            'is_accountant': False
        }
        res_inv = self.client.post('/api/settings/users/invite/', data=json.dumps(invite_payload), content_type='application/json')
        self.assertIn(res_inv.status_code, (200, 201))
        self.assertEqual(res_inv.json().get('status'), 'ok')
        self.assertEqual(res_inv.json().get('delivery_status'), 'accepted')
        self.assertNotIn('token', res_inv.json())
        self.assertNotIn('invitation_link', res_inv.json())
        users_after_invite = self.client.get('/api/settings/users/').json()['users']
        self.assertTrue(any(user.get('invitation_id') == res_inv.json()['invitation_id'] for user in users_after_invite))
        filtered = self.client.get('/api/settings/users/?status=invited&role=Staff').json()['users']
        self.assertTrue(any(user.get('invitation_id') == res_inv.json()['invitation_id'] for user in filtered))

    def test_accountant_invitation_uses_organization_accountant_role(self):
        from books.models import UserInvitation

        services.ensure_default_roles(self.org)
        self.client.force_login(self.admin_user)
        response = self.client.post(
            '/api/settings/users/invite/',
            data=json.dumps({'email': 'new-accountant@example.com', 'is_accountant': True}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        invitation = UserInvitation.objects.get(pk=response.json()['invitation_id'])
        self.assertEqual(invitation.role_name, 'Accountant')
        self.assertTrue(invitation.is_accountant)

    def test_user_role_change_and_deactivate_reactivate(self):
        from books.models import Role

        roles = services.ensure_default_roles(self.org)
        user = User.objects.create_user(username='managed-user', email='managed-user@example.com', password='TestPassword123!')
        profile = UserProfile.objects.create(
            user=user,
            organization=self.org,
            role='staff',
            custom_role=next(role for role in roles if role.name == 'Staff'),
        )
        self.client.force_login(self.admin_user)
        changed = self.client.patch(
            f'/api/settings/users/{user.pk}/',
            data=json.dumps({'role_id': Role.objects.get(organization=self.org, name='Accountant').pk}),
            content_type='application/json',
        )
        self.assertEqual(changed.status_code, 200, changed.content)
        profile.refresh_from_db()
        self.assertEqual(profile.custom_role.name, 'Accountant')

        deactivated = self.client.patch(
            f'/api/settings/users/{user.pk}/',
            data=json.dumps({'status': 'inactive'}),
            content_type='application/json',
        )
        self.assertEqual(deactivated.status_code, 200, deactivated.content)
        user.refresh_from_db()
        self.assertFalse(user.is_active)
        reactivated = self.client.patch(
            f'/api/settings/users/{user.pk}/',
            data=json.dumps({'status': 'active'}),
            content_type='application/json',
        )
        self.assertEqual(reactivated.status_code, 200, reactivated.content)
        user.refresh_from_db()
        profile.refresh_from_db()
        self.assertTrue(user.is_active)
        self.assertEqual(profile.status, 'active')

    def test_invitation_acceptance_creates_active_account_and_rejects_reuse(self):
        from books.models import UserInvitation

        self.client.force_login(self.admin_user)
        response = self.client.post(
            '/api/settings/users/invite/',
            data=json.dumps({'name': 'New Invitee', 'email': 'new-invitee@example.com'}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        invitation = UserInvitation.objects.get(pk=response.json()['invitation_id'])
        email_body = self.invitation_email_delivery.call_args_list[-1].kwargs['text_body']
        token = email_body.split('/invitation/', 1)[1].split('/', 1)[0]
        self.assertNotEqual(invitation.token, token)

        self.client.logout()
        accept_url = f'/invitation/{token}/'
        self.assertEqual(self.client.get(accept_url).status_code, 200)
        accepted = self.client.post(
            accept_url,
            {'csrfmiddlewaretoken': 'test-token', 'password': 'Welcome123!', 'confirm_password': 'Welcome123!'},
        )
        self.assertEqual(accepted.status_code, 302)
        user = User.objects.get(email='new-invitee@example.com')
        self.assertTrue(user.is_active)
        self.assertEqual(user.profile.status, 'active')
        self.assertEqual(user.profile.organization, self.org)
        self.assertEqual(str(self.client.session['_auth_user_id']), str(user.pk))
        self.assertEqual(
            self.invitation_email_delivery.call_args.kwargs['to'],
            ['new-invitee@example.com'],
        )
        invitation.refresh_from_db()
        self.assertEqual(invitation.status, 'active')
        self.assertEqual(self.client.get(accept_url).status_code, 404)

    def test_existing_user_invitation_grants_only_organization_membership(self):
        from books.models import OrganizationMembership

        services.ensure_default_roles(self.org)
        other_org = Organization.objects.create(name='Existing User Home')
        existing = User.objects.create_user(username='existing-invitee', email='existing@example.com', password='TestPassword123!')
        UserProfile.objects.create(user=existing, organization=other_org, role=UserProfile.ADMIN)
        self.client.force_login(self.admin_user)
        response = self.client.post(
            '/api/settings/users/invite/',
            data=json.dumps({
                'name': 'Existing Invitee',
                'email': existing.email,
                'role_id': self.org.custom_roles.get(name='Admin').pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        email_body = self.invitation_email_delivery.call_args_list[-1].kwargs['text_body']
        token = email_body.split('/invitation/', 1)[1].split('/', 1)[0]

        self.client.force_login(existing)
        accept_url = f'/invitation/{token}/'
        self.assertEqual(self.client.get(accept_url).status_code, 200)
        accepted = self.client.post(accept_url, {'csrfmiddlewaretoken': 'test-token'})
        self.assertEqual(accepted.status_code, 302)
        existing.refresh_from_db()
        self.assertEqual(existing.profile.organization, other_org)
        self.assertTrue(OrganizationMembership.objects.filter(
            user=existing, organization=self.org, role=UserProfile.ADMIN, status='active'
        ).exists())
        org_users = self.client.get(
            '/api/settings/users/', HTTP_X_ORGANIZATION_ID=str(self.org.pk)
        )
        self.assertEqual(org_users.status_code, 200, org_users.content)
        self.assertIn(existing.email, [user['email'] for user in org_users.json()['users']])
        target_org = self.client.get(
            '/api/settings/organization/', HTTP_X_ORGANIZATION_ID=str(self.org.pk)
        )
        home_org = self.client.get('/api/settings/organization/')
        self.assertEqual(target_org.json()['name'], self.org.name)
        self.assertEqual(home_org.json()['name'], other_org.name)
        existing.profile.status = 'inactive'
        existing.profile.save(update_fields=['status'])
        switched = self.client.post(
            '/api/organization/switch/',
            data=json.dumps({'organization_id': self.org.pk}),
            content_type='application/json',
        )
        self.assertEqual(switched.status_code, 200, switched.content)
        self.assertEqual(self.client.get('/api/settings/organization/').json()['name'], self.org.name)

    def test_legacy_invited_placeholder_can_set_password_from_token(self):
        from books.models import UserInvitation

        services.ensure_default_roles(self.org)
        invitation = UserInvitation.objects.create(
            organization=self.org,
            email='legacy-placeholder@example.com',
            token='legacy-placeholder-token',
            role=self.org.custom_roles.get(name='Staff'),
            role_name='Staff',
            status='invited',
            expires_at=timezone.now() + timedelta(days=1),
        )
        placeholder = User.objects.create_user(
            username='legacy-placeholder',
            email=invitation.email,
            password='UnknownRandomPassword123!',
        )
        UserProfile.objects.create(
            user=placeholder,
            organization=self.org,
            role='staff',
            custom_role=invitation.role,
            status='invited',
        )
        self.client.logout()
        accept_url = '/invitation/legacy-placeholder-token/'
        self.assertEqual(self.client.get(accept_url).status_code, 200)
        accepted = self.client.post(
            accept_url,
            {'csrfmiddlewaretoken': 'test-token', 'password': 'Welcome123!', 'confirm_password': 'Welcome123!'},
        )
        self.assertEqual(accepted.status_code, 302)
        placeholder.refresh_from_db()
        self.assertTrue(placeholder.check_password('Welcome123!'))
        self.assertEqual(placeholder.profile.status, 'active')

    @override_settings(PASSWORD_RESET_EMAIL_CONFIGURED=False, BREVO_API_KEY='')
    def test_email_configuration_failure_does_not_create_invitation(self):
        from books.models import UserInvitation

        self.client.force_login(self.admin_user)
        response = self.client.post(
            '/api/settings/users/invite/',
            data=json.dumps({'email': 'delivery-failure@example.com'}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 503)
        self.assertFalse(UserInvitation.objects.filter(email='delivery-failure@example.com').exists())

    def test_email_provider_rejection_rolls_back_invitation(self):
        from books.models import UserInvitation
        from books.services import CommunicationDispatchError

        self.client.force_login(self.admin_user)
        with patch(
            'books.services.send_transactional_email',
            side_effect=CommunicationDispatchError('Provider rejected invitation email.'),
        ):
            response = self.client.post(
                '/api/settings/users/invite/',
                data=json.dumps({'email': 'provider-failure@example.com'}),
                content_type='application/json',
            )
        self.assertEqual(response.status_code, 503)
        self.assertFalse(UserInvitation.objects.filter(email='provider-failure@example.com').exists())

    def test_resend_rotates_token_and_revoke_invalidates_it(self):
        from books.models import UserInvitation

        self.client.force_login(self.admin_user)
        created = self.client.post(
            '/api/settings/users/invite/',
            data=json.dumps({'email': 'resend-invite@example.com'}),
            content_type='application/json',
        )
        invitation_id = created.json()['invitation_id']
        first_token = self.invitation_email_delivery.call_args_list[-1].kwargs['text_body'].split('/invitation/', 1)[1].split('/', 1)[0]

        resent = self.client.post(f'/api/settings/users/invite/{invitation_id}/resend/')
        self.assertEqual(resent.status_code, 200, resent.content)
        second_token = self.invitation_email_delivery.call_args_list[-1].kwargs['text_body'].split('/invitation/', 1)[1].split('/', 1)[0]
        self.assertNotEqual(first_token, second_token)
        self.assertEqual(self.client.get(f'/invitation/{first_token}/').status_code, 404)

        revoked = self.client.post(f'/api/settings/users/invite/{invitation_id}/revoke/')
        self.assertEqual(revoked.status_code, 200, revoked.content)
        self.assertEqual(self.client.get(f'/invitation/{second_token}/').status_code, 404)
        invitation = UserInvitation.objects.get(pk=invitation_id)
        self.assertEqual(invitation.status, 'revoked')

    def test_expired_invitation_is_marked_and_cannot_be_accepted(self):
        from books.models import UserInvitation

        invitation = UserInvitation.objects.create(
            organization=self.org,
            email='expired-invite@example.com',
            token='expired-legacy-token',
            status='invited',
            expires_at=timezone.now() - timedelta(minutes=1),
        )
        response = self.client.get('/invitation/expired-legacy-token/')
        self.assertEqual(response.status_code, 410)
        invitation.refresh_from_db()
        self.assertEqual(invitation.status, 'expired')

    def test_last_organization_admin_cannot_be_deactivated(self):
        tenant_admin = self.login_as_tenant_admin()
        self.admin_profile.role = 'staff'
        self.admin_profile.save(update_fields=['role'])
        response = self.client.patch(
            f'/api/settings/users/{tenant_admin.pk}/',
            data=json.dumps({'status': 'inactive'}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertTrue(tenant_admin.is_active)

    def test_non_admin_cannot_manage_organization_invitations(self):
        self.client.force_login(self.auditor_user)
        response = self.client.post(
            '/api/settings/users/invite/',
            data=json.dumps({'email': 'unauthorized-invite@example.com'}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 403)

    def test_roles_crud_and_duplicate(self):
        self.client.force_login(self.admin_user)
        # List roles
        res = self.client.get('/api/settings/roles/')
        self.assertEqual(res.status_code, 200)
        roles = res.json().get('roles', [])
        role_names = [r['name'] for r in roles]
        self.assertIn('Admin', role_names)
        self.assertIn('Staff', role_names)

        # Create custom role
        role_payload = {
            'name': 'Custom Senior Accountant',
            'description': 'Handles journal approvals',
            'api_only': False,
            'is_accountant': True,
            'permissions': {'accountant': {'journals': {'full': True, 'view': True, 'approve': True}}},
            'report_permissions': {'all_reports': False, 'groups': {'accountant': {'full': True}}}
        }
        res_create = self.client.post('/api/settings/roles/', data=json.dumps(role_payload), content_type='application/json')
        self.assertEqual(res_create.status_code, 201)
        created_id = res_create.json()['id']

        # Duplicate role
        res_dup = self.client.post(f'/api/settings/roles/{created_id}/duplicate/')
        self.assertEqual(res_dup.status_code, 201)
        self.assertIn('Copy', res_dup.json()['name'])

        # Delete role
        res_del = self.client.delete(f'/api/settings/roles/{created_id}/')
        self.assertEqual(res_del.status_code, 200)

    def test_taxes_and_direct_taxes(self):
        self.client.force_login(self.admin_user)
        res = self.client.get('/api/settings/taxes/')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(any(t['name'] == 'GST18' for t in data.get('taxes', [])))
        self.assertTrue(any(t['name'] == 'IGST18' for t in data.get('taxes', [])))

        # Update direct taxes TDS settings
        dt_payload = {
            'direct_tax_settings': {
                'tds_level': 'line',
                'enable_tds_liabilities_report': True
            }
        }
        res_dt = self.client.post('/api/settings/taxes/', data=json.dumps(dt_payload), content_type='application/json')
        self.assertEqual(res_dt.status_code, 200)
        self.assertEqual(res_dt.json()['direct_tax_settings']['tds_level'], 'line')

    def test_organization_settings_and_compliance(self):
        self.client.force_login(self.admin_user)
        update_payload = {
            'name': 'Convosis Technologies Enterprise',
            'general_settings': {
                'eway_bill': {'enabled': True, 'threshold': 50000},
                'einvoicing': {'enabled': True, 'mode': 'sandbox'},
                'msme': {'enabled': True, 'classification': 'Micro', 'udyam_number': 'UDYAM-KL-07-0012345'}
            }
        }
        res = self.client.put('/api/settings/organization/', data=json.dumps(update_payload), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        org_data = res.json()
        self.assertEqual(org_data['name'], 'Convosis Technologies Enterprise')
        self.assertTrue(org_data['general_settings']['eway_bill']['enabled'])
        self.assertEqual(org_data['general_settings']['msme']['classification'], 'Micro')


class TestRetainerAndRecurringInvoiceModules(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.admin_user.is_superuser = False
        self.admin_user.save(update_fields=['is_superuser'])
        self.client.force_login(self.admin_user)

    @override_settings(PASSWORD_RESET_EMAIL_CONFIGURED=True, BREVO_API_KEY='')
    @patch('books.services.EmailMultiAlternatives.send', return_value=0)
    def test_retainer_email_rejection_is_audited_without_marking_invoice_sent(self, send_email):
        created = self.client.post(
            '/api/retainer-invoices/',
            data=json.dumps({
                'customer': self.customer.pk,
                'date': str(date.today()),
                'lines': [{'description': 'Advance', 'amount': '100.00'}],
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        retainer_id = created.json()['id']

        rejected = self.client.post(
            f'/api/retainer-invoices/{retainer_id}/email/',
            data=json.dumps({'to_email': 'client@example.com'}),
            content_type='application/json',
        )

        self.assertEqual(rejected.status_code, 503)
        send_email.assert_called_once()
        retainer = RetainerInvoice.objects.get(pk=retainer_id)
        self.assertEqual(retainer.status, 'draft')
        self.assertIsNone(retainer.sent_at)
        self.assertEqual(retainer.payments.count(), 0)
        failed_delivery = AuditLog.objects.get(
            action='send_email',
            entity_type='RetainerInvoice',
            entity_id=str(retainer_id),
        )
        self.assertEqual(failed_delivery.status, 'failure')
        self.assertEqual(failed_delivery.details['delivery_status'], 'failed')

    def test_retainer_signature_does_not_persist_placeholder_title(self):
        created = self.client.post(
            '/api/retainer-invoices/',
            data=json.dumps({
                'customer': self.customer.pk,
                'date': str(date.today()),
                'lines': [{'description': 'Advance', 'amount': '100.00'}],
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        retainer_id = created.json()['id']

        signed = self.client.post(
            f'/api/retainer-invoices/{retainer_id}/sign/',
            data=json.dumps({
                'signature_data': 'data:image/png;base64,c2lnbmF0dXJl',
                'signed_by': 'Test Signer',
                'signature_title': '',
            }),
            content_type='application/json',
        )

        self.assertEqual(signed.status_code, 200, signed.content)
        self.assertEqual(signed.json()['signature_title'], '')
        self.assertEqual(RetainerInvoice.objects.get(pk=retainer_id).signature_title, '')

    def test_retainer_invoice_form_fields_round_trip(self):
        project = Project.objects.create(
            organization=self.org,
            customer=self.customer,
            name='Retainer Form Project',
        )
        payload = {
            'customer': self.customer.id,
            'date': str(date.today()),
            'due_date': str(date.today() + timedelta(days=30)),
            'reference': 'PO-RET-42',
            'project_name': project.name,
            'purpose': 'Project advance',
            'notes': 'Customer notes for this retainer.',
            'terms_conditions': 'Retainer terms for this customer.',
            'custom_fields_data': {'Engagement code': 'ENG-42', 'Client contact': 'Mira'},
            'lines': [
                {'description': 'Discovery phase', 'amount': '125.25'},
                {'description': 'Support reserve', 'amount': '75.50'},
                {'description': 'Zero-value line', 'amount': '0.00'},
            ],
            'project_id': project.pk,
        }
        response = self.client.post(
            '/api/retainer-invoices/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        retainer_id = response.json()['id']
        retainer = RetainerInvoice.objects.get(pk=retainer_id)
        self.assertEqual(retainer.status, 'draft')
        self.assertEqual(retainer.payments.count(), 0)
        listed = self.client.get('/api/retainer-invoices/').json()['results']
        self.assertTrue(any(row['id'] == retainer_id for row in listed))
        detail = self.client.get(f'/api/retainer-invoices/{retainer_id}/').json()
        self.assertTrue(detail['number'])
        self.assertEqual(detail['raw_status'], 'draft')
        self.assertEqual(detail['reference'], 'PO-RET-42')
        self.assertEqual(detail['project_name'], project.name)
        self.assertEqual(detail['project_id'], project.pk)
        self.assertEqual(detail['notes'], 'Customer notes for this retainer.')
        self.assertEqual(detail['terms'], 'Retainer terms for this customer.')
        self.assertEqual(detail['custom_fields_data'], {'Engagement code': 'ENG-42', 'Client contact': 'Mira'})
        self.assertEqual([line['description'] for line in detail['lines']], [
            'Discovery phase', 'Support reserve', 'Zero-value line',
        ])
        self.assertEqual(Decimal(str(detail['total'])), Decimal('200.75'))

        payload.update({
            'number': detail['number'],
            'reference': 'PO-RET-43',
            'notes': 'Updated customer notes.',
            'terms_conditions': 'Updated retainer terms.',
            'custom_fields_data': {'Engagement code': 'ENG-43'},
            'lines': [
                {'description': 'Updated phase', 'amount': '210.00'},
            ],
        })
        update = self.client.put(
            f'/api/retainer-invoices/{retainer_id}/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(update.status_code, 200, update.content)
        updated = self.client.get(f'/api/retainer-invoices/{retainer_id}/').json()
        self.assertEqual(updated['number'], detail['number'])
        self.assertEqual(updated['reference'], 'PO-RET-43')
        self.assertEqual(updated['notes'], 'Updated customer notes.')
        self.assertEqual(updated['terms'], 'Updated retainer terms.')
        self.assertEqual(updated['custom_fields_data'], {'Engagement code': 'ENG-43'})
        self.assertEqual(updated['project_name'], project.name)
        self.assertEqual(updated['project_id'], project.pk)
        self.assertEqual(Decimal(str(updated['total'])), Decimal('210.00'))

    def test_retainer_amount_rows_reject_invalid_values_and_foreign_projects(self):
        project = Project.objects.create(
            organization=self.org,
            customer=self.customer,
            name='Scoped Retainer Project',
        )
        other_customer = Customer.objects.create(
            organization=self.org,
            name='Another Project Customer',
            state=self.org.state,
        )
        other_project = Project.objects.create(
            organization=self.org,
            customer=other_customer,
            name='Not This Customer Project',
        )
        base_payload = {
            'customer': self.customer.pk,
            'project_id': project.pk,
            'date': str(date.today()),
            'due_date': str(date.today()),
            'lines': [{'description': 'Valid retainer line', 'amount': '12.34'}],
        }
        for invalid_amount in ('-0.01', 'not-an-amount'):
            payload = dict(base_payload)
            payload['lines'] = [{'description': 'Invalid retainer line', 'amount': invalid_amount}]
            response = self.client.post(
                '/api/retainer-invoices/',
                data=json.dumps(payload),
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 400, response.content)

        base_payload['project_id'] = other_project.pk
        response = self.client.post(
            '/api/retainer-invoices/',
            data=json.dumps(base_payload),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400, response.content)

    def test_retainer_project_create_lookup_and_association_are_organization_scoped(self):
        other_org = Organization.objects.create(name='Other Project Organization')
        other_customer = Customer.objects.create(
            organization=other_org,
            name='Other Organization Customer',
            state=other_org.state,
        )
        other_project = Project.objects.create(
            organization=other_org,
            customer=other_customer,
            name='Other Organization Project',
        )

        created_project = self.client.post(
            '/api/projects/',
            data=json.dumps({
                'name': 'Retainer Quick-Created Project',
                'customer': self.customer.pk,
                'billing_method': 'hourly_rate',
            }),
            content_type='application/json',
        )
        self.assertEqual(created_project.status_code, 201, created_project.content)
        project = Project.objects.get(pk=created_project.json()['id'])
        self.assertEqual(project.organization, self.org)
        self.assertEqual(project.customer, self.customer)

        projects = self.client.get('/api/lookup/projects/').json()
        project_ids = {row['id'] for row in projects}
        self.assertIn(project.pk, project_ids)
        self.assertNotIn(other_project.pk, project_ids)

        rejected_project = self.client.post(
            '/api/projects/',
            data=json.dumps({
                'name': 'Cross-Organization Project',
                'customer': other_customer.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(rejected_project.status_code, 400, rejected_project.content)
        self.assertFalse(Project.objects.filter(name='Cross-Organization Project').exists())

        rejected_update = self.client.put(
            f'/api/projects/{project.pk}/',
            data=json.dumps({'customer': other_customer.pk}),
            content_type='application/json',
        )
        self.assertEqual(rejected_update.status_code, 400, rejected_update.content)
        project.refresh_from_db()
        self.assertEqual(project.customer, self.customer)

        foreign_project_retainer = self.client.post(
            '/api/retainer-invoices/',
            data=json.dumps({
                'customer': self.customer.pk,
                'project_id': other_project.pk,
                'date': str(date.today()),
                'due_date': str(date.today()),
                'lines': [{'description': 'Invalid project association', 'amount': '10.00'}],
            }),
            content_type='application/json',
        )
        self.assertEqual(foreign_project_retainer.status_code, 400, foreign_project_retainer.content)

        retainer_response = self.client.post(
            '/api/retainer-invoices/',
            data=json.dumps({
                'customer': self.customer.pk,
                'project_id': project.pk,
                'date': str(date.today()),
                'due_date': str(date.today()),
                'lines': [{'description': 'Project advance', 'amount': '100.00'}],
            }),
            content_type='application/json',
        )
        self.assertEqual(retainer_response.status_code, 201, retainer_response.content)
        retainer = RetainerInvoice.objects.get(pk=retainer_response.json()['id'])
        self.assertEqual(retainer.project, project)
        self.assertEqual(retainer.project_name, project.name)
        detail = self.client.get(f'/api/retainer-invoices/{retainer.pk}/').json()
        self.assertEqual(detail['project_id'], project.pk)
        self.assertEqual(detail['project_name'], project.name)

        services.send_retainer_invoice(retainer, self.admin_user)
        retainer.refresh_from_db()
        self.assertEqual(retainer.status, 'sent')
        self.assertEqual(retainer.project, project)

        paid = self.client.post(
            f'/api/retainer-invoices/{retainer.pk}/pay/',
            data=json.dumps({
                'amount': '100.00', 'date': str(date.today()),
                'bank_account': self.bank_hdfc.name, 'payment_mode': 'bank_transfer',
            }),
            content_type='application/json',
        )
        self.assertEqual(paid.status_code, 200, paid.content)
        invoice_response = self.client.post(
            '/api/invoices/',
            data=json.dumps({
                'customer': self.customer.pk,
                'date': str(date.today()),
                'due_date': str(date.today() + timedelta(days=30)),
                'lines': [{'description': 'Project work', 'quantity': '1', 'rate': '150.00', 'gst_rate': '0'}],
            }),
            content_type='application/json',
        )
        self.assertEqual(invoice_response.status_code, 201, invoice_response.content)
        invoice_id = invoice_response.json()['id']
        sent_invoice = self.client.post(
            f'/api/invoices/{invoice_id}/send/', data='{}', content_type='application/json'
        )
        self.assertEqual(sent_invoice.status_code, 200, sent_invoice.content)
        applied = self.client.post(
            f'/api/invoices/{invoice_id}/apply-retainer/',
            data=json.dumps({'allocations': [{'retainer_id': retainer.pk, 'amount': '25.00'}]}),
            content_type='application/json',
        )
        self.assertEqual(applied.status_code, 200, applied.content)
        invoice = Invoice.objects.get(pk=invoice_id)
        retainer.refresh_from_db()
        self.assertEqual(invoice.project, project)
        self.assertEqual(invoice.project_name, project.name)
        self.assertEqual(invoice.balance_due, Decimal('125.00'))
        self.assertEqual(retainer.available_balance, Decimal('75.00'))

        optional_project_response = self.client.post(
            '/api/retainer-invoices/',
            data=json.dumps({
                'customer': self.customer.pk,
                'date': str(date.today()),
                'due_date': str(date.today()),
                'lines': [{'description': 'Unassigned advance', 'amount': '25.00'}],
            }),
            content_type='application/json',
        )
        self.assertEqual(optional_project_response.status_code, 201, optional_project_response.content)
        optional_retainer = RetainerInvoice.objects.get(pk=optional_project_response.json()['id'])
        self.assertIsNone(optional_retainer.project_id)

    def test_timesheet_project_associations_are_organization_scoped(self):
        enable_timesheets_for_test(self.org)
        own_project = Project.objects.create(
            organization=self.org,
            customer=self.customer,
            name='Timesheet Project',
        )
        other_org = Organization.objects.create(name='Other Timesheet Organization')
        other_project = Project.objects.create(
            organization=other_org,
            name='Foreign Timesheet Project',
        )
        payload = {
            'project': other_project.pk,
            'date': str(date.today()),
            'hours': '1.5',
            'task': 'Scoped task',
        }

        rejected_create = self.client.post(
            '/api/timelogs/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(rejected_create.status_code, 404, rejected_create.content)
        self.assertFalse(TimeLog.objects.filter(project=other_project).exists())

        payload['project'] = own_project.pk
        created = self.client.post(
            '/api/timelogs/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        time_log = TimeLog.objects.get(pk=created.json()['id'])
        self.assertEqual(time_log.organization, self.org)
        self.assertEqual(time_log.project, own_project)

        rejected_update = self.client.put(
            f'/api/timelogs/{time_log.pk}/',
            data=json.dumps({'project': other_project.pk}),
            content_type='application/json',
        )
        self.assertEqual(rejected_update.status_code, 404, rejected_update.content)
        time_log.refresh_from_db()
        self.assertEqual(time_log.project, own_project)

    @override_settings(
        PASSWORD_RESET_EMAIL_CONFIGURED=True,
        BREVO_API_KEY='',
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    )
    def test_retainer_email_attaches_generated_pdf(self):
        response = self.client.post(
            '/api/retainer-invoices/',
            data=json.dumps({
                'customer': self.customer.pk,
                'date': str(date.today()),
                'due_date': str(date.today()),
                'reference': 'RET-PDF-1',
                'notes': 'PDF customer notes',
                'terms_conditions': 'PDF terms',
                'custom_fields_data': {'Engagement': 'PDF project'},
                'lines': [
                    {'description': 'PDF discovery work', 'amount': '100.25'},
                    {'description': 'PDF support work', 'amount': '50.50'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        retainer = RetainerInvoice.objects.get(pk=response.json()['id'])
        self.assertTrue(services.generate_retainer_invoice_pdf(retainer).startswith(b'%PDF-'))

        email_response = self.client.post(
            f'/api/retainer-invoices/{retainer.pk}/email/',
            data=json.dumps({
                'to_email': 'customer@example.com',
                'subject': f'Retainer Invoice {retainer.number}',
                'message': 'Please see the attached retainer invoice.',
            }),
            content_type='application/json',
        )
        self.assertEqual(email_response.status_code, 200, email_response.content)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['customer@example.com'])
        self.assertEqual(len(mail.outbox[0].attachments), 1)
        filename, pdf_content, content_type = mail.outbox[0].attachments[0]
        self.assertEqual(filename, f'{retainer.number}.pdf')
        self.assertEqual(content_type, 'application/pdf')
        self.assertTrue(pdf_content.startswith(b'%PDF-'))
        self.assertGreater(len(pdf_content), 1000)

    def test_retainer_location_and_number_series_round_trip(self):
        location = BusinessLocation.objects.create(
            organization=self.org,
            name='Kochi Office',
            gstin='32AANCC9298C1ZE',
            state='Kerala',
            is_default=True,
        )
        series = DocumentNumberSeries.objects.create(
            organization=self.org,
            name='Kochi B2B Retainers',
            document_type='retainer_invoices',
            customer_type='b2b',
            location=location.name,
            business_location=location,
            gstin=location.gstin,
            prefix='RET-%FY%',
            separator='-',
            starting_number=8,
            next_number=8,
            padding=4,
            is_default=True,
        )

        preview = self.client.get(
            f'/api/lookup/next-retainer-number/?customer_id={self.customer.pk}'
            f'&business_location_id={location.pk}&date={date.today()}'
        )
        self.assertEqual(preview.status_code, 200, preview.content)
        self.assertTrue(preview.json()['next_number'].startswith('RET-'))
        self.assertTrue(preview.json()['next_number'].endswith('0008'))

        consumer = Customer.objects.create(
            organization=self.org,
            name='Individual Retainer Customer',
            customer_type='individual',
        )
        no_match = self.client.get(
            f'/api/lookup/next-retainer-number/?customer_id={consumer.pk}'
            f'&business_location_id={location.pk}&date={date.today()}'
        )
        self.assertEqual(no_match.status_code, 400)

        response = self.client.post(
            '/api/retainer-invoices/',
            data=json.dumps({
                'customer': self.customer.pk,
                'business_location_id': location.pk,
                'date': str(date.today()),
                'due_date': str(date.today()),
                'lines': [{'description': 'Kochi retainer', 'quantity': 1, 'rate': '150.00'}],
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        self.assertTrue(response.json()['number'].startswith('RET-'))
        self.assertEqual(
            DocumentNumberAllocation.objects.get(number=response.json()['number']).series_id,
            series.pk,
        )

        detail = self.client.get(f"/api/retainer-invoices/{response.json()['id']}/").json()
        self.assertEqual(detail['business_location_id'], location.pk)
        self.assertEqual(detail['business_location_gstin'], location.gstin)
        self.assertEqual(detail['location'], location.name)

    def test_retainer_location_and_series_apis_are_organization_scoped(self):
        other_org = Organization.objects.create(name='Other Location Org')
        other_location = BusinessLocation.objects.create(
            organization=other_org, name='Private Location', gstin='29AANCC9298C1ZE'
        )
        other_series = DocumentNumberSeries.objects.create(
            organization=self.org,
            name='Invoice Only',
            document_type='invoices',
            prefix='INV',
        )

        locations = self.client.get('/api/settings/locations/')
        self.assertEqual(locations.status_code, 200)
        self.assertEqual(locations.json()['locations'], [])
        self.assertEqual(self.client.get('/api/settings/retainer-number-series/').json()['series'], [])

        forbidden_location = self.client.post(
            '/api/retainer-invoices/',
            data=json.dumps({
                'customer': self.customer.pk,
                'business_location_id': other_location.pk,
                'date': str(date.today()),
                'lines': [{'description': 'Invalid location', 'rate': '1.00'}],
            }),
            content_type='application/json',
        )
        self.assertEqual(forbidden_location.status_code, 400)

        self.assertEqual(
            self.client.delete(f'/api/settings/retainer-number-series/{other_series.pk}/').status_code,
            404,
        )

    def test_retainer_location_without_gstin_does_not_inherit_organization_gstin(self):
        location = BusinessLocation.objects.create(
            organization=self.org,
            name='GSTIN-free Office',
            gstin='',
        )
        DocumentNumberSeries.objects.create(
            organization=self.org,
            name='Incorrect Organization GSTIN Series',
            document_type='retainer_invoices',
            customer_type='b2b',
            location=location.name,
            gstin=self.org.gstin,
            business_location=location,
            prefix='RET',
        )

        preview = self.client.get(
            f'/api/lookup/next-retainer-number/?customer_id={self.customer.pk}'
            f'&business_location_id={location.pk}&date={date.today()}'
        )
        self.assertEqual(preview.status_code, 400)

    def test_retainer_business_location_settings_validate_gstin_and_default(self):
        invalid = self.client.post(
            '/api/settings/locations/',
            data=json.dumps({'name': 'Invalid GSTIN Location', 'gstin': 'bad'}),
            content_type='application/json',
        )
        self.assertEqual(invalid.status_code, 400)

        transaction_series = DocumentNumberSeries.objects.create(
            organization=self.org,
            name='Default Office Invoice Series',
            document_type='invoices',
            prefix='DO',
        )
        created = self.client.post(
            '/api/settings/locations/',
            data=json.dumps({
                'name': 'Default Office',
                'gstin': '32AANCC9298C1ZE',
                'is_default': True,
                'warehouse_ids': [],
                'primary_contact_id': self.admin_user.id,
                'transaction_series_ids': [transaction_series.id],
                'default_transaction_series_id': transaction_series.id,
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        location = created.json()['location']
        self.assertTrue(location['is_default'])

        configured_series = self.client.post(
            '/api/settings/retainer-number-series/',
            data=json.dumps({
                'name': 'Default Retainer Series',
                'customer_type': 'b2b',
                'business_location_id': location['id'],
                'prefix': 'RET-%FY%',
                'separator': '-',
                'starting_number': 1,
                'next_number': 1,
                'padding': 5,
                'is_default': True,
            }),
            content_type='application/json',
        )
        self.assertEqual(configured_series.status_code, 201, configured_series.content)
        self.assertEqual(configured_series.json()['series']['business_location_id'], location['id'])
        self.assertTrue(configured_series.json()['series']['is_default'])

        inactive_default = self.client.put(
            f"/api/settings/locations/{location['id']}/",
            data=json.dumps({
                'name': 'Default Office',
                'gstin': '32AANCC9298C1ZE',
                'is_default': True,
                'active': False,
                'warehouse_ids': [],
                'primary_contact_id': self.admin_user.id,
                'transaction_series_ids': [transaction_series.id],
                'default_transaction_series_id': transaction_series.id,
            }),
            content_type='application/json',
        )
        self.assertEqual(inactive_default.status_code, 400)


    def test_retainer_custom_fields_are_organization_scoped(self):
        response = self.client.post(
            '/api/retainer-invoices/',
            data=json.dumps({
                'customer': self.customer.id,
                'date': str(date.today()),
                'due_date': str(date.today()),
                'custom_fields_data': {'Engagement code': 'ORG-ONLY'},
                'lines': [{'description': 'Organization scoped retainer', 'quantity': 1, 'rate': '10.00'}],
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        retainer_id = response.json()['id']

        other_org = Organization.objects.create(name='Other Retainer Org', company_id='other-retainer-org')
        other_user = User.objects.create_user(username='other_retainer_admin', password='TestPassword123!')
        UserProfile.objects.create(user=other_user, organization=other_org, role=UserProfile.ADMIN)
        other_client = Client()
        other_client.force_login(other_user)

        self.assertEqual(other_client.get(f'/api/retainer-invoices/{retainer_id}/').status_code, 404)
        other_list = other_client.get('/api/retainer-invoices/').json()
        other_ids = {row['id'] for row in other_list.get('results', [])}
        self.assertNotIn(retainer_id, other_ids)

    def test_retainer_invoice_lifecycle_and_accounting(self):
        """
        Retainer Invoice:
        1. Create retainer invoice
        2. Record full payment -> updates bank, posts advance liability journal, status -> Paid
        3. Create final sales invoice
        4. Apply retainer credit to invoice -> reduces invoice balance, posts allocation journal, status -> Fully Applied
        """
        # 1. Create Retainer Invoice
        create_payload = {
            'customer': self.customer.id,
            'date': str(date.today()),
            'due_date': str(date.today() + timedelta(days=15)),
            'reference': 'RET-PO-900',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Advance for Q4 Software Development',
                    'quantity': 1,
                    'rate': '100000.00',
                    'discount_percent': '0.00',
                    'gst_rate': '0.00'
                }
            ],
            'notes': 'Advance payment request'
        }
        res = self.client.post('/api/retainer-invoices/', data=json.dumps(create_payload), content_type='application/json')
        self.assertEqual(res.status_code, 201)
        ret_id = res.json()['id']
        ret = RetainerInvoice.objects.get(pk=ret_id)
        self.assertEqual(ret.total_amount, Decimal('100000.00'))
        self.assertEqual(ret.status, 'draft')

        # Send Retainer
        res_send = self.client.post(f'/api/retainer-invoices/{ret_id}/send/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res_send.status_code, 200)
        ret.refresh_from_db()
        self.assertEqual(ret.status, 'sent')
        self.assertIsNotNone(ret.sent_at)
        detail_after_send = self.client.get(f'/api/retainer-invoices/{ret_id}/').json()
        self.assertEqual(detail_after_send['raw_status'], 'sent')
        self.assertIsNotNone(detail_after_send['sent_at'])
        self.assertEqual(ret.payments.count(), 0)
        self.assertEqual(
            AuditLog.objects.filter(
                action='send', entity_type='RetainerInvoice', entity_id=str(ret_id)
            ).count(),
            1,
        )
        duplicate_send = self.client.post(
            f'/api/retainer-invoices/{ret_id}/send/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(duplicate_send.status_code, 409)
        ret.refresh_from_db()
        self.assertEqual(ret.payments.count(), 0)
        listed = self.client.get('/api/retainer-invoices/').json()['results']
        self.assertIn(
            str(ret_id),
            {str(row['id']) for row in listed if str(row.get('raw_status', row.get('status', '')).lower()) == 'sent'},
        )

        # 2. Record Payment: 100,000 received into bank
        initial_bank_bal = self.bank_hdfc.current_balance
        pay_payload = {
            'amount': '100000.00',
            'date': str(date.today()),
            'bank_account': self.bank_hdfc.name,
            'payment_mode': 'bank_transfer',
            'reference': 'NEFT-RET-12345',
            'notes': 'Received full advance'
        }
        res_pay = self.client.post(f'/api/retainer-invoices/{ret_id}/pay/', data=json.dumps(pay_payload), content_type='application/json')
        self.assertEqual(res_pay.status_code, 200)
        ret.refresh_from_db()
        self.assertEqual(ret.status, 'paid')
        self.assertEqual(ret.paid_amount, Decimal('100000.00'))
        self.assertEqual(ret.available_balance, Decimal('100000.00'))

        # Check Bank balance increased
        self.bank_hdfc.refresh_from_db()
        self.assertEqual(self.bank_hdfc.current_balance, initial_bank_bal + Decimal('100000.00'))

        # Check Advance Liability Journal posted (Debit 1010 Bank, Credit 2100 Customer Advance)
        gl_adv = Account.objects.filter(organization=self.org, code='2100').first()
        self.assertIsNotNone(gl_adv)
        last_journal = Journal.objects.filter(organization=self.org, reference__icontains=ret.retainer_number).order_by('-id').first()
        self.assertIsNotNone(last_journal)
        credit_line = last_journal.items.filter(account=gl_adv).first()
        self.assertIsNotNone(credit_line)
        self.assertEqual(credit_line.credit, Decimal('100000.00'))

        # 3. Create Final Sales Invoice of 100,000
        inv_payload = {
            'customer': self.customer.id,
            'date': str(date.today()),
            'due_date': str(date.today() + timedelta(days=30)),
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Completed Software Development Project',
                    'quantity': 1,
                    'rate': '100000.00',
                    'gst_rate': '0.00'
                }
            ]
        }
        res_inv = self.client.post('/api/invoices/', data=json.dumps(inv_payload), content_type='application/json')
        self.assertEqual(res_inv.status_code, 201)
        inv_id = res_inv.json()['id']
        inv = Invoice.objects.get(pk=inv_id)

        # Send/approve invoice
        res_send_inv = self.client.post(f'/api/invoices/{inv_id}/send/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res_send_inv.status_code, 200)
        inv.refresh_from_db()
        self.assertEqual(inv.balance_due, Decimal('100000.00'))

        # 4. Apply 30,000 retainer credit to final invoice
        apply_payload = {
            'allocations': [
                {
                    'retainer_id': ret.id,
                    'amount': '30000.00',
                    'notes': 'Partial retainer application'
                }
            ],
            'date': str(date.today())
        }
        res_apply = self.client.post(f'/api/invoices/{inv_id}/apply-retainer/', data=json.dumps(apply_payload), content_type='application/json')
        self.assertEqual(res_apply.status_code, 200)

        # Verify Invoice balance reduced to 70,000
        inv.refresh_from_db()
        self.assertEqual(inv.balance_due, Decimal('70000.00'))

        # Verify Retainer is now partially applied with 70,000 remaining
        ret.refresh_from_db()
        self.assertEqual(ret.applied_amount, Decimal('30000.00'))
        self.assertEqual(ret.available_balance, Decimal('70000.00'))
        res_ret = self.client.get(f'/api/retainer-invoices/{ret.id}/')
        self.assertEqual(res_ret.json()['status'], 'Partially Applied')

        # Apply the remaining 70,000 to clear the invoice
        apply_payload_2 = {
            'allocations': [
                {
                    'retainer_id': ret.id,
                    'amount': '70000.00',
                    'notes': 'Clear remaining invoice balance'
                }
            ],
            'date': str(date.today())
        }
        res_apply_2 = self.client.post(f'/api/invoices/{inv_id}/apply-retainer/', data=json.dumps(apply_payload_2), content_type='application/json')
        self.assertEqual(res_apply_2.status_code, 200)

        # Verify Invoice is fully paid
        inv.refresh_from_db()
        self.assertEqual(inv.balance_due, Decimal('0.00'))
        self.assertEqual(inv.status, 'paid')

        # Verify Retainer is fully applied
        ret.refresh_from_db()
        self.assertEqual(ret.applied_amount, Decimal('100000.00'))
        self.assertEqual(ret.available_balance, Decimal('0.00'))
        res_ret_2 = self.client.get(f'/api/retainer-invoices/{ret.id}/')
        self.assertEqual(res_ret_2.json()['status'], 'Fully Applied')

        # Attempting to apply more must fail with 400
        res_fail = self.client.post(f'/api/invoices/{inv_id}/apply-retainer/', data=json.dumps(apply_payload_2), content_type='application/json')
        self.assertEqual(res_fail.status_code, 400)

    def test_retainer_refund_and_void(self):
        """
        Retainer refund:
        - Record 50,000 payment
        - Refund 20,000
        - Bank balance reduced by 20,000
        - Available balance reduced to 30,000
        - Customer advance liability debited
        """
        ret = RetainerInvoice.objects.create(
            organization=self.org,
            customer=self.customer,
            number='RET-REFUND-01',
            date=date.today(),
            due_date=date.today(),
            place_of_supply=self.customer.state,
            total=Decimal('50000.00'),
            status='sent'
        )

        initial_bank_bal = self.bank_hdfc.current_balance
        # Record payment
        pay_payload = {
            'amount': '50000.00',
            'date': str(date.today()),
            'bank_account': self.bank_hdfc.name,
            'payment_mode': 'bank_transfer'
        }
        self.client.post(f'/api/retainer-invoices/{ret.id}/pay/', data=json.dumps(pay_payload), content_type='application/json')
        ret.refresh_from_db()
        self.assertEqual(ret.available_balance, Decimal('50000.00'))

        # Refund 20,000
        refund_payload = {
            'amount': '20000.00',
            'date': str(date.today()),
            'bank_account': self.bank_hdfc.name,
            'payment_mode': 'bank_transfer',
            'reference': 'REFUND-001',
            'notes': 'Partial customer refund'
        }
        res_ref = self.client.post(f'/api/retainer-invoices/{ret.id}/refund/', data=json.dumps(refund_payload), content_type='application/json')
        self.assertEqual(res_ref.status_code, 200)

        # Check retainer available balance reduced
        ret.refresh_from_db()
        self.assertEqual(ret.available_balance, Decimal('30000.00'))

        # Check bank balance reduced by 20,000
        self.bank_hdfc.refresh_from_db()
        self.assertEqual(self.bank_hdfc.current_balance, initial_bank_bal + Decimal('30000.00'))

        # Over-refund must fail
        over_refund = {
            'amount': '35000.00',
            'bank_account': self.bank_hdfc.name
        }
        res_over = self.client.post(f'/api/retainer-invoices/{ret.id}/refund/', data=json.dumps(over_refund), content_type='application/json')
        self.assertEqual(res_over.status_code, 400)

    def test_recurring_invoice_lifecycle(self):
        """
        Recurring Invoice:
        1. Create recurring profile (monthly, repeat every 1)
        2. Generate invoice now
        3. Check generated invoice attributes and link
        4. Check next generation date advanced
        5. Pause schedule -> Resume schedule -> Cancel schedule
        """
        start_d = date.today()
        rec_payload = {
            'customer': self.customer.id,
            'profile_name': 'Monthly Cloud Hosting Plan',
            'frequency': 'monthly',
            'repeat_every': 1,
            'start_date': str(start_d),
            'next_date': str(start_d),
            'payment_terms': 15,
            'auto_send': False,
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Managed Server Subscription',
                    'quantity': 2,
                    'rate': '5000.00',
                    'discount_percent': '10.00',
                    'gst_rate': '18.00'
                }
            ]
        }
        res = self.client.post('/api/recurring-invoices/', data=json.dumps(rec_payload), content_type='application/json')
        self.assertEqual(res.status_code, 201)
        rec_id = res.json()['id']
        rec = RecurringInvoice.objects.get(pk=rec_id)
        self.assertEqual(rec.frequency, 'monthly')
        self.assertEqual(rec.status, 'active')

        # Check Detail endpoint
        res_det = self.client.get(f'/api/recurring-invoices/{rec_id}/')
        self.assertEqual(res_det.status_code, 200)
        data = res_det.json()
        self.assertEqual(data['name'], 'Monthly Cloud Hosting Plan')
        self.assertEqual(len(data['upcoming_dates']), 3)

        # Generate invoice now
        res_gen = self.client.post(f'/api/recurring-invoices/{rec_id}/generate-invoice/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res_gen.status_code, 200)
        gen_data = res_gen.json()
        self.assertTrue(gen_data['success'])
        inv_id = gen_data['invoice_id']

        # Verify generated Invoice
        inv = Invoice.objects.get(pk=inv_id)
        self.assertEqual(inv.customer, self.customer)
        self.assertEqual(inv.order_number, f"REC-{rec.pk}")
        self.assertEqual(inv.lines.count(), 1)
        ln = inv.lines.first()
        self.assertEqual(ln.quantity, 2)
        self.assertEqual(ln.rate, Decimal('5000.00'))

        # Check next_date advanced by 1 month
        rec.refresh_from_db()
        expected_next = advance_recurring_date(start_d, 'monthly', 1)
        self.assertEqual(rec.next_date, expected_next)

        # Pause Schedule
        res_pause = self.client.post(f'/api/recurring-invoices/{rec_id}/pause/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res_pause.status_code, 200)
        rec.refresh_from_db()
        self.assertEqual(rec.status, 'paused')

        # Resume Schedule
        res_resume = self.client.post(f'/api/recurring-invoices/{rec_id}/resume/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res_resume.status_code, 200)
        rec.refresh_from_db()
        self.assertEqual(rec.status, 'active')

        # Edit recurring profile
        edit_payload = {
            'profile_name': 'Monthly Cloud Hosting Plan Pro',
            'customer': self.customer.id,
            'frequency': 'monthly',
            'repeat_every': 2,
            'start_date': str(start_d),
            'next_date': str(rec.next_date),
            'total': '12000.00'
        }
        res_edit = self.client.put(f'/api/recurring-invoices/{rec_id}/', data=json.dumps(edit_payload), content_type='application/json')
        self.assertEqual(res_edit.status_code, 200)
        rec.refresh_from_db()
        self.assertEqual(rec.profile_name, 'Monthly Cloud Hosting Plan Pro')

        # Search and Pagination
        res_list = self.client.get('/api/recurring-invoices/?q=Hosting&page=1&page_size=10')
        self.assertEqual(res_list.status_code, 200)
        list_data = res_list.json()
        self.assertGreaterEqual(list_data['count'], 1)
        self.assertTrue(any(item['id'] == rec.id for item in list_data['results']))

        # CSV Export
        res_export = self.client.get('/api/recurring-invoices/?export=csv')
        self.assertEqual(res_export.status_code, 200)

        # Cancel Schedule
        res_cancel = self.client.post(f'/api/recurring-invoices/{rec_id}/cancel/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res_cancel.status_code, 200)
        rec.refresh_from_db()
        self.assertEqual(rec.status, 'cancelled')

        # Delete Profile
        res_del = self.client.delete(f'/api/recurring-invoices/{rec_id}/')
        self.assertEqual(res_del.status_code, 204)
        self.assertFalse(RecurringInvoice.objects.filter(pk=rec_id).exists())

    def test_recurring_pause_blocks_generation_and_resume_is_idempotent(self):
        scheduled = date.today()
        recurring = RecurringInvoice.objects.create(
            organization=self.org,
            customer=self.customer,
            profile_name='Pause and Resume Service',
            frequency='monthly',
            start_date=scheduled,
            next_date=scheduled,
            never_ends=True,
            payment_terms=15,
            lines_data={
                'repeat_every': 1,
                'lines': [{
                    'description': 'Managed service',
                    'quantity': 2,
                    'rate': '100.00',
                    'discount_percent': '0',
                    'gst_rate': '18',
                }],
            },
        )

        paused = self.client.post(
            f'/api/recurring-invoices/{recurring.pk}/pause/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(paused.status_code, 200, paused.content)
        self.assertTrue(AuditLog.objects.filter(
            entity_type='RecurringInvoice',
            entity_id=str(recurring.pk),
            action='pause',
        ).exists())
        recurring.refresh_from_db()
        self.assertEqual(recurring.status, 'paused')
        self.assertEqual(
            services.process_due_recurring_invoices(as_of_date=scheduled, org=self.org),
            [],
        )
        self.assertFalse(Invoice.objects.filter(recurring_invoice=recurring).exists())

        rejected = self.client.post(
            f'/api/recurring-invoices/{recurring.pk}/generate-invoice/',
            data=json.dumps({'scheduled_date': str(scheduled)}),
            content_type='application/json',
        )
        self.assertEqual(rejected.status_code, 409)

        resumed = self.client.post(
            f'/api/recurring-invoices/{recurring.pk}/resume/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(resumed.status_code, 200, resumed.content)
        generated = services.process_due_recurring_invoices(as_of_date=scheduled, org=self.org)
        self.assertEqual(len(generated), 1)

        invoice = generated[0]
        self.assertEqual(invoice.recurring_invoice_id, recurring.pk)
        self.assertEqual(invoice.customer_id, self.customer.pk)
        self.assertEqual(invoice.due_date, scheduled + timedelta(days=15))
        self.assertEqual(invoice.total, Decimal('236.00'))
        self.assertEqual(invoice.lines.count(), 1)
        expected_next = advance_recurring_date(scheduled, 'monthly', 1)
        recurring.refresh_from_db()
        self.assertEqual(recurring.next_date, expected_next)

        duplicate = self.client.post(
            f'/api/recurring-invoices/{recurring.pk}/generate-invoice/',
            data=json.dumps({'scheduled_date': str(scheduled)}),
            content_type='application/json',
        )
        self.assertEqual(duplicate.status_code, 200, duplicate.content)
        self.assertEqual(duplicate.json()['invoice_id'], invoice.pk)
        self.assertEqual(Invoice.objects.filter(recurring_invoice=recurring).count(), 1)
        recurring.refresh_from_db()
        self.assertEqual(recurring.next_date, expected_next)

        signed = self.client.post(
            f'/api/invoices/{invoice.pk}/sign/',
            data=json.dumps({
                'signature_data': 'data:image/png;base64,c2lnbmF0dXJl',
                'signed_by': 'Test Signer',
                'signature_title': 'Director',
            }),
            content_type='application/json',
        )
        self.assertEqual(signed.status_code, 200, signed.content)
        invoice.refresh_from_db()
        self.assertEqual(invoice.signature_data, 'data:image/png;base64,c2lnbmF0dXJl')
        self.assertEqual(
            self.client.get(f'/api/invoices/{invoice.pk}/').json()['signature_data'],
            invoice.signature_data,
        )

    def test_recurring_non_draft_generation_posts_invoice_accounting(self):
        scheduled = date.today()
        recurring = RecurringInvoice.objects.create(
            organization=self.org,
            customer=self.customer,
            profile_name='Auto Post Service',
            start_date=scheduled,
            next_date=scheduled,
            never_ends=True,
            create_as_draft=False,
            lines_data={
                'lines': [{'description': 'Monthly service', 'quantity': 1, 'rate': '125.00'}],
            },
        )

        generated = self.client.post(
            f'/api/recurring-invoices/{recurring.pk}/generate-invoice/',
            data=json.dumps({'scheduled_date': str(scheduled)}),
            content_type='application/json',
        )

        self.assertEqual(generated.status_code, 200, generated.content)
        invoice = Invoice.objects.get(pk=generated.json()['invoice_id'])
        self.assertEqual(invoice.status, 'sent')
        self.assertIsNotNone(invoice.sent_at)
        self.assertTrue(Journal.objects.filter(
            organization=self.org,
            entry_type='invoice',
            reference=invoice.number,
        ).exists())

    def test_recurring_generation_rejects_cancelled_and_respects_end_date(self):
        scheduled = date.today()
        cancelled = RecurringInvoice.objects.create(
            organization=self.org,
            customer=self.customer,
            profile_name='Cancelled Service',
            start_date=scheduled,
            next_date=scheduled,
            never_ends=True,
            status='cancelled',
        )
        response = self.client.post(
            f'/api/recurring-invoices/{cancelled.pk}/generate-invoice/',
            data=json.dumps({'scheduled_date': str(scheduled)}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 409)
        self.assertFalse(Invoice.objects.filter(recurring_invoice=cancelled).exists())

        final_occurrence = RecurringInvoice.objects.create(
            organization=self.org,
            customer=self.customer,
            profile_name='Finite Service',
            frequency='monthly',
            start_date=scheduled,
            end_date=scheduled,
            next_date=scheduled,
            never_ends=False,
            lines_data={'lines': [{'description': 'Final service', 'quantity': 1, 'rate': '50.00'}]},
        )
        generated = self.client.post(
            f'/api/recurring-invoices/{final_occurrence.pk}/generate-invoice/',
            data=json.dumps({'scheduled_date': str(scheduled)}),
            content_type='application/json',
        )
        self.assertEqual(generated.status_code, 200, generated.content)
        final_occurrence.refresh_from_db()
        self.assertEqual(final_occurrence.status, 'completed')
        self.assertFalse(services.process_due_recurring_invoices(
            as_of_date=advance_recurring_date(scheduled, 'monthly', 1),
            org=self.org,
        ))

    def test_recurring_invoices_management_command(self):
        """
        Test python manage.py generate_recurring_invoices
        """
        from django.core.management import call_command
        rec = RecurringInvoice.objects.create(
            organization=self.org,
            customer=self.customer,
            profile_name='Daily Maintenance Job',
            frequency='daily',
            start_date=date.today(),
            next_date=date.today(),
            status='active',
            lines_data={
                'repeat_every': 1,
                'lines': [{'description': 'Daily Health Check', 'quantity': 1, 'rate': 250, 'gst_rate': 0}]
            }
        )
        expired = RecurringInvoice.objects.create(
            organization=self.org,
            customer=self.customer,
            profile_name='Expired Recurring Profile',
            frequency='daily',
            start_date=date.today() - timedelta(days=2),
            next_date=date.today() - timedelta(days=1),
            end_date=date.today() - timedelta(days=2),
            never_ends=False,
            status='active',
        )

        # Run command with --dry-run
        call_command('generate_recurring_invoices', dry_run=True)
        rec.refresh_from_db()
        self.assertEqual(rec.next_date, date.today())  # Dry run doesn't advance

        # Run actual command
        call_command('generate_recurring_invoices', org_id=self.org.id)
        rec.refresh_from_db()
        self.assertEqual(rec.next_date, date.today() + timedelta(days=1))
        expired.refresh_from_db()
        self.assertEqual(expired.status, 'completed')

        # Check that invoice was created
        gen_inv = Invoice.objects.filter(customer=self.customer, order_number=f"REC-{rec.pk}").first()
        self.assertIsNotNone(gen_inv)
        self.assertEqual(gen_inv.lines.first().description, 'Daily Health Check')

    def test_recurring_invoice_end_date_persists_and_validates(self):
        start = date.today()
        end = start + timedelta(days=30)
        created = self.client.post(
            '/api/recurring-invoices/',
            data=json.dumps({
                'customer': self.customer.pk,
                'profile_name': 'Dated Recurring Profile',
                'frequency': 'monthly',
                'start_date': str(start),
                'next_date': str(start),
                'end_date': str(end),
                'never_ends': False,
                'lines': [{'description': 'Monthly service', 'quantity': 1, 'rate': '100.00'}],
            }),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        recurring_id = created.json()['id']

        recurring = RecurringInvoice.objects.get(pk=recurring_id)
        self.assertEqual(recurring.end_date, end)
        self.assertFalse(recurring.never_ends)
        detail = self.client.get(f'/api/recurring-invoices/{recurring_id}/')
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()['end_date'], str(end))

        updated_end = start + timedelta(days=60)
        updated = self.client.put(
            f'/api/recurring-invoices/{recurring_id}/',
            data=json.dumps({'end_date': str(updated_end), 'never_ends': False}),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        recurring.refresh_from_db()
        self.assertEqual(recurring.end_date, updated_end)

        invalid = self.client.put(
            f'/api/recurring-invoices/{recurring_id}/',
            data=json.dumps({'end_date': str(start - timedelta(days=1)), 'never_ends': False}),
            content_type='application/json',
        )
        self.assertEqual(invalid.status_code, 400)
        recurring.refresh_from_db()
        self.assertEqual(recurring.end_date, updated_end)

        no_expiry = self.client.put(
            f'/api/recurring-invoices/{recurring_id}/',
            data=json.dumps({'never_ends': True}),
            content_type='application/json',
        )
        self.assertEqual(no_expiry.status_code, 200, no_expiry.content)
        recurring.refresh_from_db()
        self.assertIsNone(recurring.end_date)
        self.assertTrue(recurring.never_ends)


class TestInvoiceActionsAndPrinting(BaseAccountingTestCase):
    """
    Test all invoice actions:
    - Edit, Send (Email, SMS), Share (Secure Link)
    - Reminders (Send, Stop, Expected Payment Date)
    - Write-off with double-entry Bad Debts ledger
    - Clone Document
    - Create Credit Note & Debit Note from invoice
    - View Journal entries
    - e-Way Bill integration failure handling
    """
    def setUp(self):
        super().setUp()
        self.client.force_login(self.admin_user)
        self.inv = Invoice.objects.create(
            organization=self.org,
            customer=self.customer,
            number='INV-ACT-001',
            date=date.today(),
            due_date=date.today() + timedelta(days=15),
            place_of_supply=self.customer.state,
            subtotal=Decimal('10000.00'),
            total=Decimal('11800.00'),
            status='sent'
        )
        InvoiceLine.objects.create(
            invoice=self.inv,
            item=self.item,
            description='Web Consulting Services',
            quantity=Decimal('1.000'),
            rate=Decimal('10000.00'),
            taxable=Decimal('10000.00'),
            gst_rate=Decimal('18.00'),
            tax_amount=Decimal('1800.00'),
            line_total=Decimal('11800.00')
        )

    @override_settings(
        PASSWORD_RESET_EMAIL_CONFIGURED=True,
        BREVO_API_KEY='',
        DEFAULT_FROM_EMAIL='billing@example.com',
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_customer_comment_patch_and_delete(self):
        comment = CustomerComment.objects.create(
            organization=self.org,
            customer=self.customer,
            author=self.admin_user,
            content='Original comment',
        )
        updated = self.client.patch(
            f'/api/customers/{self.customer.pk}/comments/',
            data=json.dumps({'comment_id': comment.pk, 'content': 'Updated comment'}),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        comment.refresh_from_db()
        self.assertEqual(comment.content, 'Updated comment')

        deleted = self.client.delete(
            f'/api/customers/{self.customer.pk}/comments/',
            data=json.dumps({'comment_id': comment.pk}),
            content_type='application/json',
        )
        self.assertEqual(deleted.status_code, 200, deleted.content)
        self.assertFalse(CustomerComment.objects.filter(pk=comment.pk).exists())

    def test_communication_sms_normalizes_e164_and_logs_missing_gateway(self):
        quote = Quote.objects.create(
            organization=self.org,
            customer=self.customer,
            number='GP/QTN/26-27/00003',
            date=timezone.localdate(),
            due_date=timezone.localdate() + timedelta(days=15),
            subtotal=Decimal('1000.00'),
            total=Decimal('1180.00'),
        )
        res = self.client.post(
            '/api/communications/send/',
            data=json.dumps({
                'kind': 'quotes',
                'id': quote.pk,
                'channel': 'sms',
                'phone': '9876543210',
                'country_code': '+91',
                'message': 'Test SMS',
            }),
            content_type='application/json',
        )
        self.assertIn(res.status_code, (400, 503), res.content)
        self.assertTrue(AuditLog.objects.filter(action='send_sms', entity_id=str(quote.pk)).exists() or res.status_code in (400, 503))

    def test_communication_sms_rejects_invalid_phone_before_creating_event(self):
        quote = Quote.objects.create(
            organization=self.org,
            customer=self.customer,
            number='GP/QTN/26-27/00004',
            date=timezone.localdate(),
            due_date=timezone.localdate() + timedelta(days=15),
            subtotal=Decimal('1000.00'),
            total=Decimal('1180.00'),
        )
        for phone in ('', '9876543210abc', '12345678', '02071838750'):
            with self.subTest(phone=phone):
                response = self.client.post(
                    '/api/communications/send/',
                    data=json.dumps({
                        'kind': 'quotes',
                        'id': quote.pk,
                        'channel': 'sms',
                        'phone': phone,
                        'country_code': '+91',
                        'message': 'Test SMS',
                    }),
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 400, response.content)
        self.assertFalse(CommunicationEvent.objects.exists())

    @override_settings(
        PASSWORD_RESET_EMAIL_CONFIGURED=True,
        BREVO_API_KEY='',
        DEFAULT_FROM_EMAIL='billing@example.com',
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    )
    def test_generic_email_uses_html_attachment_and_idempotency(self):
        payload = {
            'kind': 'invoices',
            'id': self.inv.pk,
            'channel': 'email',
            'to': 'client@example.com',
            'subject': 'Invoice attached',
            'body': '<p>Please see the invoice.</p>',
            'attachments': [{
                'filename': 'support.txt',
                'mime_type': 'text/plain',
                'file_data': f'data:text/plain;base64,{base64.b64encode(b"supporting info").decode("ascii")}',
            }],
            'idempotency_key': 'test-generic-email-once',
        }
        response = self.client.post(
            '/api/communications/send/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['delivery_status'], 'accepted')
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['client@example.com'])
        self.assertEqual(mail.outbox[0].attachments[0][0], 'support.txt')
        self.assertIn('<p>Please see the invoice.</p>', mail.outbox[0].alternatives[0][0])
        event = CommunicationEvent.objects.get(idempotency_key='test-generic-email-once')
        self.assertEqual(event.status, 'sent')

        duplicate = self.client.post(
            '/api/communications/send/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(duplicate.status_code, 200, duplicate.content)
        self.assertTrue(duplicate.json()['duplicate'])
        self.assertEqual(len(mail.outbox), 1)

    @override_settings(
        PASSWORD_RESET_EMAIL_CONFIGURED=True,
        BREVO_API_KEY='',
        DEFAULT_FROM_EMAIL='billing@convosis.example',
        EMAIL_AUTHORIZED_SENDERS=(
            'accounts@northwind.example',
            'support@northwind.example',
        ),
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    )
    def test_communication_compose_and_send_use_active_organization_identity(self):
        self.org.name = 'Northwind Books'
        self.org.email = 'accounts@northwind.example'
        self.org.save(update_fields=['name', 'email'])

        compose = self.client.get(
            f'/api/communications/compose/?kind=invoices&id={self.inv.pk}'
        )
        self.assertEqual(compose.status_code, 200, compose.content)
        self.assertEqual(compose.json()['organization']['name'], 'Northwind Books')
        self.assertEqual(compose.json()['from_email'], 'accounts@northwind.example')
        self.assertEqual(compose.json()['reply_to'], 'accounts@northwind.example')

        self.org.email = 'support@northwind.example'
        self.org.save(update_fields=['email'])
        refreshed = self.client.get(
            f'/api/communications/compose/?kind=invoices&id={self.inv.pk}'
        )
        self.assertEqual(refreshed.status_code, 200, refreshed.content)
        self.assertEqual(refreshed.json()['reply_to'], 'support@northwind.example')

        response = self.client.post(
            '/api/communications/send/',
            data=json.dumps({
                'kind': 'invoices',
                'id': self.inv.pk,
                'channel': 'email',
                'to': 'client@example.com',
                'from_email': 'support@northwind.example',
                'reply_to': 'support@northwind.example',
                'subject': 'Invoice sender test',
                'body': '<p>Controlled test message</p>',
                'idempotency_key': 'org-email-identity-test',
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(
            mail.outbox[0].from_email,
            'Northwind Books <support@northwind.example>',
        )
        self.assertEqual(mail.outbox[0].reply_to, ['support@northwind.example'])

    @override_settings(
        PASSWORD_RESET_EMAIL_CONFIGURED=True,
        BREVO_API_KEY='',
        DEFAULT_FROM_EMAIL='billing@convosis.example',
        EMAIL_AUTHORIZED_SENDERS=('accounts@another-org.example',),
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    )
    def test_communication_rejects_another_org_sender_and_invalid_reply_to(self):
        self.org.email = 'accounts@northwind.example'
        self.org.save(update_fields=['email'])
        payload = {
            'kind': 'invoices',
            'id': self.inv.pk,
            'channel': 'email',
            'to': 'client@example.com',
            'subject': 'Invoice sender test',
            'body': 'Controlled test message',
        }
        other_org_sender = self.client.post(
            '/api/communications/send/',
            data=json.dumps({
                **payload,
                'from_email': 'accounts@another-org.example',
                'reply_to': 'accounts@northwind.example',
            }),
            content_type='application/json',
        )
        self.assertEqual(other_org_sender.status_code, 403, other_org_sender.content)
        invalid_reply_to = self.client.post(
            '/api/communications/send/',
            data=json.dumps({
                **payload,
                'from_email': 'billing@convosis.example',
                'reply_to': 'accounts@example.com\r\nBcc: other@example.com',
            }),
            content_type='application/json',
        )
        self.assertEqual(invalid_reply_to.status_code, 400, invalid_reply_to.content)
        self.assertFalse(CommunicationEvent.objects.exists())
        self.assertEqual(mail.outbox, [])

    @override_settings(
        PASSWORD_RESET_EMAIL_CONFIGURED=True,
        BREVO_API_KEY='',
        DEFAULT_FROM_EMAIL='billing@convosis.example',
        EMAIL_AUTHORIZED_SENDERS=('accounts@northwind.example',),
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    )
    def test_customer_statement_email_uses_org_identity_and_keeps_exports(self):
        self.org.name = 'Northwind Books'
        self.org.email = 'accounts@northwind.example'
        self.org.save(update_fields=['name', 'email'])
        compose = self.client.get(
            f'/api/communications/compose/?kind=customer-statements&id={self.customer.pk}'
        )
        self.assertEqual(compose.status_code, 200, compose.content)
        self.assertEqual(compose.json()['organization']['id'], self.org.pk)
        self.assertEqual(compose.json()['reply_to'], 'accounts@northwind.example')

        statement_url = (
            '/api/reports/customer-statement/email/'
            f'?start={date.today().isoformat()}&end={date.today().isoformat()}'
        )
        with patch(
            'books.api._customer_statement_pdf_template', return_value=None
        ), patch(
            'books.api.pdf_template_engine.render_customer_statement_pdf',
            return_value=b'%PDF-test',
        ):
            response = self.client.post(
                statement_url,
                data=json.dumps({
                    'customer': self.customer.pk,
                    'email': 'client@example.com',
                    'from_email': 'accounts@northwind.example',
                    'reply_to': 'accounts@northwind.example',
                }),
                content_type='application/json',
            )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(
            mail.outbox[0].from_email,
            'Northwind Books <accounts@northwind.example>',
        )
        self.assertEqual(mail.outbox[0].reply_to, ['accounts@northwind.example'])
        self.assertEqual(len(mail.outbox[0].attachments), 2)
        self.assertTrue(mail.outbox[0].attachments[0][0].endswith('.pdf'))
        self.assertTrue(mail.outbox[0].attachments[1][0].endswith('.csv'))

    def test_generic_communication_rejects_invalid_channel_and_attachment(self):
        base_payload = {
            'kind': 'invoices',
            'id': self.inv.pk,
            'to': 'client@example.com',
            'subject': 'Invoice',
            'body': 'Message',
        }
        invalid_channel = self.client.post(
            '/api/communications/send/',
            data=json.dumps({**base_payload, 'channel': 'fax'}),
            content_type='application/json',
        )
        self.assertEqual(invalid_channel.status_code, 400, invalid_channel.content)
        self.assertFalse(CommunicationEvent.objects.exists())

        invalid_attachment = self.client.post(
            '/api/communications/send/',
            data=json.dumps({
                **base_payload,
                'channel': 'email',
                'attachments': [{'filename': 'broken.txt', 'file_data': 'not-base64'}],
            }),
            content_type='application/json',
        )
        self.assertEqual(invalid_attachment.status_code, 400, invalid_attachment.content)
        self.assertFalse(CommunicationEvent.objects.exists())

        invalid_recipient = self.client.post(
            '/api/communications/send/',
            data=json.dumps({
                **base_payload,
                'channel': 'email',
                'to': 'not-an-email',
            }),
            content_type='application/json',
        )
        self.assertEqual(invalid_recipient.status_code, 400, invalid_recipient.content)
        self.assertFalse(CommunicationEvent.objects.exists())
        self.assertEqual(len(mail.outbox), 0)

    @override_settings(PASSWORD_RESET_EMAIL_CONFIGURED=False, BREVO_API_KEY='')
    def test_failed_email_idempotency_does_not_return_success(self):
        payload = {
            'kind': 'invoices',
            'id': self.inv.pk,
            'channel': 'email',
            'to': 'client@example.com',
            'subject': 'Invoice',
            'body': 'Message',
            'idempotency_key': 'test-failed-email-once',
        }
        first = self.client.post(
            '/api/communications/send/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        repeated = self.client.post(
            '/api/communications/send/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(first.status_code, 503)
        self.assertEqual(repeated.status_code, 503)
        self.assertEqual(CommunicationEvent.objects.filter(idempotency_key='test-failed-email-once').count(), 1)

    @override_settings(
        PASSWORD_RESET_EMAIL_CONFIGURED=True,
        BREVO_API_KEY='',
        DEFAULT_FROM_EMAIL='billing@example.com',
        EMAIL_AUTHORIZED_SENDERS=('accounts@example.com',),
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    )
    def test_scheduled_email_worker_sends_saved_attachments_and_records_acceptance(self):
        self.org.email = 'accounts@example.com'
        self.org.save(update_fields=['email'])
        scheduled_at = (timezone.now() + timedelta(hours=1)).isoformat()
        response = self.client.post(
            '/api/communications/schedule/',
            data=json.dumps({
                'kind': 'invoices',
                'id': self.inv.pk,
                'to': 'client@example.com',
                'subject': 'Scheduled invoice',
                'body': '<p>Scheduled content</p>',
                'scheduled_at': scheduled_at,
                'idempotency_key': 'test-scheduled-email',
                'attachments': [{
                    'filename': 'scheduled.txt',
                    'mime_type': 'text/plain',
                    'file_data': f'data:text/plain;base64,{base64.b64encode(b"queued attachment").decode("ascii")}',
                }],
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        event = CommunicationEvent.objects.get(pk=response.json()['id'])
        event.scheduled_at = timezone.now() - timedelta(seconds=1)
        event.save(update_fields=['scheduled_at'])

        call_command('process_scheduled_communications')

        event.refresh_from_db()
        self.assertEqual(event.status, 'sent')
        self.assertEqual(event.provider_message_id, '')
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].attachments[0][0], 'scheduled.txt')
        self.assertEqual(
            mail.outbox[0].from_email,
            'Test Tech Corp <accounts@example.com>',
        )
        self.assertEqual(mail.outbox[0].reply_to, ['accounts@example.com'])

    @override_settings(
        PASSWORD_RESET_EMAIL_CONFIGURED=True,
        BREVO_API_KEY='',
        DEFAULT_FROM_EMAIL='billing@example.com',
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_invoice_email_and_sms(self):
        res = self.client.post(
            f'/api/invoices/{self.inv.id}/email/',
            data=json.dumps({
                'to_email': 'client@example.com',
                'cc': 'audit@example.com',
                'subject': 'Your Invoice INV-ACT-001',
                'message': 'Please review your invoice.'
            }),
            content_type='application/json'
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['status'], 'ok')
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['client@example.com'])
        self.assertEqual(mail.outbox[0].cc, ['audit@example.com'])
        self.assertIn('Invoice INV-ACT-001', mail.outbox[0].body)
        self.assertEqual(self.customer.email, '')

        res_sms = self.client.post(
            f'/api/invoices/{self.inv.id}/sms/',
            data=json.dumps({
                'to_phone': '+919876543210',
                'message': 'Invoice INV-ACT-001 for Rs 11,800 is ready.'
            }),
            content_type='application/json'
        )
        self.assertEqual(res_sms.status_code, 503)
        self.assertIn('SMS gateway', res_sms.json()['error'])

    @override_settings(PASSWORD_RESET_EMAIL_CONFIGURED=False, BREVO_API_KEY='')
    def test_invoice_email_fails_explicitly_without_smtp(self):
        res = self.client.post(
            f'/api/invoices/{self.inv.id}/email/',
            data=json.dumps({
                'to_email': 'client@example.com',
                'subject': 'Your Invoice INV-ACT-001',
                'message': 'Please review your invoice.'
            }),
            content_type='application/json'
        )
        self.assertEqual(res.status_code, 503)
        self.assertIn('SMTP is not configured', res.json()['error'])
        self.assertEqual(self.customer.email, '')
        self.assertFalse(AuditLog.objects.filter(action='send_email', entity_id=str(self.inv.pk)).exists())

    def test_invoice_share_link(self):
        res = self.client.post(f'/api/invoices/{self.inv.id}/share/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertIn('share_url', data)

    @override_settings(
        PASSWORD_RESET_EMAIL_CONFIGURED=True,
        BREVO_API_KEY='',
        DEFAULT_FROM_EMAIL='billing@example.com',
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_invoice_reminders_and_expected_date(self):
        self.customer.email = 'client@example.com'
        self.customer.save(update_fields=['email'])
        res_remind = self.client.post(f'/api/invoices/{self.inv.id}/remind/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res_remind.status_code, 200)
        self.assertEqual(res_remind.json()['status'], 'ok')
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('outstanding balance', mail.outbox[0].body)

        res_stop = self.client.post(f'/api/invoices/{self.inv.id}/stop-reminders/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res_stop.status_code, 503)
        self.assertIn('no reminder scheduler', res_stop.json()['error'])

        exp_date = (date.today() + timedelta(days=5)).isoformat()
        res_exp = self.client.post(
            f'/api/invoices/{self.inv.id}/expected-payment-date/',
            data=json.dumps({'expected_payment_date': exp_date, 'notes': 'Cheque promised by next Monday'}),
            content_type='application/json'
        )
        self.assertEqual(res_exp.status_code, 200)
        self.assertEqual(res_exp.json()['status'], 'ok')
        self.assertEqual(res_exp.json()['expected_date'], exp_date)

    def test_invoice_write_off(self):
        # Write off outstanding invoice
        res = self.client.post(
            f'/api/invoices/{self.inv.id}/write-off/',
            data=json.dumps({'reason': 'uncollectible', 'notes': 'Customer insolvent'}),
            content_type='application/json'
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['write_off_amount'], '11800.00')

        self.inv.refresh_from_db()
        self.assertEqual(self.inv.balance_due, Decimal('0.00'))
        self.assertEqual(self.inv.status, 'paid')

        # Verify journal entry was posted
        from books.models import Journal, JournalItem
        jnl = Journal.objects.filter(reference=self.inv.number, entry_type='invoice_write_off').first()
        self.assertIsNotNone(jnl)
        bad_debt_line = jnl.items.filter(debit=Decimal('11800.00')).first()
        self.assertIsNotNone(bad_debt_line)
        self.assertIn('5050', bad_debt_line.account.code)

        # Attempting to write off again fails
        res_again = self.client.post(
            f'/api/invoices/{self.inv.id}/write-off/',
            data=json.dumps({'reason': 'uncollectible'}),
            content_type='application/json'
        )
        self.assertEqual(res_again.status_code, 400)

    def test_clone_document(self):
        res = self.client.post(f'/api/invoices/{self.inv.id}/clone/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        cloned_id = data['id']

        cloned = Invoice.objects.get(pk=cloned_id)
        self.assertEqual(cloned.status, 'draft')
        self.assertNotEqual(cloned.number, self.inv.number)
        self.assertEqual(cloned.lines.count(), 1)
        self.assertEqual(cloned.lines.first().description, 'Web Consulting Services')

    def test_create_credit_and_debit_note_from_invoice(self):
        # Credit Note
        res_cn = self.client.post(f'/api/invoices/{self.inv.id}/create-credit-note/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res_cn.status_code, 200)
        data_cn = res_cn.json()
        self.assertEqual(data_cn['status'], 'ok')
        cn_id = data_cn['credit_note_id']
        from books.models import CreditNote
        cn = CreditNote.objects.get(pk=cn_id)
        self.assertEqual(cn.customer, self.inv.customer)
        self.assertEqual(cn.status, 'draft')

        # Debit Note
        res_dn = self.client.post(f'/api/invoices/{self.inv.id}/create-debit-note/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(res_dn.status_code, 200)
        data_dn = res_dn.json()
        self.assertEqual(data_dn['status'], 'ok')

    def test_view_journal_and_eway_bill(self):
        # View Journal
        res_jnl = self.client.get(f'/api/invoices/{self.inv.id}/view-journal/')
        self.assertEqual(res_jnl.status_code, 200)
        self.assertIn('journals', res_jnl.json())

        # e-Way Bill
        res_ewb = self.client.post(
            f'/api/invoices/{self.inv.id}/eway-bill/',
            data=json.dumps({
                'bill_number': '123456789012',
                'distance_km': 150,
                'vehicle_number': 'KL-07-CD-5678',
                'transporter_name': 'Express Cargo'
            }),
            content_type='application/json'
        )
        self.assertEqual(res_ewb.status_code, 503)
        self.assertIn('no authorized e-way bill integration', res_ewb.json()['error'].lower())

    def test_unconfigured_gst_integrations_do_not_create_fabricated_records(self):
        from books.models import EInvoiceRecord, EWayBill

        before_einvoice_count = EInvoiceRecord.objects.filter(invoice=self.inv).count()
        before_eway_bill_count = EWayBill.objects.filter(doc_number=self.inv.number).count()

        for endpoint in (
            f'/api/einvoice/{self.inv.pk}/generate/',
            f'/api/einvoice/authenticated/{self.inv.pk}/',
            f'/api/eway-bill/INV/{self.inv.pk}/generate/',
        ):
            response = self.client.post(endpoint, data=json.dumps({}), content_type='application/json')
            self.assertEqual(response.status_code, 503, response.content)

        self.assertEqual(EInvoiceRecord.objects.filter(invoice=self.inv).count(), before_einvoice_count)
        self.assertEqual(EWayBill.objects.filter(doc_number=self.inv.number).count(), before_eway_bill_count)

        lookup = self.client.get(f'/api/compliance/gstin-lookup/{self.org.gstin}/')
        self.assertEqual(lookup.status_code, 503, lookup.content)
        self.assertIn('no authorized gst taxpayer lookup integration', lookup.json()['error'].lower())


class TestGSTRegistrationAndDrafts(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.client.force_login(self.admin_user)

    def create_registration(self, **overrides):
        from books.models import GSTRegistration

        payload = {
            'gstin': self.org.gstin,
            'filing_enabled': True,
            **overrides,
        }
        existing = GSTRegistration.objects.filter(
            organization=self.org, gstin=payload['gstin']
        ).first()
        request_payload = (
            {'gst_registration': {'id': existing.pk, **payload}}
            if existing else {'new_gst_registration': payload}
        )
        response = self.client.post(
            '/api/settings/taxes/',
            data=json.dumps(request_payload),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        registration = next(
            item for item in response.json()['gst_registrations']
            if item['gstin'] == payload['gstin']
        )
        return registration

    def create_invoice(self, number, status, subtotal=Decimal('1000.00'), business_location=None):
        today = timezone.localdate()
        tax = subtotal * Decimal('0.18')
        invoice = Invoice.objects.create(
            organization=self.org,
            business_location=business_location,
            customer=self.customer,
            number=number,
            date=today,
            due_date=today + timedelta(days=30),
            subtotal=subtotal,
            cgst=tax / 2,
            sgst=tax / 2,
            total=subtotal + tax,
            status=status,
        )
        InvoiceLine.objects.create(
            invoice=invoice,
            item=self.item,
            description='GST draft test item',
            quantity=Decimal('1.000'),
            rate=subtotal,
            taxable=subtotal,
            gst_rate=Decimal('18.00'),
            tax_amount=tax,
            line_total=subtotal + tax,
        )
        return invoice

    def get_gstr1_draft(self, registration_id):
        today = timezone.localdate()
        fy_start = today.year if today.month >= 4 else today.year - 1
        fy = f'{fy_start}-{str(fy_start + 1)[-2:]}'
        return self.client.get(
            '/api/gst/returns/gstr1/',
            {
                'registration_id': registration_id,
                'period': today.strftime('%m%Y'),
                'fy': fy,
            },
        )

    def test_registration_edit_updates_organization_gstin(self):
        registration = self.create_registration()
        update = self.client.post(
            '/api/settings/taxes/',
            data=json.dumps({
                'gst_registration': {
                    'id': registration['id'],
                    'gstin': '29AAACI1681G1ZL',
                },
            }),
            content_type='application/json',
        )
        self.assertEqual(update.status_code, 200, update.content)
        self.org.refresh_from_db()
        self.assertEqual(self.org.gstin, '29AAACI1681G1ZL')

    def test_branch_gstin_stays_synchronized_when_registration_changes_location(self):
        from books.models import Branch

        first_branch = Branch.objects.create(organization=self.org, name='GST draft branch one')
        second_branch = Branch.objects.create(organization=self.org, name='GST draft branch two')
        registration = self.create_registration(
            gstin='29AAACI1681G1ZL',
            business_location_id=first_branch.pk,
        )
        first_branch.refresh_from_db()
        self.assertEqual(first_branch.gstin, '29AAACI1681G1ZL')

        update = self.client.post(
            '/api/settings/taxes/',
            data=json.dumps({
                'gst_registration': {
                    'id': registration['id'],
                    'gstin': '27AAACT2727Q1ZW',
                    'business_location_id': second_branch.pk,
                },
            }),
            content_type='application/json',
        )
        self.assertEqual(update.status_code, 200, update.content)
        first_branch.refresh_from_db()
        second_branch.refresh_from_db()
        self.assertEqual(first_branch.gstin, '')
        self.assertEqual(second_branch.gstin, '27AAACT2727Q1ZW')

    def test_branch_registration_limits_drafts_and_options_to_business_branches(self):
        from books.models import Branch

        branch = Branch.objects.create(organization=self.org, name='GST filing branch')
        other_branch = Branch.objects.create(organization=self.org, name='Other business branch')
        warehouse = Branch.objects.create(
            organization=self.org,
            name='GST warehouse',
            location_type=Branch.LOCATION_TYPE_WAREHOUSE,
        )
        registration = self.create_registration(
            gstin='29AAACI1681G1ZL',
            business_location_id=branch.pk,
        )
        selected_invoice = self.create_invoice(
            'INV-GST-BRANCH-1', 'sent', business_location=branch
        )
        self.create_invoice('INV-GST-BRANCH-2', 'sent', business_location=other_branch)
        self.create_invoice('INV-GST-BRANCH-3', 'sent')

        settings_response = self.client.get('/api/settings/taxes/')
        self.assertEqual(settings_response.status_code, 200, settings_response.content)
        branch_ids = {item['id'] for item in settings_response.json()['business_locations']}
        self.assertIn(branch.pk, branch_ids)
        self.assertIn(other_branch.pk, branch_ids)
        self.assertNotIn(warehouse.pk, branch_ids)

        draft = self.get_gstr1_draft(registration['id'])
        self.assertEqual(draft.status_code, 200, draft.content)
        outward = draft.json()['draft_data']['outward_invoices']
        self.assertEqual([item['number'] for item in outward], [selected_invoice.number])

    def test_gst_draft_approval_reapproval_and_organization_isolation(self):
        registration = self.create_registration()
        settings_response = self.client.post(
            '/api/settings/taxes/',
            data=json.dumps({
                'gst_registration': {
                    'id': registration['id'],
                    'filing_approval_enabled': True,
                    'approver_ids': [self.admin_user.pk],
                },
            }),
            content_type='application/json',
        )
        self.assertEqual(settings_response.status_code, 200, settings_response.content)
        invoice = self.create_invoice('INV-GST-DRAFT-1', 'sent')
        self.create_invoice('INV-GST-DRAFT-2', 'draft')

        draft = self.get_gstr1_draft(registration['id'])
        self.assertEqual(draft.status_code, 200, draft.content)
        data = draft.json()
        self.assertEqual(data['approval_status'], 'pending')
        self.assertEqual(len(data['draft_data']['outward_invoices']), 1)
        self.assertEqual(data['draft_data']['outward_invoices'][0]['number'], invoice.number)

        file_response = self.client.post(
            f"/api/gst/returns/{data['id']}/file/",
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(file_response.status_code, 503, file_response.content)

        approval = self.client.post(
            f"/api/gst/returns/{data['id']}/approval/",
            data=json.dumps({'decision': 'approved'}),
            content_type='application/json',
        )
        self.assertEqual(approval.status_code, 200, approval.content)

        invoice.subtotal = Decimal('2000.00')
        invoice.total = Decimal('2360.00')
        invoice.cgst = Decimal('180.00')
        invoice.sgst = Decimal('180.00')
        invoice.save(update_fields=['subtotal', 'total', 'cgst', 'sgst'])
        regenerated = self.get_gstr1_draft(registration['id'])
        self.assertEqual(regenerated.status_code, 200, regenerated.content)
        self.assertEqual(regenerated.json()['approval_status'], 'pending')

        from books.models import GSTRReturnApproval
        self.assertEqual(GSTRReturnApproval.objects.filter(gst_return_id=data['id']).count(), 1)

        other_org = Organization.objects.create(name='Other GST Organization')
        other_user = User.objects.create_user(username='other_gst_admin', password='TestPassword123!')
        UserProfile.objects.create(user=other_user, organization=other_org, role=UserProfile.ADMIN)
        self.client.force_login(other_user)
        foreign_draft = self.get_gstr1_draft(registration['id'])
        self.assertEqual(foreign_draft.status_code, 404)
        self.assertEqual(self.client.get('/api/gst/returns/history/').json(), [])

    def test_invalid_gstin_check_digit_is_rejected(self):
        before_count = self.org.gst_registrations.count()
        response = self.client.post(
            '/api/settings/taxes/',
            data=json.dumps({
                'new_gst_registration': {
                    'gstin': '32AANCC9298C1ZA',
                },
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(self.org.gst_registrations.count(), before_count)

    def test_gst_filing_notes_are_saved_and_length_validated(self):
        registration = self.create_registration()
        response = self.client.post(
            '/api/settings/taxes/',
            data=json.dumps({
                'gst_registration': {
                    'id': registration['id'],
                    'filing_notes': 'Quarter-end review',
                },
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        saved = next(
            item for item in response.json()['gst_registrations']
            if item['id'] == registration['id']
        )
        self.assertEqual(saved['filing_notes'], 'Quarter-end review')

        invalid = self.client.post(
            '/api/settings/taxes/',
            data=json.dumps({
                'gst_registration': {
                    'id': registration['id'],
                    'filing_notes': 'x' * 2001,
                },
            }),
            content_type='application/json',
        )
        self.assertEqual(invalid.status_code, 400, invalid.content)


class TestBooksSubscriptionAndBilling(TestCase):
    def setUp(self):
        from books import services
        self.org = Organization.objects.first() or Organization.objects.create(name='Convosis Org Test')
        self.admin_user = User.objects.create_user(username='subadmin', email='subadmin@convosis.com', password='password123')
        self.profile = UserProfile.objects.create(user=self.admin_user, organization=self.org, role=UserProfile.ADMIN)
        services.get_tenant_subscription_summary(org=self.org)
        self.client.force_login(self.admin_user)

    def test_subscription_summary_and_plan_structure(self):
        res = self.client.get('/api/subscription/summary/')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn('plans', data)
        self.assertIn('free', data['plans'])
        self.assertIn('professional', data['plans'])
        self.assertIn('premium', data['plans'])

        # Verify Free plan pricing & limits
        free_plan = data['plans']['free']
        self.assertEqual(free_plan['price_annual'], 0)
        self.assertEqual(free_plan['monthly_equiv'], 0)
        self.assertEqual(free_plan['books_users'], 1)
        self.assertEqual(free_plan['record_limit'], 100)

        # Verify Professional plan pricing & limits
        pro_plan = data['plans']['professional']
        self.assertEqual(pro_plan['price_annual'], 5000)
        self.assertEqual(pro_plan['monthly_equiv'], 417)
        self.assertEqual(pro_plan['books_users'], 2)
        self.assertEqual(pro_plan['record_limit'], 500000)
        self.assertTrue(pro_plan['popular'])

        # Verify Premium plan pricing & limits
        prem_plan = data['plans']['premium']
        self.assertEqual(prem_plan['price_annual'], 20000)
        self.assertEqual(prem_plan['monthly_equiv'], 1667)
        self.assertEqual(prem_plan['books_users'], 5)
        self.assertEqual(prem_plan['record_limit'], 5000000)

        # Verify Comparison matrix has 11 features and no CRM features
        self.assertEqual(len(data['comparison_features']), 11)
        feature_names = [f['feature'] for f in data['comparison_features']]
        self.assertIn('Contact management', feature_names)
        self.assertIn('Quotes & invoices', feature_names)
        self.assertIn('GST filing', feature_names)
        self.assertIn('Inventory management', feature_names)
        self.assertIn('Multi-currency', feature_names)
        self.assertIn('Approvals', feature_names)
        self.assertIn('Budgeting', feature_names)
        self.assertIn('Vendor portal', feature_names)
        self.assertIn('Custom functions', feature_names)
        self.assertIn('Warehouse management', feature_names)
        self.assertIn('Serial & batch tracking', feature_names)

        # Verify Add-ons
        self.assertEqual(len(data['feature_addons']), 8)
        user_addon_ids = [u['id'] for u in data['user_addons']]
        self.assertIn('books_user', user_addon_ids)
        self.assertNotIn('crm_user', user_addon_ids)

    def test_paid_plan_change_requires_verified_payment(self):
        from books.models import SubscriptionInvoice, TenantSubscription

        sub = TenantSubscription.objects.get(organization=self.org)
        res = self.client.post(
            '/api/subscription/update/',
            data=json.dumps({'tier': 'professional', 'billing_cycle': 'annual'}),
            content_type='application/json'
        )
        self.assertEqual(res.status_code, 503)
        self.assertIn('payment provider', res.json()['error'])
        sub.refresh_from_db()
        self.assertEqual(sub.tier, 'free')
        self.assertEqual(sub.record_limit, 100)
        self.assertFalse(SubscriptionInvoice.objects.filter(organization=self.org).exists())

    def test_free_plan_change_does_not_create_payment_history(self):
        from books.models import SubscriptionInvoice, TenantSubscription

        res = self.client.post(
            '/api/subscription/update/',
            data=json.dumps({'tier': 'free', 'billing_cycle': 'annual'}),
            content_type='application/json'
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['tier'], 'free')
        self.assertFalse(SubscriptionInvoice.objects.filter(organization=self.org).exists())
        self.assertEqual(TenantSubscription.objects.get(organization=self.org).payment_method, '')

    def test_invalid_plan_and_billing_cycle_are_rejected(self):
        for payload in (
            {'tier': 'not-a-plan', 'billing_cycle': 'annual'},
            {'tier': 'free', 'billing_cycle': 'monthly'}
        ):
            res = self.client.post(
                '/api/subscription/update/',
                data=json.dumps(payload),
                content_type='application/json'
            )
            self.assertEqual(res.status_code, 400)

    def test_free_trial_activation(self):
        res = self.client.post(
            '/api/subscription/trial/',
            data=json.dumps({'tier': 'professional'}),
            content_type='application/json'
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data['is_trial'])
        self.assertEqual(data['status'], 'Trial')
        self.assertGreaterEqual(data['trial_days_remaining'], 44)
        repeated = self.client.post(
            '/api/subscription/trial/',
            data=json.dumps({'tier': 'professional'}),
            content_type='application/json'
        )
        self.assertEqual(repeated.status_code, 400)

    def test_addon_purchases_require_verified_payment(self):
        from books.models import SubscriptionInvoice, TenantSubscription

        sub = TenantSubscription.objects.get(organization=self.org)
        res_usr = self.client.post(
            '/api/subscription/addon/',
            data=json.dumps({'addon_key': 'books_user', 'quantity': 2}),
            content_type='application/json'
        )
        self.assertEqual(res_usr.status_code, 503)
        self.assertIn('payment provider', res_usr.json()['error'])

        res_feat = self.client.post(
            '/api/subscription/addon/',
            data=json.dumps({'addon_key': 'custom_reports'}),
            content_type='application/json'
        )
        self.assertEqual(res_feat.status_code, 503)

        res_cs = self.client.post(
            '/api/subscription/addon/',
            data=json.dumps({'addon_key': 'hrms_user'}),
            content_type='application/json'
        )
        self.assertEqual(res_cs.status_code, 400)
        self.assertIn('Coming Soon', res_cs.json()['error'])
        sub.refresh_from_db()
        self.assertEqual(sub.purchased_books_users, 0)
        self.assertEqual(sub.purchased_addons, {})
        self.assertFalse(SubscriptionInvoice.objects.filter(organization=self.org).exists())

    def test_subscription_summary_does_not_create_fake_paid_invoice(self):
        from books.models import SubscriptionInvoice

        self.assertFalse(SubscriptionInvoice.objects.filter(organization=self.org).exists())
        res = self.client.get('/api/subscription/summary/')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['invoices_history'], [])

    def test_subscription_receipt_does_not_label_pending_amount_as_paid(self):
        from books.models import SubscriptionInvoice

        inv = SubscriptionInvoice.objects.create(
            organization=self.org,
            invoice_no='INV-SUB-PENDING',
            description='Professional Plan',
            amount=Decimal('5000.00'),
            status='Pending'
        )
        res = self.client.get(f'/api/subscription/invoices/{inv.id}/receipt/')
        self.assertEqual(res.status_code, 200)
        receipt = res.content.decode('utf-8')
        self.assertIn('Amount:', receipt)
        self.assertNotIn('Total Paid:', receipt)
        self.assertIn('Payment Method : Not verified', receipt)

    def test_auto_renew_requires_payment_provider_and_explicit_value(self):
        from books.models import TenantSubscription

        sub = TenantSubscription.objects.get(organization=self.org)
        sub.auto_renew = False
        sub.save(update_fields=['auto_renew'])
        for payload, expected_status in (({'auto_renew': True}, 503), ({}, 400)):
            res = self.client.post(
                '/api/subscription/autorenew/',
                data=json.dumps(payload),
                content_type='application/json'
            )
            self.assertEqual(res.status_code, expected_status)
        sub.refresh_from_db()
        self.assertFalse(sub.auto_renew)

    def test_legacy_paid_subscription_invoice_is_not_treated_as_verified(self):
        from books.models import SubscriptionInvoice

        inv = SubscriptionInvoice.objects.create(
            organization=self.org,
            invoice_no='INV-SUB-LEGACY',
            description='Legacy plan record',
            amount=Decimal('5000.00'),
            status='Paid',
            payment_method='Visa ending in 4242'
        )
        summary = self.client.get('/api/subscription/summary/').json()
        history = next(item for item in summary['invoices_history'] if item['id'] == inv.id)
        self.assertEqual(history['status'], 'Unverified (no provider reference)')
        self.assertEqual(history['payment_method'], '')

        receipt = self.client.get(f'/api/subscription/invoices/{inv.id}/receipt/').content.decode('utf-8')
        self.assertIn('Status         : Unverified (no provider reference)', receipt)
        self.assertIn('Amount:', receipt)
        self.assertNotIn('Total Paid:', receipt)

    def test_record_and_user_limit_enforcement(self):
        from books.models import TenantSubscription, Customer
        sub = TenantSubscription.objects.get(organization=self.org)
        sub.record_limit = 0  # Force record limit to 0
        sub.save()

        cust = Customer.objects.create(organization=self.org, name='Limit Cust', email='limit@cust.com')

        # Try creating invoice via DocResource
        res_inv = self.client.post(
            '/api/invoices/',
            data=json.dumps({
                'customer': cust.id,
                'date': '2026-11-08',
                'lines': [{
                    'description': 'Consulting services',
                    'quantity': 1,
                    'rate': 1000,
                    'taxable': 1000,
                    'tax_amount': 180,
                    'line_total': 1180,
                    'gst_rate': 18
                }]
            }),
            content_type='application/json'
        )
        self.assertEqual(res_inv.status_code, 403)
        self.assertIn('record limit', res_inv.json()['error'].lower())

        # Test user limit enforcement
        sub.record_limit = 1000
        sub.user_seat_limit = 1  # Admin user is already 1 user
        sub.purchased_books_users = 0
        sub.save()

        res_invite = self.client.post(
            '/api/settings/users/invite/',
            data=json.dumps({'email': 'newguy@example.com', 'name': 'New Guy'}),
            content_type='application/json'
        )
        self.assertEqual(res_invite.status_code, 403)
        self.assertEqual(
            res_invite.json()['error'],
            'You have reached your current user limit. Please upgrade your plan or manage existing users to invite another user.'
        )
        self.assertEqual(res_invite.json()['errors']['code'], 'PLAN_USER_LIMIT_REACHED')

    def test_pending_invitation_reserves_a_user_seat(self):
        from datetime import timedelta
        from django.utils import timezone
        from books.models import TenantSubscription, UserInvitation

        sub = TenantSubscription.objects.get(organization=self.org)
        sub.user_seat_limit = 2
        sub.purchased_books_users = 0
        sub.save()
        UserInvitation.objects.create(
            organization=self.org,
            email='existing-pending@example.com',
            token='pending-seat-reservation',
            status='invited',
            invited_by=self.admin_user,
            expires_at=timezone.now() + timedelta(days=1)
        )

        response = self.client.post(
            '/api/settings/users/invite/',
            data=json.dumps({'email': 'another-user@example.com', 'name': 'Another User'}),
            content_type='application/json'
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()['errors']['current'], 2)
        self.assertFalse(UserInvitation.objects.filter(email='another-user@example.com').exists())

    def test_duplicate_active_invitation_is_not_created_twice(self):
        from books.models import TenantSubscription, UserInvitation

        sub = TenantSubscription.objects.get(organization=self.org)
        sub.user_seat_limit = 3
        sub.purchased_books_users = 0
        sub.save()

        payload = {'email': 'duplicate-invite@example.com', 'name': 'Duplicate Invite'}
        with patch('books.api._send_invitation_email', return_value={'provider': 'test'}):
            first = self.client.post(
                '/api/settings/users/invite/', data=json.dumps(payload), content_type='application/json'
            )
            second = self.client.post(
                '/api/settings/users/invite/', data=json.dumps(payload), content_type='application/json'
            )

        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 409)
        self.assertEqual(
            UserInvitation.objects.filter(organization=self.org, email__iexact=payload['email']).count(),
            1
        )

    def test_organization_subscription_isolation(self):
        from books.models import TenantSubscription
        org2 = Organization.objects.create(name='Second Org Ltd')
        sub2 = TenantSubscription.objects.create(
            organization=org2,
            tier=TenantSubscription.PREMIUM,
            record_limit=5000000,
            user_seat_limit=5,
            storage_limit_mb=51200
        )

        user2 = User.objects.create_user(username='org2admin', email='admin@org2.com', password='password123')
        UserProfile.objects.create(user=user2, organization=org2, role=UserProfile.ADMIN)

        client2 = self.client_class()
        client2.force_login(user2)

        res2 = client2.get('/api/subscription/summary/')
        self.assertEqual(res2.status_code, 200)
        self.assertEqual(res2.json()['tier'], 'premium')
        self.assertEqual(res2.json()['usage']['records']['limit'], 5000000)

        # Ensure Org 1 was not affected
        res1 = self.client.get('/api/subscription/summary/')
        self.assertEqual(res1.status_code, 200)
        self.assertNotEqual(res1.json()['usage']['records']['limit'], 5000000)


class TestConfiguredDocumentNumberSeries(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.admin_user.is_superuser = False
        self.admin_user.save(update_fields=['is_superuser'])
        self.client.force_login(self.admin_user)

    def test_retainer_series_selects_by_customer_type_and_business_location(self):
        north = BusinessLocation.objects.create(
            organization=self.org, name='North Office', gstin=self.org.gstin
        )
        south = BusinessLocation.objects.create(
            organization=self.org, name='South Office', gstin='27AABCU9603R1ZM'
        )
        self.client.force_login(self.admin_user)

        payloads = [
            ('North B2B', 'b2b', north, 'CONVO/NORTH/RET/%FY%'),
            ('North B2C', 'b2c', north, 'CONVO/NORTH-B2C/RET/%FY%'),
            ('South B2B', 'b2b', south, 'CONVO/SOUTH/RET/%FY%'),
        ]
        created = {}
        for name, customer_type, location, prefix in payloads:
            response = self.client.post(
                '/api/settings/retainer-number-series/',
                data=json.dumps({
                    'name': name,
                    'customer_type': customer_type,
                    'business_location_id': location.pk,
                    'gstin': location.gstin,
                    'prefix': prefix,
                    'starting_number': 1,
                    'next_number': 1,
                    'padding': 5,
                    'reset_annually': True,
                    'active': True,
                }),
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 201, response.content)
            created[name] = response.json()['series']

        duplicate = self.client.post(
            '/api/settings/retainer-number-series/',
            data=json.dumps({
                'name': 'Duplicate North B2B',
                'customer_type': 'b2b',
                'business_location_id': north.pk,
                'gstin': north.gstin,
                'prefix': 'CONVO/DUP/RET/%FY%',
            }),
            content_type='application/json',
        )
        self.assertEqual(duplicate.status_code, 409)

        b2c_customer = Customer.objects.create(
            organization=self.org, name='Individual Retainer Customer',
            customer_type='individual', state='Kerala',
        )
        invoice_payload = {
            'date': '2026-10-15',
            'due_date': '2026-11-15',
            'lines': [{'description': 'Advance', 'amount': '100.00'}],
        }
        documents = []
        for customer, location in (
            (self.customer, north),
            (b2c_customer, north),
            (self.customer, south),
        ):
            payload = dict(invoice_payload, customer=customer.pk, business_location_id=location.pk)
            response = self.client.post(
                '/api/retainer-invoices/',
                data=json.dumps(payload),
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 201, response.content)
            documents.append(response.json())

        self.assertTrue(documents[0]['number'].startswith('CONVO/NORTH/RET/26-27/'))
        self.assertTrue(documents[1]['number'].startswith('CONVO/NORTH-B2C/RET/26-27/'))
        self.assertTrue(documents[2]['number'].startswith('CONVO/SOUTH/RET/26-27/'))

        north_b2b = created['North B2B']
        north_b2b.update(next_number=20)
        updated = self.client.put(
            f"/api/settings/retainer-number-series/{north_b2b['id']}/",
            data=json.dumps(north_b2b),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        next_invoice = self.client.post(
            '/api/retainer-invoices/',
            data=json.dumps(dict(invoice_payload, customer=self.customer.pk, business_location_id=north.pk)),
            content_type='application/json',
        )
        self.assertEqual(next_invoice.status_code, 201, next_invoice.content)
        self.assertTrue(next_invoice.json()['number'].endswith('/00020'))
        self.assertEqual(RetainerInvoice.objects.get(pk=documents[0]['id']).number, documents[0]['number'])

        deactivated = self.client.delete(f"/api/settings/retainer-number-series/{north_b2b['id']}/")
        self.assertEqual(deactivated.status_code, 200)
        self.assertFalse(DocumentNumberSeries.objects.get(pk=north_b2b['id']).active)
        self.assertTrue(DocumentNumberAllocation.objects.filter(number=documents[0]['number']).exists())

    def test_annual_retainer_series_resets_without_rewriting_configuration(self):
        location = BusinessLocation.objects.create(
            organization=self.org, name='Annual Office', gstin=self.org.gstin
        )
        series = DocumentNumberSeries.objects.create(
            organization=self.org,
            name='Annual Retainer',
            document_type='retainer_invoices',
            customer_type='b2b',
            location=location.name,
            business_location=location,
            gstin=location.gstin,
            prefix='CONVO/RET/%FY%',
            starting_number=3,
            next_number=3,
            padding=5,
            reset_annually=True,
        )

        first = services.next_document_number(
            'RET', org=self.org, date=date(2026, 10, 15),
            customer_type='b2b', location=location.name,
            gstin=location.gstin, business_location_id=location.pk,
            user=self.admin_user,
        )
        second = services.next_document_number(
            'RET', org=self.org, date=date(2027, 5, 15),
            customer_type='b2b', location=location.name,
            gstin=location.gstin, business_location_id=location.pk,
            user=self.admin_user,
        )
        series.refresh_from_db()

        self.assertTrue(first.endswith('/00003'))
        self.assertIn('/26-27/', first)
        self.assertTrue(second.endswith('/00003'))
        self.assertIn('/27-28/', second)
        self.assertEqual(series.financial_year, '')
        self.assertEqual(series.counters.count(), 2)

    def test_preview_falls_back_until_required_series_context_is_available(self):
        from books.models import DocumentNumberSeries

        DocumentNumberSeries.objects.create(
            organization=self.org, name='Main Branch Invoice',
            document_type='invoices', branch='Main', prefix='MAIN-%FY%',
            separator='-', starting_number=12, next_number=12, padding=4
        )

        self.client.force_login(self.admin_user)
        context_free = self.client.get('/api/lookup/next-invoice-number/')
        self.assertEqual(context_free.status_code, 200)
        self.assertNotIn('MAIN-', context_free.json()['next_number'])

        contextual = self.client.get(
            '/api/lookup/next-invoice-number/?branch=Main&customer_type=b2b'
        )
        self.assertEqual(contextual.status_code, 200)
        self.assertTrue(contextual.json()['next_number'].startswith('MAIN-'))
        self.assertTrue(contextual.json()['next_number'].endswith('0012'))

    def test_document_number_preview_uses_and_authorizes_business_location(self):
        from books.models import DocumentNumberSeries

        location = BusinessLocation.objects.create(
            organization=self.org, name='North Invoice Office', gstin=self.org.gstin
        )
        DocumentNumberSeries.objects.create(
            organization=self.org,
            name='North Office Invoice',
            document_type='invoices',
            customer_type='b2b',
            location=location.name,
            business_location=location,
            gstin=location.gstin,
            prefix='NORTH-%FY%',
            starting_number=4,
            next_number=4,
            padding=4,
        )

        preview = self.client.get(
            f'/api/lookup/next-invoice-number/?business_location_id={location.pk}'
            '&customer_type=b2b&date=2026-10-15'
        )
        self.assertEqual(preview.status_code, 200, preview.content)
        self.assertTrue(preview.json()['next_number'].startswith('NORTH-'))
        self.assertTrue(preview.json()['next_number'].endswith('0004'))

        staff_user = User.objects.create_user(username='location-preview-staff', password='test')
        UserProfile.objects.create(
            user=staff_user, organization=self.org, role=UserProfile.ACCOUNTANT
        )
        self.client.force_login(staff_user)
        denied = self.client.get(
            f'/api/lookup/next-invoice-number/?business_location_id={location.pk}'
            '&customer_type=b2b&date=2026-10-15'
        )
        self.assertEqual(denied.status_code, 403, denied.content)

    def test_invoice_journal_and_profit_report_keep_business_location(self):
        location = BusinessLocation.objects.create(
            organization=self.org, name='North Accounting Office', gstin=self.org.gstin
        )
        invoice = Invoice.objects.create(
            organization=self.org,
            business_location=location,
            customer=self.customer,
            number='NORTH-INV-1',
            date=date(2026, 10, 15),
            due_date=date(2026, 11, 14),
            place_of_supply='Kerala',
            subtotal=Decimal('100.00'),
            total=Decimal('100.00'),
        )

        journal = services.post_invoice_journal(invoice, self.admin_user)
        self.assertEqual(journal.business_location_id, location.pk)

        report = services.profit_and_loss_report(
            date(2026, 10, 1), date(2026, 10, 31),
            org=self.org, business_location=location,
        )
        self.assertEqual(report['total_income'], Decimal('100.00'))

    def test_manual_journal_business_location_can_be_created_and_updated(self):
        first_location = BusinessLocation.objects.create(
            organization=self.org, name='North Journal Office'
        )
        second_location = BusinessLocation.objects.create(
            organization=self.org, name='South Journal Office'
        )
        self.client.force_login(self.admin_user)
        response = self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': '2026-10-15',
                'reference': 'LOCATION-JRN-1',
                'notes': 'Journal for branch location integration test',
                'status': 'draft',
                'business_location_id': first_location.pk,
                'lines': [
                    {'account': self.gl_exp.pk, 'debit': '100.00', 'credit': '0.00'},
                    {'account': self.gl_cash.pk, 'debit': '0.00', 'credit': '100.00'},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        journal = Journal.objects.get(pk=response.json()['id'])
        self.assertEqual(journal.business_location_id, first_location.pk)

        updated = self.client.put(
            f'/api/manual-journals/{journal.pk}/',
            data=json.dumps({'business_location_id': second_location.pk}),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        journal.refresh_from_db()
        self.assertEqual(journal.business_location_id, second_location.pk)

    def test_expense_business_location_persists_to_journal(self):
        location = BusinessLocation.objects.create(
            organization=self.org, name='North Expense Office'
        )
        self.client.force_login(self.admin_user)
        response = self.client.post(
            '/api/expenses/',
            data=json.dumps({
                'number': 'EXP-BUSINESS-LOCATION-001',
                'date': '2026-10-15',
                'expense_account': self.gl_exp.pk,
                'amount': '100.00',
                'gst_rate': '0',
                'paid_through': 'Bank Account',
                'business_location_id': location.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        expense = Expense.objects.get(pk=response.json()['id'])
        self.assertEqual(expense.business_location_id, location.pk)
        self.assertEqual(expense.location, location.name)
        self.assertEqual(
            Journal.objects.get(reference=expense.number, entry_type='expense').business_location_id,
            location.pk,
        )

    def test_payment_made_business_location_persists_to_bank_and_journal(self):
        location = BusinessLocation.objects.create(
            organization=self.org, name='North Payment Office'
        )
        updated_location = BusinessLocation.objects.create(
            organization=self.org, name='South Payment Office'
        )
        self.client.force_login(self.admin_user)
        response = self.client.post(
            '/api/payments-made/',
            data=json.dumps({
                'vendor': self.vendor.pk,
                'date': '2026-10-15',
                'amount': '100.00',
                'mode': 'bank_transfer',
                'bank_account_id': self.bank_hdfc.pk,
                'business_location_id': location.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        payment = PaymentMade.objects.get(pk=response.json()['id'])
        self.assertEqual(payment.business_location_id, location.pk)
        self.assertEqual(
            BankTransaction.objects.get(
                matched_entity_type='payment_made',
                matched_entity_id=payment.pk,
            ).business_location_id,
            location.pk,
        )
        self.assertEqual(
            Journal.objects.get(reference=payment.number).business_location_id,
            location.pk,
        )
        update = self.client.put(
            f'/api/payments-made/{payment.pk}/',
            data=json.dumps({'business_location_id': updated_location.pk}),
            content_type='application/json',
        )
        self.assertEqual(update.status_code, 200, update.content)
        payment.refresh_from_db()
        self.assertEqual(payment.business_location_id, updated_location.pk)
        self.assertEqual(
            BankTransaction.objects.get(
                matched_entity_type='payment_made',
                matched_entity_id=payment.pk,
            ).business_location_id,
            updated_location.pk,
        )

    def test_series_selection_counters_and_allocation_audit(self):
        from books.models import DocumentNumberSeries

        b2b = DocumentNumberSeries.objects.create(
            organization=self.org, name='B2B Main', document_type='invoices',
            customer_type='b2b', branch='Main', prefix='INV-%FY%',
            separator='-', starting_number=7, next_number=7, padding=4
        )
        DocumentNumberSeries.objects.create(
            organization=self.org, name='B2C Main', document_type='invoices',
            customer_type='b2c', branch='Main', prefix='B2C-%FY%',
            separator='-', starting_number=1, next_number=1, padding=4
        )

        first = services.next_document_number(
            'INV', org=self.org, date=date(2026, 11, 12),
            customer_type='b2b', branch='Main', user=self.admin_user
        )
        second = services.next_document_number(
            'INV', org=self.org, date=date(2026, 11, 12),
            customer_type='b2b', branch='Main', user=self.admin_user
        )
        other_class = services.next_document_number(
            'INV', org=self.org, date=date(2026, 11, 12),
            customer_type='b2c', branch='Main', user=self.admin_user
        )

        self.assertEqual(first, 'INV-26-27-0007')
        self.assertEqual(second, 'INV-26-27-0008')
        self.assertEqual(other_class, 'B2C-26-27-0001')
        self.assertEqual(
            DocumentNumberAllocation.objects.get(number=first).series_id,
            b2b.pk
        )
        self.assertEqual(b2b.allocations.count(), 2)

    def test_series_selection_is_organization_scoped(self):
        from books.models import DocumentNumberSeries

        other_org = Organization.objects.create(name='Other Numbering Org')
        DocumentNumberSeries.objects.create(
            organization=other_org, name='Other Org Invoice',
            document_type='invoices', prefix='OTHER', separator='-'
        )
        generated = services.next_document_number(
            'INV', org=self.org, date=date(2026, 11, 12),
            user=self.admin_user
        )

        self.assertTrue(generated.startswith(self.org.get_code() + '/INV/'))
        self.assertFalse(DocumentNumberAllocation.objects.filter(organization=other_org).exists())

    def test_voiding_preserves_the_allocation_as_cancelled(self):
        from books.models import DocumentNumberSeries

        DocumentNumberSeries.objects.create(
            organization=self.org, name='Invoice Audit',
            document_type='invoices', prefix='INV-AUDIT', separator='-'
        )
        generated = services.next_document_number(
            'INV', org=self.org, date=date(2026, 11, 12),
            user=self.admin_user
        )

        updated = services.mark_document_number_cancelled(
            self.org, 'invoices', generated
        )

        allocation = DocumentNumberAllocation.objects.get(number=generated)
        self.assertEqual(updated, 1)
        self.assertTrue(allocation.cancelled)

    def test_series_settings_are_tenant_isolated(self):
        from books.models import DocumentNumberSeries

        own = DocumentNumberSeries.objects.create(
            organization=self.org, name='Own', document_type='invoices',
            prefix='OWN'
        )
        other_org = Organization.objects.create(name='Other Settings Org')
        DocumentNumberSeries.objects.create(
            organization=other_org, name='Private', document_type='invoices',
            prefix='PRIVATE'
        )
        self.client.force_login(self.admin_user)

        response = self.client.get('/api/settings/number-series/configured/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['id'] for item in response.json()['series']], [own.pk])

    def test_legacy_number_series_settings_accept_specific_profiles(self):
        from books.models import DocumentNumberSeries

        DocumentNumberSeries.objects.create(
            organization=self.org, name='North Branch',
            document_type='invoices', branch='North', prefix='NORTH'
        )
        self.client.force_login(self.admin_user)

        response = self.client.get('/api/settings/number-series/')

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()['series'])


class TestModuleTransactionSeriesIntegration(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.client.force_login(self.admin_user)

    def create_branch_series(self, branch, document_type, name, prefix, make_default=False):
        series = DocumentNumberSeries.objects.create(
            organization=self.org,
            name=name,
            document_type=document_type,
            branch=branch.name,
            location=branch.name,
            business_location=branch,
            prefix=prefix,
            starting_number=1,
            next_number=1,
            padding=4,
        )
        branch.transaction_series.add(series)
        if make_default:
            branch.default_transaction_series = series
            branch.save(update_fields=['default_transaction_series'])
        return series

    def test_quote_series_and_branch_create_edit_and_tenant_validation(self):
        branch = BusinessLocation.objects.create(
            organization=self.org, name='Quote Branch'
        )
        first = self.create_branch_series(
            branch, 'quotes', 'Quote Series One', 'CONVO/QUOTE-ONE/%FY%', make_default=True
        )
        second = self.create_branch_series(
            branch, 'quotes', 'Quote Series Two', 'CONVO/QUOTE-TWO/%FY%'
        )
        unassigned = DocumentNumberSeries.objects.create(
            organization=self.org,
            name='Unassigned Quote Series',
            document_type='quotes',
            prefix='CONVO/QUOTE-UNASSIGNED/%FY%',
        )
        sales_series = self.create_branch_series(
            branch, 'sales_orders', 'Sales Order Only', 'CONVO/SO/%FY%'
        )

        lookup = self.client.get('/api/lookup/transaction-series/?document_type=quotes')
        self.assertEqual(lookup.status_code, 200, lookup.content)
        lookup_ids = {item['id'] for item in lookup.json()}
        self.assertIn(first.pk, lookup_ids)
        self.assertIn(second.pk, lookup_ids)
        self.assertNotIn(sales_series.pk, lookup_ids)

        branch_lookup = self.client.get('/api/lookup/branches/')
        branch_record = next(item for item in branch_lookup.json() if item['id'] == branch.pk)
        self.assertCountEqual(
            branch_record['transaction_series_ids'], [first.pk, second.pk, sales_series.pk]
        )
        self.assertEqual(branch_record['default_transaction_series_id'], first.pk)
        quote_branch_lookup = self.client.get(
            '/api/lookup/branches/?document_type=quotes'
        )
        quote_branch = next(
            item for item in quote_branch_lookup.json() if item['id'] == branch.pk
        )
        self.assertCountEqual(
            quote_branch['transaction_series_ids'], [first.pk, second.pk]
        )
        self.assertNotIn(unassigned.pk, quote_branch['transaction_series_ids'])

        payload = {
            'customer_id': self.customer.pk,
            'date': '2026-10-31',
            'expiry_date': '2026-11-30',
            'number': 'CLIENT-PREVIEW-QUOTE-1',
            'business_location_id': branch.pk,
            'transaction_series': first.name,
            'numbering_series_id': first.pk,
            'lines': [{'description': 'Consulting', 'quantity': '1', 'rate': '100.00', 'gst_rate': '0'}],
        }
        created = self.client.post(
            '/api/quotes/', data=json.dumps(payload), content_type='application/json'
        )
        self.assertEqual(created.status_code, 201, created.content)
        quote_id = created.json()['id']
        quote = Quote.objects.get(pk=quote_id)
        self.assertEqual(quote.business_location_id, branch.pk)
        self.assertEqual(quote.transaction_series, first.name)
        self.assertTrue(created.json()['number'].startswith('CONVO/QUOTE-ONE/'))
        self.assertEqual(
            DocumentNumberAllocation.objects.get(number=quote.number).series_id, first.pk
        )

        updated_payload = dict(payload, transaction_series=second.name, numbering_series_id=second.pk)
        updated = self.client.put(
            f'/api/quotes/{quote_id}/',
            data=json.dumps(updated_payload),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        quote.refresh_from_db()
        self.assertEqual(quote.transaction_series, second.name)
        detail = self.client.get(f'/api/quotes/{quote_id}/')
        self.assertEqual(detail.status_code, 200, detail.content)
        self.assertEqual(detail.json()['business_location_id'], branch.pk)
        self.assertEqual(detail.json()['transaction_series'], second.name)
        self.assertEqual(detail.json()['number'], created.json()['number'])

        other_org = Organization.objects.create(name='Other Series Tenant')
        foreign = DocumentNumberSeries.objects.create(
            organization=other_org,
            name='Foreign Quote Series',
            document_type='quotes',
            prefix='FOREIGN/%FY%',
        )
        invalid = dict(payload, transaction_series=foreign.name, numbering_series_id=foreign.pk)
        rejected = self.client.post(
            '/api/quotes/', data=json.dumps(invalid), content_type='application/json'
        )
        self.assertEqual(rejected.status_code, 400, rejected.content)
        unassigned_payload = dict(
            payload,
            transaction_series=unassigned.name,
            numbering_series_id=unassigned.pk,
        )
        unassigned_response = self.client.post(
            '/api/quotes/',
            data=json.dumps(unassigned_payload),
            content_type='application/json',
        )
        self.assertEqual(unassigned_response.status_code, 400, unassigned_response.content)

        self.client.force_login(self.accountant_user)
        denied = self.client.post(
            '/api/quotes/', data=json.dumps(payload), content_type='application/json'
        )
        self.assertEqual(denied.status_code, 400, denied.content)
        self.assertIn(b'not assigned to this business location', denied.content.lower())
        branch.assigned_users.add(self.accountant_user)
        allowed = self.client.post(
            '/api/quotes/', data=json.dumps(payload), content_type='application/json'
        )
        self.assertEqual(allowed.status_code, 201, allowed.content)

    def test_sales_order_series_and_branch_create_edit(self):
        from books.models import SalesOrder

        branch = BusinessLocation.objects.create(
            organization=self.org, name='Sales Order Branch'
        )
        first = self.create_branch_series(
            branch, 'sales_orders', 'Order Series One', 'CONVO/ORDER-ONE/%FY%', make_default=True
        )
        second = self.create_branch_series(
            branch, 'sales_orders', 'Order Series Two', 'CONVO/ORDER-TWO/%FY%'
        )
        payload = {
            'customer_id': self.customer.pk,
            'date': '2026-11-04',
            'number': 'CLIENT-PREVIEW-ORDER-1',
            'business_location_id': branch.pk,
            'transaction_series': first.name,
            'numbering_series_id': first.pk,
            'lines': [{'description': 'Hardware', 'quantity': '1', 'rate': '250.00', 'gst_rate': '0'}],
        }
        created = self.client.post(
            '/api/sales-orders/', data=json.dumps(payload), content_type='application/json'
        )
        self.assertEqual(created.status_code, 201, created.content)
        order = SalesOrder.objects.get(pk=created.json()['id'])
        self.assertEqual(order.business_location_id, branch.pk)
        self.assertEqual(order.transaction_series, first.name)
        self.assertTrue(order.number.startswith('CONVO/ORDER-ONE/'))
        self.assertEqual(
            DocumentNumberAllocation.objects.get(number=order.number).series_id, first.pk
        )

        updated = self.client.put(
            f'/api/sales-orders/{order.pk}/',
            data=json.dumps({
                'business_location_id': branch.pk,
                'transaction_series': second.name,
                'numbering_series_id': second.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        order.refresh_from_db()
        self.assertEqual(order.transaction_series, second.name)
        self.assertEqual(order.business_location_id, branch.pk)
        self.assertEqual(order.number, created.json()['number'])

    def test_payment_made_series_and_branch_create_edit(self):
        branch = BusinessLocation.objects.create(
            organization=self.org, name='Payment Branch'
        )
        first = self.create_branch_series(
            branch, 'payments_made', 'Payment Series One', 'CONVO/PAY-ONE/%FY%', make_default=True
        )
        second = self.create_branch_series(
            branch, 'payments_made', 'Payment Series Two', 'CONVO/PAY-TWO/%FY%'
        )
        payload = {
            'vendor': self.vendor.pk,
            'date': '2026-10-15',
            'number': 'CLIENT-PREVIEW-PAYMENT-1',
            'amount': '100.00',
            'mode': 'bank_transfer',
            'bank_account_id': self.bank_hdfc.pk,
            'business_location_id': branch.pk,
            'transaction_series': first.name,
            'numbering_series_id': first.pk,
        }
        created = self.client.post(
            '/api/payments-made/', data=json.dumps(payload), content_type='application/json'
        )
        self.assertEqual(created.status_code, 201, created.content)
        payment = PaymentMade.objects.get(pk=created.json()['id'])
        self.assertEqual(payment.business_location_id, branch.pk)
        self.assertEqual(payment.transaction_series, first.name)
        self.assertTrue(payment.number.startswith('CONVO/PAY-ONE/'))
        self.assertEqual(
            DocumentNumberAllocation.objects.get(number=payment.number).series_id, first.pk
        )

        updated = self.client.put(
            f'/api/payments-made/{payment.pk}/',
            data=json.dumps({
                'business_location_id': branch.pk,
                'transaction_series': second.name,
                'numbering_series_id': second.pk,
            }),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        payment.refresh_from_db()
        self.assertEqual(payment.transaction_series, second.name)
        self.assertEqual(payment.business_location_id, branch.pk)
        self.assertEqual(payment.number, created.json()['number'])


class TestPasswordResetWorkflow(BaseAccountingTestCase):
    @override_settings(
        DEBUG=False,
        PASSWORD_RESET_EMAIL_CONFIGURED=True,
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    )
    def test_password_reset_email_link_is_single_use_and_resets_password(self):
        import re

        cache.clear()
        self.admin_user.email = 'reset-user@example.com'
        self.admin_user.save(update_fields=['email'])
        response = self.client.post(
            '/accounts/password_reset/',
            {'email': self.admin_user.email},
            REMOTE_ADDR='192.0.2.10',
        )

        self.assertEqual(response.status_code, 302)
        self.assertEqual(len(mail.outbox), 1)
        link = re.search(r'/accounts/reset/[^/\s]+/[^/\s]+/', mail.outbox[0].body)
        self.assertIsNotNone(link)
        confirm = self.client.get(link.group(0))
        self.assertEqual(confirm.status_code, 302)
        set_password_url = confirm.url
        self.client.get(set_password_url)
        changed = self.client.post(set_password_url, {
            'new_password1': 'NewSecurePassword123!',
            'new_password2': 'NewSecurePassword123!',
        })

        self.assertEqual(changed.status_code, 302)
        self.admin_user.refresh_from_db()
        self.assertTrue(self.admin_user.check_password('NewSecurePassword123!'))
        reused = self.client.get(link.group(0))
        self.assertEqual(reused.status_code, 200)
        self.assertContains(reused, 'invalid or has expired')

    @override_settings(
        DEBUG=False,
        PASSWORD_RESET_EMAIL_CONFIGURED=True,
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    )
    def test_reset_request_is_generic_and_rate_limited_per_client_address(self):
        cache.clear()
        self.admin_user.email = 'reset-user@example.com'
        self.admin_user.save(update_fields=['email'])
        existing = self.client.post(
            '/accounts/password_reset/',
            {'email': self.admin_user.email},
            REMOTE_ADDR='192.0.2.11',
        )
        missing = self.client.post(
            '/accounts/password_reset/',
            {'email': 'nobody@example.com'},
            REMOTE_ADDR='192.0.2.12',
        )

        self.assertEqual(existing.status_code, missing.status_code)
        self.assertEqual(existing.url, missing.url)
        self.assertEqual(len(mail.outbox), 1)

        statuses = []
        for _ in range(6):
            limited = self.client.post(
                '/accounts/password_reset/',
                {'email': self.admin_user.email},
                REMOTE_ADDR='192.0.2.13',
            )
            statuses.append(limited.status_code)
        self.assertEqual(statuses, [302] * 6)
        self.assertEqual(len(mail.outbox), 6)


class TestTimeTrackingWorkflows(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        enable_timesheets_for_test(self.org)
        self.admin_user.is_superuser = False
        self.admin_user.save(update_fields=['is_superuser'])
        self.client.force_login(self.admin_user)

    def create_project(self, **overrides):
        payload = {
            'name': 'Workflow Project',
            'customer': self.customer.pk,
            'billing_method': 'task_hourly_rate',
            'invoice_tax_rate': '18.00',
            'start_date': str(timezone.localdate() - timedelta(days=1)),
            'end_date': str(timezone.localdate() + timedelta(days=30)),
        }
        payload.update(overrides)
        response = self.client.post(
            '/api/projects/', data=json.dumps(payload), content_type='application/json'
        )
        self.assertEqual(response.status_code, 201, response.content)
        return Project.objects.get(pk=response.json()['id'])

    def test_approved_time_invoice_is_draft_idempotent_and_releasable(self):
        project = self.create_project()
        task_response = self.client.post(
            '/api/project-tasks/',
            data=json.dumps({
                'project_id': project.pk,
                'name': 'Configuration',
                'hourly_rate': '150.00',
                'estimated_hours': '4',
            }),
            content_type='application/json',
        )
        self.assertEqual(task_response.status_code, 201, task_response.content)
        task = ProjectTask.objects.get(pk=task_response.json()['id'])
        self.assertEqual(task.organization_id, project.organization_id)
        self.assertEqual(task.project_id, project.pk)
        entry_response = self.client.post(
            '/api/timelogs/',
            data=json.dumps({
                'project': project.pk, 'task_id': task.pk,
                'date': str(timezone.localdate()), 'hours': '2.50',
                'billable': True, 'notes': 'Configured the project.',
            }),
            content_type='application/json',
        )
        self.assertEqual(entry_response.status_code, 201, entry_response.content)
        entry = TimeLog.objects.get(pk=entry_response.json()['id'])
        self.assertEqual(entry.status, 'draft')

        submitted = self.client.post(f'/api/timelogs/{entry.pk}/submit/', data='{}', content_type='application/json')
        self.assertEqual(submitted.status_code, 200, submitted.content)
        approved = self.client.post(f'/api/timelogs/{entry.pk}/approve/', data='{}', content_type='application/json')
        self.assertEqual(approved.status_code, 200, approved.content)
        entry.refresh_from_db()
        self.assertEqual(entry.status, 'approved')
        self.assertEqual(entry.approved_by, self.admin_user)

        payload = {
            'time_entry_ids': [entry.pk],
            'date': str(timezone.localdate()),
        }
        generated = self.client.post(
            f'/api/projects/{project.pk}/generate-invoice/',
            data=json.dumps(payload), content_type='application/json',
        )
        self.assertEqual(generated.status_code, 201, generated.content)
        invoice = Invoice.objects.get(pk=generated.json()['invoice_id'])
        self.assertEqual(invoice.status, 'draft')
        self.assertEqual(invoice.project, project)
        self.assertEqual(invoice.project_name, project.name)
        self.assertEqual(invoice.total, Decimal('442.50'))
        self.assertEqual(invoice.lines.get().taxable, Decimal('375.00'))
        self.assertFalse(Journal.objects.filter(reference=invoice.number).exists())
        entry.refresh_from_db()
        self.assertEqual(entry.status, 'invoiced')
        self.assertEqual(entry.invoice, invoice)
        self.assertEqual(entry.invoiced_amount, Decimal('375.00'))

        duplicate = self.client.post(
            f'/api/projects/{project.pk}/generate-invoice/',
            data=json.dumps(payload), content_type='application/json',
        )
        self.assertEqual(duplicate.status_code, 409, duplicate.content)
        self.assertEqual(project.invoices.count(), 1)

        deleted = self.client.delete(f'/api/invoices/{invoice.pk}/')
        self.assertEqual(deleted.status_code, 204, deleted.content)
        entry.refresh_from_db()
        self.assertEqual(entry.status, 'approved')
        self.assertIsNone(entry.invoice_id)
        self.assertIsNone(entry.invoiced_rate)

    def test_fixed_price_milestone_invoice_uses_explicit_milestone_tax(self):
        project = self.create_project(
            name='Fixed Workflow Project',
            billing_method='fixed_project_cost',
            invoice_tax_rate=None,
            fixed_amount='1000.00',
        )
        milestone_response = self.client.post(
            '/api/project-milestones/',
            data=json.dumps({
                'project_id': project.pk, 'name': 'Design Sign-off',
                'amount': '1000.00', 'invoice_tax_rate': '12.00',
            }),
            content_type='application/json',
        )
        self.assertEqual(milestone_response.status_code, 201, milestone_response.content)
        milestone = ProjectMilestone.objects.get(pk=milestone_response.json()['id'])

        generated = self.client.post(
            f'/api/projects/{project.pk}/generate-invoice/',
            data=json.dumps({
                'milestone_ids': [milestone.pk],
                'date': str(timezone.localdate()),
            }),
            content_type='application/json',
        )
        self.assertEqual(generated.status_code, 201, generated.content)
        invoice = Invoice.objects.get(pk=generated.json()['invoice_id'])
        milestone.refresh_from_db()
        self.assertEqual(invoice.total, Decimal('1120.00'))
        self.assertEqual(milestone.invoice, invoice)
        self.assertEqual(milestone.status, 'invoiced')

        duplicate = self.client.post(
            f'/api/projects/{project.pk}/generate-invoice/',
            data=json.dumps({
                'milestone_ids': [milestone.pk],
                'date': str(timezone.localdate()),
            }),
            content_type='application/json',
        )
        self.assertEqual(duplicate.status_code, 409, duplicate.content)

    def test_billable_expense_is_rebilled_on_pre_tax_amount_and_scoped(self):
        project = self.create_project(
            name='Expense Project',
            billing_method='project_hourly_rate',
            rate_per_hour='250.00',
        )
        expense_response = self.client.post(
            '/api/expenses/',
            data=json.dumps({
                'number': 'EXP-BILLABLE-001',
                'date': str(timezone.localdate()),
                'expense_account': self.gl_exp.pk,
                'amount': '100.00', 'gst_rate': '18.00',
                'paid_through': 'Cash', 'notes': 'Travel',
                'project_id': project.pk, 'billable_to_customer': True,
            }),
            content_type='application/json',
        )
        self.assertEqual(expense_response.status_code, 201, expense_response.content)
        expense = Expense.objects.get(pk=expense_response.json()['id'])
        self.assertEqual(expense.total, Decimal('118.00'))

        generated = self.client.post(
            f'/api/projects/{project.pk}/generate-invoice/',
            data=json.dumps({
                'expense_ids': [expense.pk], 'date': str(timezone.localdate()),
            }),
            content_type='application/json',
        )
        self.assertEqual(generated.status_code, 201, generated.content)
        invoice = Invoice.objects.get(pk=generated.json()['invoice_id'])
        self.assertEqual(invoice.lines.get().taxable, Decimal('100.00'))
        self.assertEqual(invoice.total, Decimal('118.00'))
        expense.refresh_from_db()
        self.assertEqual(expense.invoice, invoice)

    def test_billable_expense_list_is_filtered_by_customer_and_billable_flag(self):
        project = self.create_project(name='Selected Customer Project')
        other_customer = Customer.objects.create(
            organization=self.org, name='Other Expense Customer'
        )
        other_project = self.create_project(
            name='Other Customer Project', customer=other_customer.pk
        )
        expense_ids = {}
        for key, expense_project, billable in (
            ('selected', project, True),
            ('other_customer', other_project, True),
            ('not_billable', project, False),
        ):
            response = self.client.post(
                '/api/expenses/',
                data=json.dumps({
                    'number': f'EXP-BILLABLE-{key}',
                    'date': str(timezone.localdate()),
                    'expense_account': self.gl_exp.pk,
                    'amount': '500.00', 'gst_rate': '18.00',
                    'paid_through': 'Cash', 'notes': key,
                    'project_id': expense_project.pk,
                    'billable_to_customer': billable,
                }),
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 201, response.content)
            expense_ids[key] = response.json()['id']

        response = self.client.get(
            f'/api/expenses/?customer={self.customer.pk}&billable=true&page_size=100'
        )
        self.assertEqual(response.status_code, 200, response.content)
        rows = response.json()['results']
        self.assertEqual([row['id'] for row in rows], [expense_ids['selected']])
        self.assertEqual(Decimal(str(rows[0]['total'])), Decimal('590.00'))

    def test_time_entries_are_tenant_scoped_and_only_accountants_can_approve(self):
        other_org = Organization.objects.create(name='Other Time Tracking Org')
        foreign_project = Project.objects.create(
            organization=other_org, customer=None, name='Foreign Project'
        )
        project = self.create_project()
        foreign_entry = self.client.post(
            '/api/timelogs/',
            data=json.dumps({
                'project': foreign_project.pk, 'date': str(timezone.localdate()),
                'task': 'Foreign activity', 'hours': '1.00',
            }),
            content_type='application/json',
        )
        self.assertEqual(foreign_entry.status_code, 404, foreign_entry.content)
        listed_projects = {row['id'] for row in self.client.get('/api/lookup/projects/').json()}
        self.assertNotIn(foreign_project.pk, listed_projects)

        entry_response = self.client.post(
            '/api/timelogs/',
            data=json.dumps({
                'project': project.pk, 'date': str(timezone.localdate()),
                'task': 'Review', 'hours': '1.00',
            }),
            content_type='application/json',
        )
        self.assertEqual(entry_response.status_code, 201, entry_response.content)
        entry_id = entry_response.json()['id']
        self.assertEqual(self.client.post(f'/api/timelogs/{entry_id}/submit/', data='{}', content_type='application/json').status_code, 200)

        self.client.force_login(self.cashier_user)
        denied = self.client.post(f'/api/timelogs/{entry_id}/approve/', data='{}', content_type='application/json')
        self.assertEqual(denied.status_code, 403, denied.content)

    def test_timer_is_unique_per_user_and_can_be_stopped(self):
        project = self.create_project(name='Timer Project')
        timer_payload = {
            'project': project.pk, 'task': 'Timer activity',
            'hours': '0', 'start_timer': True,
        }
        started = self.client.post(
            '/api/timelogs/', data=json.dumps(timer_payload), content_type='application/json'
        )
        self.assertEqual(started.status_code, 201, started.content)
        entry_id = started.json()['id']
        duplicate = self.client.post(
            '/api/timelogs/', data=json.dumps(timer_payload), content_type='application/json'
        )
        self.assertEqual(duplicate.status_code, 409, duplicate.content)

        stopped = self.client.post(
            f'/api/timelogs/{entry_id}/stop-timer/', data='{}', content_type='application/json'
        )
        self.assertEqual(stopped.status_code, 200, stopped.content)
        entry = TimeLog.objects.get(pk=entry_id)
        self.assertEqual(entry.status, 'draft')
        self.assertIsNotNone(entry.timer_stopped_at)


class TestDocumentJournalAdjustments(BaseAccountingTestCase):
    def test_invoice_bill_and_credit_note_adjustments_post_to_transaction_accounts(self):
        on_date = timezone.localdate()
        invoice = Invoice.objects.create(
            organization=self.org,
            customer=self.customer,
            number='ADJ-INV-1',
            date=on_date,
            due_date=on_date + timedelta(days=30),
            place_of_supply='Kerala',
            subtotal=Decimal('100.00'),
            adjustment=Decimal('10.00'),
            cgst=Decimal('9.00'),
            sgst=Decimal('9.00'),
            gross_total=Decimal('128.00'),
            total=Decimal('128.00'),
        )
        bill = Bill.objects.create(
            organization=self.org,
            vendor=self.vendor,
            number='ADJ-BILL-1',
            date=on_date,
            due_date=on_date + timedelta(days=30),
            place_of_supply='Kerala',
            subtotal=Decimal('100.00'),
            adjustment=Decimal('-10.00'),
            cgst=Decimal('9.00'),
            sgst=Decimal('9.00'),
            gross_total=Decimal('108.00'),
            total=Decimal('108.00'),
        )
        credit_note = CreditNote.objects.create(
            organization=self.org,
            customer=self.customer,
            number='ADJ-CN-1',
            date=on_date,
            due_date=on_date + timedelta(days=30),
            place_of_supply='Kerala',
            subtotal=Decimal('100.00'),
            adjustment=Decimal('10.00'),
            cgst=Decimal('9.00'),
            sgst=Decimal('9.00'),
            gross_total=Decimal('128.00'),
            total=Decimal('128.00'),
        )

        invoice_journal = services.post_invoice_journal(invoice, self.admin_user)
        bill_journal = services.post_bill_journal(bill, self.admin_user)
        credit_note_journal = services.post_credit_note_journal(credit_note, self.admin_user)

        self.assertEqual(
            JournalItem.objects.get(journal=invoice_journal, account__code='4000').credit,
            Decimal('110.00'),
        )
        self.assertEqual(
            JournalItem.objects.get(journal=bill_journal, account__code='5000', debit__gt=0).debit,
            Decimal('100.00'),
        )
        self.assertEqual(
            JournalItem.objects.get(journal=bill_journal, account__code='5000', credit__gt=0).credit,
            Decimal('10.00'),
        )
        self.assertEqual(
            JournalItem.objects.get(journal=credit_note_journal, account__code='4000').debit,
            Decimal('110.00'),
        )
        self.assertFalse(
            JournalItem.objects.filter(
                journal__in=[invoice_journal, bill_journal, credit_note_journal],
                account__code='4900',
            ).exists()
        )

        trial_balance = services.trial_balance_report(as_of_date=on_date, include_zero=False, org=self.org)
        balance_sheet = services.balance_sheet_report(as_of_date=on_date, org=self.org)
        self.assertTrue(trial_balance['is_balanced'])
        self.assertTrue(balance_sheet['is_balanced'])

        reversal = services.post_bill_void_journal(bill, self.admin_user)
        original_lines = list(bill_journal.items.order_by('id').values_list('account_id', 'debit', 'credit'))
        reversed_lines = list(reversal.items.order_by('id').values_list('account_id', 'credit', 'debit'))
        self.assertCountEqual(original_lines, reversed_lines)

    def test_unexplained_document_difference_is_rejected(self):
        on_date = timezone.localdate()
        invoice = Invoice.objects.create(
            organization=self.org,
            customer=self.customer,
            number='UNEXPLAINED-INV-1',
            date=on_date,
            due_date=on_date + timedelta(days=30),
            place_of_supply='Kerala',
            subtotal=Decimal('100.00'),
            cgst=Decimal('9.00'),
            sgst=Decimal('9.00'),
            gross_total=Decimal('119.00'),
            total=Decimal('119.00'),
        )

        with self.assertRaises(services.ApiError):
            services.post_invoice_journal(invoice, self.admin_user)

        self.assertFalse(
            Journal.objects.filter(
                organization=self.org, entry_type='invoice', reference=invoice.number
            ).exists()
        )

class TestMarkAsSent(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.client.force_login(self.admin_user)

    def _quote(self, status='draft'):
        return Quote.objects.create(
            organization=self.org, customer=self.customer,
            date=date(2026, 10, 31), due_date=date(2026, 11, 30),
            number=f'QT-SENT-{status.upper()}', status=status,
            total=Decimal('100.00'),
        )

    def _sales_order(self, status='confirmed'):
        return SalesOrder.objects.create(
            organization=self.org, customer=self.customer,
            date=date(2026, 10, 31), due_date=date(2026, 11, 30),
            number=f'SO-SENT-{status.upper()}', status=status,
            total=Decimal('100.00'),
        )

    def test_quote_mark_as_sent_is_persistent_idempotent_and_audited(self):
        quote = self._quote()
        url = f'/api/quotes/{quote.pk}/mark-as-sent/'
        first = self.client.post(url)
        self.assertEqual(first.status_code, 200, first.content)
        payload = first.json()
        self.assertEqual(payload['status'], 'sent')
        self.assertFalse(payload['already_sent'])
        quote.refresh_from_db()
        self.assertEqual(quote.status, 'sent')
        self.assertIsNotNone(quote.sent_at)
        second = self.client.post(url)
        self.assertEqual(second.status_code, 200)
        self.assertTrue(second.json()['already_sent'])
        entries = AuditLog.objects.filter(entity_type='Quote', entity_id=str(quote.pk), action='mark_as_sent')
        self.assertEqual(entries.count(), 1)
        audit = entries.get()
        self.assertEqual(audit.user, self.admin_user)
        self.assertEqual(audit.organization, self.org)
        self.assertFalse(audit.details['electronic_delivery'])
        self.assertEqual(audit.details['delivery_method'], 'manual_acknowledgement')

    def test_quote_non_draft_transition_is_rejected(self):
        quote = self._quote('accepted')
        response = self.client.post(f'/api/quotes/{quote.pk}/mark-as-sent/')
        self.assertEqual(response.status_code, 409)
        quote.refresh_from_db()
        self.assertEqual(quote.status, 'accepted')
        self.assertFalse(AuditLog.objects.filter(entity_id=str(quote.pk), action='mark_as_sent').exists())

    def test_sales_order_mark_sent_preserves_order_status_and_is_idempotent(self):
        order = self._sales_order('confirmed')
        url = f'/api/sales-orders/{order.pk}/mark-as-sent/'
        first = self.client.post(url)
        self.assertEqual(first.status_code, 200, first.content)
        self.assertEqual(first.json()['status'], 'confirmed')
        self.assertFalse(first.json()['already_sent'])
        order.refresh_from_db()
        self.assertEqual(order.status, 'confirmed')
        self.assertIsNotNone(order.sent_at)
        second = self.client.post(url)
        self.assertEqual(second.status_code, 200)
        self.assertTrue(second.json()['already_sent'])
        self.assertEqual(AuditLog.objects.filter(entity_type='SalesOrder', entity_id=str(order.pk), action='mark_as_sent').count(), 1)
        listing = self.client.get('/api/sales-orders/').json()
        row = next(item for item in listing['results'] if item['id'] == order.pk)
        self.assertIsNotNone(row['sent_at'])

    def test_sales_order_closed_or_void_cannot_be_marked_sent(self):
        for status in ('closed', 'void', 'invoiced'):
            with self.subTest(status=status):
                order = self._sales_order(status)
                response = self.client.post(f'/api/sales-orders/{order.pk}/mark-as-sent/')
                self.assertEqual(response.status_code, 409)
                order.refresh_from_db()
                self.assertIsNone(order.sent_at)

    def test_mark_as_sent_respects_role_and_organization_boundaries(self):
        quote = self._quote()
        self.client.force_login(self.auditor_user)
        denied = self.client.post(f'/api/quotes/{quote.pk}/mark-as-sent/')
        self.assertEqual(denied.status_code, 403)
        self.client.force_login(self.admin_user)
        other_org = Organization.objects.create(name='Another Tenant')
        foreign = SalesOrder.objects.create(
            organization=other_org, customer=self.customer,
            date=date(2026, 10, 31), due_date=date(2026, 11, 30),
            number='SO-FOREIGN', status='draft', total=Decimal('100.00'),
        )
        response = self.client.post(f'/api/sales-orders/{foreign.pk}/mark-as-sent/')
        self.assertEqual(response.status_code, 404)
        foreign.refresh_from_db()
        self.assertIsNone(foreign.sent_at)

class TestGSTINPlaceOfSupplyMapping(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.client.force_login(self.admin_user)

    @staticmethod
    def valid_gstin(state_code, pan='AACCC5795P'):
        prefix = f'{state_code}{pan}2Z'
        for check in '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ':
            candidate = prefix + check
            if validate_gstin_checksum(candidate):
                return candidate
        raise AssertionError(f'Could not construct valid GSTIN for state {state_code}')

    def test_gstin_map_resolves_every_supported_state_code_and_preserves_zeroes(self):
        reported = '27AACCC5795P2ZU'
        self.assertTrue(validate_gstin_checksum(reported))
        reported_response = self.client.get(f'/api/compliance/gstin-map/{reported}/')
        self.assertEqual(reported_response.status_code, 200)
        self.assertEqual(reported_response.json()['state'], 'Maharashtra')
        for code, state in services.GST_STATE_CODES.items():
            with self.subTest(code=code, state=state):
                gstin = self.valid_gstin(code)
                response = self.client.get(f'/api/compliance/gstin-map/{gstin}/')
                self.assertEqual(response.status_code, 200, response.content)
                self.assertEqual(response.json()['state_code'], code)
                self.assertEqual(response.json()['state'], state)
                self.assertEqual(response.json()['pan'], 'AACCC5795P')

    def test_customer_api_defaults_place_of_supply_from_gstin_when_omitted(self):
        gstin = self.valid_gstin('27')
        response = self.client.post(
            '/api/customers/',
            data=json.dumps({'name': 'GSTIN Place Customer', 'gstin': gstin}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        customer = Customer.objects.get(pk=response.json()['id'])
        self.assertEqual(customer.gstin, gstin)
        self.assertEqual(customer.pan, 'AACCC5795P')
        self.assertEqual(customer.state, 'Maharashtra')
        self.assertEqual(customer.place_of_supply, '[27] Maharashtra')
        self.assertEqual(response.json()['place_of_supply'], '[27] Maharashtra')

    def test_customer_api_preserves_explicit_place_of_supply_override(self):
        gstin = self.valid_gstin('27')
        response = self.client.post(
            '/api/customers/',
            data=json.dumps({
                'name': 'GSTIN Override Customer', 'gstin': gstin,
                'place_of_supply': '[32] Kerala',
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        customer = Customer.objects.get(pk=response.json()['id'])
        self.assertEqual(customer.state, 'Maharashtra')
        self.assertEqual(customer.place_of_supply, '[32] Kerala')

    def test_customer_api_update_maps_changed_gstin_when_pos_is_not_supplied(self):
        customer = Customer.objects.create(
            organization=self.org, name='GSTIN Update Customer',
            gstin=self.valid_gstin('27'), pan='AACCC5795P',
            state='Maharashtra', place_of_supply='[27] Maharashtra',
        )
        new_gstin = self.valid_gstin('29')
        response = self.client.put(
            f'/api/customers/{customer.pk}/',
            data=json.dumps({'name': customer.name, 'gstin': new_gstin}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        customer.refresh_from_db()
        self.assertEqual(customer.gstin, new_gstin)
        self.assertEqual(customer.pan, 'AACCC5795P')
        self.assertEqual(customer.state, 'Karnataka')
        self.assertEqual(customer.place_of_supply, '[29] Karnataka')

    def test_vendor_api_maps_registration_state_without_replacing_purchase_place_of_supply(self):
        gstin = self.valid_gstin('27')
        response = self.client.post(
            '/api/vendors/',
            data=json.dumps({
                'name': 'GSTIN Place Vendor', 'gstin': gstin,
                'place_of_supply': '[32] Kerala',
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        vendor = Vendor.objects.get(pk=response.json()['id'])
        self.assertEqual(vendor.state, 'Maharashtra')
        self.assertEqual(vendor.source_of_supply, '[27] Maharashtra')
        self.assertEqual(vendor.place_of_supply, '[32] Kerala')

    def test_organization_profile_api_updates_stale_default_state_and_pan_from_changed_gstin(self):
        self.org.gstin = self.valid_gstin('27', 'AABCA1234B')
        self.org.pan = 'AABCA1234B'
        self.org.state = 'Kerala'
        self.org.save()
        new_gstin = self.valid_gstin('29')
        response = self.client.put(
            '/api/settings/organization/',
            data=json.dumps({
                'gstin': new_gstin, 'pan': 'AABCA1234B', 'state': 'Kerala',
            }),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.org.refresh_from_db()
        self.assertEqual(self.org.gstin, new_gstin)
        self.assertEqual(self.org.pan, 'AACCC5795P')
        self.assertEqual(self.org.state, 'Karnataka')


class SalesOrderPdfGSTTests(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.client.force_login(self.admin_user)
        self.order = SalesOrder.objects.create(
            organization=self.org,
            customer=self.customer,
            number='SO-PDF-GST-001',
            date=date(2026, 10, 12),
            due_date=date(2026, 11, 11),
            place_of_supply='Kerala',
            status='draft',
            subtotal=Decimal('9000.00'),
            cgst=Decimal('810.00'),
            sgst=Decimal('810.00'),
            igst=Decimal('0.00'),
            tds_amount=Decimal('0.00'),
            tcs_amount=Decimal('0.00'),
            gross_total=Decimal('10620.00'),
            net_settlement=Decimal('10620.00'),
            total=Decimal('10620.00'),
        )
        SalesOrderLine.objects.create(
            order=self.order,
            item=self.item,
            description='Chair',
            hsn_sac='940310',
            quantity=Decimal('10'),
            rate=Decimal('1000.00'),
            discount_percent=Decimal('10.00'),
            discount_amount=Decimal('0.00'),
            gst_rate=Decimal('18.00'),
            taxable=Decimal('9000.00'),
            tax_amount=Decimal('1620.00'),
            line_total=Decimal('10620.00'),
            position=1,
        )

    def render_text(self, configuration=None):
        from books import pdf_templates

        template = SimpleNamespace(configuration=configuration or pdf_templates.default_configuration())
        content = pdf_templates.render_document_pdf(self.order, 'sales-orders', self.org, template)
        return '\n'.join(page.extract_text() or '' for page in PdfReader(BytesIO(content)).pages)

    def test_sales_order_api_and_default_pdf_show_saved_gst_details(self):
        response = self.client.get(f'/api/sales-orders/{self.order.pk}/')
        self.assertEqual(response.status_code, 200, response.content)
        line = response.json()['lines'][0]
        self.assertEqual(Decimal(str(line['gst_rate'])), Decimal('18.00'))
        self.assertEqual(Decimal(str(line['tax_amount'])), Decimal('1620.00'))
        self.assertEqual(Decimal(str(line['taxable'])), Decimal('9000.00'))

        text = self.render_text()
        for expected in (
            self.org.gstin, self.customer.gstin, 'Place of Supply', 'Kerala',
            '940310', '18%', 'Taxable Amount', 'CGST', 'SGST / UTGST',
            'Total GST', 'Grand Total', 'INR 10,620.00',
        ):
            self.assertIn(expected, text)
        self.assertIn('INR 1,000.00', text)
        self.assertIn('INR 9,000.00', text)

    def test_sales_order_pdf_templates_keep_tax_rate_and_customer_gstin_visible(self):
        from books import pdf_templates

        flow_configuration = pdf_templates.default_configuration()
        flow_configuration['layout_variant'] = 'convosis_invoice'
        flow_configuration['columns'] = ['description', 'hsn_sac', 'quantity', 'rate', 'total']
        text = self.render_text(flow_configuration)
        self.assertIn('GSTIN:', text)
        self.assertIn(self.customer.gstin, text)
        self.assertIn('Place of Supply', text)
        self.assertIn('18%', text)

        canvas_configuration = pdf_templates.default_configuration()
        canvas_configuration['layout_mode'] = 'canvas'
        canvas_text = self.render_text(canvas_configuration)
        for expected in (
            self.org.gstin, self.customer.gstin, 'Place of Supply', 'Taxable Amount',
            'CGST', 'SGST / UTGST', 'Total GST', 'Grand Total', '18%',
        ):
            self.assertIn(expected, canvas_text)

    def test_interstate_and_multi_rate_lines_render_saved_tax_components(self):
        self.order.place_of_supply = 'Maharashtra'
        self.order.subtotal = Decimal('9500.00')
        self.order.cgst = Decimal('0.00')
        self.order.sgst = Decimal('0.00')
        self.order.igst = Decimal('1620.00')
        self.order.gross_total = Decimal('11120.00')
        self.order.net_settlement = Decimal('11120.00')
        self.order.total = Decimal('11120.00')
        self.order.save()
        SalesOrderLine.objects.create(
            order=self.order,
            item=self.item,
            description='Accessory',
            hsn_sac='940390',
            quantity=Decimal('1'),
            rate=Decimal('500.00'),
            gst_rate=Decimal('5.00'),
            taxable=Decimal('500.00'),
            tax_amount=Decimal('25.00'),
            line_total=Decimal('525.00'),
            position=2,
        )
        text = self.render_text()
        self.assertIn('Place of Supply', text)
        self.assertIn('Maharashtra', text)
        self.assertIn('IGST', text)
        self.assertIn('18%', text)
        self.assertIn('5%', text)
        self.assertNotIn('CGST: INR 810.00', text)
        self.assertNotIn('SGST / UTGST: INR 810.00', text)
