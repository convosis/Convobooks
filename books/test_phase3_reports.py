import json
import io
from datetime import timedelta
from decimal import Decimal
import openpyxl
from pathlib import Path

from django.contrib.auth.models import User
from django.core import mail
from django.test import TestCase, override_settings
from django.utils import timezone

from books import services
from books.models import (
    Account,
    BankAccount,
    BankReconciliation,
    Bill,
    CreditNote,
    Customer,
    Expense,
    Invoice,
    InvoiceLine,
    Item,
    Journal,
    JournalItem,
    Organization,
    PaymentReceived,
    Project,
    TimeLog,
    UserProfile,
    Vendor,
)


class Phase3ReportsTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='phase3-admin', password='testpassword123')
        self.org = Organization.objects.create(name='Phase Three Ltd', company_id='PHASE3')
        self.other_org = Organization.objects.create(name='Other Ltd', company_id='OTHER3')
        UserProfile.objects.create(user=self.user, organization=self.org, role=UserProfile.ADMIN)
        self.client.force_login(self.user)

        self.customer = Customer.objects.create(
            organization=self.org,
            name='Report Customer',
            email='customer@example.com',
            opening_balance=Decimal('100.00'),
            opening_balance_type='debit',
        )
        self.other_customer = Customer.objects.create(
            organization=self.other_org,
            name='Other Customer',
            opening_balance=Decimal('999.00'),
            opening_balance_type='debit',
        )
        self.vendor = Vendor.objects.create(organization=self.org, name='Report Vendor')
        self.item = Item.objects.create(
            organization=self.org,
            name='Report Item',
            sku='REPORT-1',
            item_type='goods',
            purchase_price=Decimal('40.00'),
            selling_price=Decimal('100.00'),
        )
        self.project = Project.objects.create(
            organization=self.org,
            name='Report Project',
            customer=self.customer,
            budget_hours=Decimal('10.00'),
        )
        today = timezone.localdate()
        self.invoice = Invoice.objects.create(
            organization=self.org,
            customer=self.customer,
            project=self.project,
            number='INV-P3-1',
            date=today,
            due_date=today + timedelta(days=30),
            place_of_supply='Kerala',
            status='sent',
            subtotal=Decimal('100.00'),
            total=Decimal('100.00'),
        )
        InvoiceLine.objects.create(
            invoice=self.invoice,
            item=self.item,
            description='Report line',
            quantity=Decimal('2.000'),
            rate=Decimal('50.00'),
            taxable=Decimal('100.00'),
            tax_amount=Decimal('0.00'),
            line_total=Decimal('100.00'),
        )
        self.payment = PaymentReceived.objects.create(
            organization=self.org,
            customer=self.customer,
            number='RCV-P3-1',
            date=today,
            amount=Decimal('30.00'),
            status='paid',
        )
        self.credit = CreditNote.objects.create(
            organization=self.org,
            customer=self.customer,
            number='CN-P3-1',
            date=today,
            due_date=today,
            place_of_supply='Kerala',
            status='open',
            subtotal=Decimal('10.00'),
            total=Decimal('10.00'),
        )

        account = Account.objects.create(
            organization=self.org,
            code='1001',
            name='Cash',
            account_type='asset',
        )
        journal = Journal.objects.create(
            organization=self.org,
            number='JRN-P3-1',
            date=today,
            entry_type='manual',
        )
        JournalItem.objects.create(journal=journal, account=account, debit=Decimal('100.00'))
        JournalItem.objects.create(journal=journal, account=account, credit=Decimal('100.00'))

        self.expense_account = Account.objects.create(
            organization=self.org,
            code='5001',
            name='Office Expense',
            account_type='expense',
        )
        Expense.objects.create(
            organization=self.org,
            number='EXP-P3-1',
            date=today,
            expense_account=self.expense_account,
            vendor=self.vendor,
            project=self.project,
            amount=Decimal('25.00'),
            tax_amount=Decimal('0.00'),
            total=Decimal('25.00'),
        )
        TimeLog.objects.create(
            organization=self.org,
            project=self.project,
            user=self.user,
            date=today,
            hours=Decimal('4.00'),
            task='Report testing',
            billable=True,
            status='approved',
        )

    def test_customer_statement_and_balances_are_tenant_scoped(self):
        statement = services.customer_statement_report(
            self.customer.pk,
            timezone.localdate(),
            timezone.localdate(),
            org=self.org,
        )
        self.assertEqual(statement['opening_balance'], Decimal('100.00'))
        self.assertEqual(statement['closing_balance'], Decimal('160.00'))
        self.assertTrue(any(row['number'] == 'INV-P3-1' for row in statement['results']))

        response = self.client.get(
            f'/api/reports/customer-balances/?start={timezone.localdate()}&end={timezone.localdate()}'
        )
        self.assertEqual(response.status_code, 200)
        customers = {row['customer']: row for row in response.json()['results']}
        self.assertIn('Report Customer', customers)
        self.assertNotIn('Other Customer', customers)

    def test_account_transaction_and_day_book_totals(self):
        today = timezone.localdate()
        response = self.client.get(
            f'/api/reports/account-transactions/?start={today}&end={today}&page_size=100'
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data['total_debit'], '100.00')
        self.assertEqual(data['total_credit'], '100.00')

        day_response = self.client.get(
            f'/api/reports/day-book/?start={today}&end={today}'
        )
        self.assertEqual(day_response.status_code, 200)
        day_data = day_response.json()
        self.assertEqual(day_data['total_debit'], '100.00')
        self.assertTrue(day_data['results'][0]['balanced'])

    def test_expense_project_timesheet_and_profit_reports(self):
        today = timezone.localdate()
        params = f'?start={today}&end={today}'
        self.assertEqual(self.client.get('/api/reports/expense-report/' + params).status_code, 200)
        self.assertEqual(self.client.get('/api/reports/project-report/' + params).status_code, 200)
        self.assertEqual(self.client.get('/api/reports/timesheet-report/' + params).status_code, 200)

        profit = self.client.get('/api/reports/profit-by-item/' + params)
        self.assertEqual(profit.status_code, 200)
        row = profit.json()['results'][0]
        self.assertEqual(row['quantity'], '2.000')
        self.assertEqual(row['sales'], '100.00')
        self.assertEqual(row['cost'], '80.00')
        self.assertEqual(row['profit'], '20.00')

    @override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
    def test_customer_statement_email(self):
        today = timezone.localdate()
        response = self.client.post(
            f'/api/reports/customer-statement/email/?start={today}&end={today}',
            data='{"customer": %d}' % self.customer.pk,
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['customer@example.com'])
        self.assertEqual(
            {attachment[2] for attachment in mail.outbox[0].attachments},
            {'application/pdf', 'text/csv'},
        )

    def test_bank_reconciliation_and_csv_export(self):
        today = timezone.localdate()
        bank = BankAccount.objects.create(
            organization=self.org,
            name='Report Bank',
            account_number='********1234',
            bank_name='Test Bank',
        )
        BankReconciliation.objects.create(
            organization=self.org,
            bank_account=bank,
            reconciliation_number='RECON-P3-1',
            statement_date=today,
            statement_ending_balance=Decimal('500.00'),
            book_balance=Decimal('500.00'),
            cleared_balance=Decimal('500.00'),
            difference=Decimal('0.00'),
            cleared_count=1,
            status='completed',
        )
        response = self.client.get(
            f'/api/reports/bank-reconciliation/?start={today}&end={today}&bank_account={bank.pk}'
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['count'], 1)

        export = self.client.get(
            f'/api/reports/day-book/?start={today}&end={today}&export=csv'
        )
        self.assertEqual(export.status_code, 200)
        self.assertIn('text/csv', export['Content-Type'])

        xlsx_export = self.client.get(
            f'/api/reports/day-book/?start={today}&end={today}&export=xlsx'
        )
        self.assertEqual(xlsx_export.status_code, 200)
        self.assertIn('spreadsheetml', xlsx_export['Content-Type'])

        pdf_export = self.client.get(
            f'/api/reports/day-book/?start={today}&end={today}&export=pdf'
        )
        self.assertEqual(pdf_export.status_code, 200)
        self.assertEqual(pdf_export['Content-Type'], 'application/pdf')

    def test_financial_statement_report_shapes_and_period_totals(self):
        today = timezone.localdate()
        sales = Account.objects.create(
            organization=self.org, code='4101', name='Consulting Revenue',
            account_type='income', sub_type='operating_revenue',
        )
        other_income = Account.objects.create(
            organization=self.org, code='4901', name='Interest Income',
            account_type='income', sub_type='other_income',
        )
        cogs = Account.objects.create(
            organization=self.org, code='5011', name='Direct Costs',
            account_type='expense', sub_type='cogs',
        )
        salary = Account.objects.create(
            organization=self.org, code='6101', name='Staff Cost',
            account_type='expense', sub_type='employee_benefits',
        )
        bank = Account.objects.create(
            organization=self.org, code='1011', name='Operating Bank',
            account_type='asset', sub_type='bank',
        )
        journal = Journal.objects.create(
            organization=self.org, number='JRN-STATEMENT-1', date=today,
            entry_type='manual',
        )
        for account, debit, credit in (
            (bank, '1000.00', '0.00'),
            (sales, '0.00', '1000.00'),
            (bank, '50.00', '0.00'),
            (other_income, '0.00', '50.00'),
            (cogs, '400.00', '0.00'),
            (salary, '200.00', '0.00'),
            (bank, '0.00', '600.00'),
        ):
            JournalItem.objects.create(
                journal=journal, account=account,
                debit=Decimal(debit), credit=Decimal(credit),
            )

        report = services.profit_and_loss_report(today, today, org=self.org)
        self.assertEqual(report['total_revenue_from_operations'], Decimal('1000.00'))
        self.assertEqual(report['total_other_income'], Decimal('50.00'))
        self.assertEqual(report['total_cogs'], Decimal('400.00'))
        self.assertEqual(report['profit_before_tax'], Decimal('450.00'))
        self.assertEqual(report['profit_after_tax'], Decimal('450.00'))
        self.assertEqual(report['categorized_expenses']['employee_benefits'][0]['amount'], Decimal('200.00'))
        self.assertEqual(report['income_accounts'], report['income'])
        self.assertEqual(report['expense_accounts'], report['operating_expenses'])
        self.assertTrue(report['cogs_rows'])

        trial_balance = services.trial_balance_report(today, include_zero=False, org=self.org)
        sales_row = next(row for row in trial_balance['accounts'] if row['id'] == sales.pk)
        self.assertEqual(sales_row['account_group'], 'Revenue')
        self.assertEqual(trial_balance['total_debit'], trial_balance['total_credit'])

        balance_sheet = services.balance_sheet_report(today, org=self.org)
        self.assertEqual(balance_sheet['total_assets'], balance_sheet['total_liabilities_and_equity'])
        for row in balance_sheet['assets'] + balance_sheet['liabilities'] + balance_sheet['equity']:
            self.assertEqual(row['balance'], row['amount'])

    def test_financial_statement_exports_and_reconciliation(self):
        today = timezone.localdate()
        for endpoint in ('trial-balance', 'profit-loss', 'balance-sheet'):
            response = self.client.get(f'/api/reports/{endpoint}/?export=xlsx&as_of={today}')
            self.assertEqual(response.status_code, 200)
            self.assertIn('spreadsheetml', response['Content-Type'])

            csv_response = self.client.get(f'/api/reports/{endpoint}/?export=csv&as_of={today}')
            self.assertEqual(csv_response.status_code, 200)
            self.assertIn('text/csv', csv_response['Content-Type'])

        trial = services.trial_balance_report(today, org=self.org)
        pnl = services.profit_and_loss_report(today, today, org=self.org)
        balance = services.balance_sheet_report(today, org=self.org)
        self.assertTrue(trial['is_balanced'])
        self.assertTrue(balance['is_balanced'])
        self.assertEqual(pnl['profit_after_tax'], pnl['net_profit'])

    def test_exact_financial_statement_excel_exports(self):
        today = timezone.localdate()
        complete = self.client.get(
            f'/api/reports/financial-statements/export/?complete=1&as_of={today}'
        )
        self.assertEqual(complete.status_code, 200, complete.content)
        workbook = openpyxl.load_workbook(io.BytesIO(complete.content), data_only=False)
        self.assertEqual(workbook.sheetnames, [
            'Trial Balance',
            'Profit & Loss',
            'Balance Sheet',
            'P&L (Horizontal)',
            'Balance Sheet (Horizontal)',
        ])
        self.assertEqual(workbook['Trial Balance']['A1'].value, self.org.name)

        for report, sheet_name in (
            ('trial-balance', 'Trial Balance'),
            ('profit-loss', 'Profit & Loss'),
            ('balance-sheet', 'Balance Sheet'),
            ('pnl-horizontal', 'P&L (Horizontal)'),
            ('balance-sheet-horizontal', 'Balance Sheet (Horizontal)'),
        ):
            response = self.client.get(
                f'/api/reports/financial-statements/export/?complete=0&report={report}&as_of={today}'
            )
            self.assertEqual(response.status_code, 200, response.content)
            individual = openpyxl.load_workbook(io.BytesIO(response.content), data_only=False)
            self.assertEqual(individual.sheetnames, [sheet_name])
            for sheet in individual.worksheets:
                for row in sheet.iter_rows():
                    for cell in row:
                        if isinstance(cell.value, str) and cell.value.startswith('='):
                            self.assertNotIn('!', cell.value)

    def test_reports_center_independent_scroll_layout_is_mirrored(self):
        project_root = Path(__file__).resolve().parent.parent
        js_paths = (
            project_root / 'books' / 'static' / 'books' / 'js' / 'pages.js',
            project_root / 'frontend' / 'js' / 'pages.js',
        )
        css_paths = (
            project_root / 'books' / 'static' / 'books' / 'css' / 'app.css',
            project_root / 'frontend' / 'css' / 'app.css',
        )
        for js_path in js_paths:
            content = js_path.read_text(encoding='utf-8')
            self.assertIn('reports-center-page', content)
            self.assertIn('reports-navigation-scroll', content)
            self.assertIn('reports-list-scroll', content)
            self.assertIn('reports-list-heading', content)
            self.assertIn('APP.reportsCenterState', content)
        for css_path in css_paths:
            content = css_path.read_text(encoding='utf-8')
            self.assertIn('overscroll-behavior-y: contain', content)
            self.assertIn('position: sticky', content)
            self.assertIn('.reports-navigation-scroll', content)
            self.assertIn('.reports-list-scroll', content)

    def test_report_catalog_visibility_persists_without_disabling_report_api(self):
        catalog = self.client.get('/api/reports/catalog/')
        self.assertEqual(catalog.status_code, 200)
        visible_keys = {report['key'] for report in catalog.json()['reports']}
        self.assertIn('profit-loss', visible_keys)

        setting = self.client.patch(
            '/api/settings/enterprise/preferences/generalModules/',
            data=json.dumps({'values': {'enableReportProfitLoss': False}}),
            content_type='application/json',
        )
        self.assertEqual(setting.status_code, 200, setting.content)
        catalog = self.client.get('/api/reports/catalog/')
        self.assertNotIn(
            'profit-loss',
            {report['key'] for report in catalog.json()['reports']},
        )
        settings = self.client.get('/api/settings/enterprise/preferences/generalModules/')
        self.assertFalse(settings.json()['values']['enableReportProfitLoss'])
        self.assertEqual(
            self.client.get('/api/reports/profit-loss/').status_code,
            200,
            'Visibility preferences must not disable existing report APIs.',
        )
