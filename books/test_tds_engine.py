import json
from datetime import date
from decimal import Decimal
from django.test import TestCase, Client
from django.contrib.auth import get_user_model
from django.utils import timezone
from books.models import (
    Organization, Customer, Vendor, Item, BankAccount, Account,
    Invoice, InvoiceLine, JournalItem, Quote, QuoteLine, SalesOrder, SalesOrderLine,
    Bill, BillLine, PurchaseOrder, PurchaseOrderLine, CreditNote, CreditNoteLine,
    VendorCredit, VendorCreditLine, RetainerInvoice, RetainerInvoiceLine, RecurringInvoice,
    PaymentReceived, ReceivedAllocation, UserProfile, DirectTaxRuleSet
)
from books.calc import compute, q2, tcs_section_is_applicable
from books.cleaning import ApiError
from books.api import _validate_exclusive_direct_tax_selection
from books import services

User = get_user_model()

class TdsEngineCalculationTestCase(TestCase):
    def test_tcs_206c_1h_effective_date_boundary(self):
        self.assertTrue(tcs_section_is_applicable('206C(1H)', date(2025, 3, 31)))
        self.assertFalse(tcs_section_is_applicable('206C(1H)', date(2025, 4, 1)))
        self.assertTrue(tcs_section_is_applicable('206C(1)', date(2025, 4, 1)))

    def test_line_level_tds_calculation(self):
        """Test compute function with line-level TDS."""
        lines = [
            {'quantity': Decimal('2'), 'rate': Decimal('1000.00'), 'discount_percent': Decimal('0'), 'gst_rate': Decimal('18'),
             'tds_applicable': True, 'tds_rate': Decimal('10.00'), 'position': 1},
            {'quantity': Decimal('1'), 'rate': Decimal('500.00'), 'discount_percent': Decimal('10'), 'gst_rate': Decimal('5'),
             'tds_applicable': True, 'tds_rate': Decimal('2.00'), 'position': 2},
            {'quantity': Decimal('3'), 'rate': Decimal('100.00'), 'discount_percent': Decimal('0'), 'gst_rate': Decimal('0'),
             'tds_applicable': False, 'tds_rate': Decimal('0.00'), 'position': 3},
        ]
        # Line 1: taxable = 2000.00, GST 18% = 360.00, TDS 10% on 2000 = 200.00
        # Line 2: gross = 500, discount 10% = 50, taxable = 450.00, GST 5% = 22.50, TDS 2% on 450 = 9.00
        # Line 3: taxable = 300.00, GST 0% = 0, TDS = 0
        # Subtotal = 2750.00
        # GST = 382.50
        # Total line TDS = 209.00
        # Total = 2750.00 + 382.50 - 209.00 = 2923.50
        comp, tot = compute(lines, intra=True, is_tax_inclusive=False, tds_mode='line')
        self.assertEqual(tot['tds_mode'], 'line')
        self.assertEqual(tot['subtotal'], Decimal('2750.00'))
        self.assertEqual(tot['tds_amount'], Decimal('209.00'))
        self.assertEqual(comp[0]['tds_amount'], Decimal('200.00'))
        self.assertEqual(comp[1]['tds_amount'], Decimal('9.00'))
        self.assertEqual(comp[2]['tds_amount'], Decimal('0.00'))
        self.assertEqual(tot['total'], Decimal('2923.50'))

    def test_transaction_level_tds_calculation(self):
        """Test compute function with transaction-level TDS."""
        lines = [
            {'quantity': Decimal('2'), 'rate': Decimal('1000.00'), 'discount_percent': Decimal('0'), 'gst_rate': Decimal('18'),
             'tds_applicable': True, 'tds_rate': Decimal('10.00'), 'position': 1},
            {'quantity': Decimal('1'), 'rate': Decimal('500.00'), 'discount_percent': Decimal('0'), 'gst_rate': Decimal('18'),
             'tds_applicable': True, 'tds_rate': Decimal('10.00'), 'position': 2},
        ]
        # Subtotal = 2500.00, GST 18% = 450.00
        # Transaction TDS 2% on 2500.00 = 50.00
        # Line TDS MUST be ignored/zeroed in transaction mode
        comp, tot = compute(lines, intra=True, is_tax_inclusive=False, tds_mode='transaction', tds_tax_rate=Decimal('2.00'))
        self.assertEqual(tot['tds_mode'], 'transaction')
        self.assertEqual(tot['tds_tax_rate'], Decimal('2.00'))
        self.assertEqual(tot['subtotal'], Decimal('2500.00'))
        self.assertEqual(tot['tds_amount'], Decimal('50.00'))
        self.assertEqual(comp[0]['tds_amount'], Decimal('0.00'))
        self.assertEqual(comp[1]['tds_amount'], Decimal('0.00'))
        self.assertEqual(tot['total'], Decimal('2900.00'))

    def test_mode_none_zeroes_tds(self):
        """Test compute function with tds_mode='none'."""
        lines = [
            {'quantity': Decimal('1'), 'rate': Decimal('1000.00'), 'discount_percent': Decimal('0'), 'gst_rate': Decimal('18'),
             'tds_applicable': True, 'tds_rate': Decimal('10.00'), 'position': 1},
        ]
        comp, tot = compute(lines, intra=True, is_tax_inclusive=False, tds_mode='none', tds_tax_rate=Decimal('5.00'))
        self.assertEqual(tot['tds_mode'], 'none')
        self.assertEqual(tot['tds_amount'], Decimal('0.00'))
        self.assertEqual(comp[0]['tds_amount'], Decimal('0.00'))
        self.assertEqual(tot['total'], Decimal('1180.00'))

    def test_explicitly_disabled_line_keeps_configuration_without_deducting(self):
        lines = [{
            'quantity': Decimal('1'), 'rate': Decimal('1000.00'),
            'discount_percent': Decimal('0'), 'gst_rate': Decimal('18'),
            'tds_applicable': False, 'tds_rate': Decimal('10.00'),
            'tds_section': '194J', 'position': 1,
        }]

        comp, totals = compute(lines, intra=True, tds_mode='line')

        self.assertFalse(comp[0]['tds_applicable'])
        self.assertEqual(comp[0]['tds_rate'], Decimal('10.00'))
        self.assertEqual(comp[0]['tds_section'], '194J')
        self.assertEqual(comp[0]['tds_amount'], Decimal('0.00'))
        self.assertEqual(totals['tds_amount'], Decimal('0.00'))

    def test_tds_and_tcs_modes_are_independent(self):
        line = {
            'quantity': Decimal('1'), 'rate': Decimal('1000.00'),
            'discount_percent': Decimal('0'), 'gst_rate': Decimal('18'),
            'tds_applicable': True, 'tds_rate': Decimal('2.00'),
            'tds_section': '194J', 'tcs_applicable': True,
            'tcs_rate': Decimal('1.00'), 'tcs_section': '206C(1)',
        }
        expected_tds = {'none': Decimal('0.00'), 'line': Decimal('20.00'), 'transaction': Decimal('100.00')}
        expected_tcs = {'none': Decimal('0.00'), 'line': Decimal('10.00'), 'transaction': Decimal('20.00')}

        for tds_mode, tcs_mode in (
            (tds_mode, tcs_mode)
            for tds_mode in expected_tds
            for tcs_mode in expected_tcs
        ):
            _, totals = compute(
                [line], intra=True, tds_mode=tds_mode,
                tds_tax_rate=Decimal('10.00'), tds_section='194J',
                tcs_mode=tcs_mode, tcs_rate=Decimal('2.00'),
                tcs_section='206C(1)',
            )
            self.assertEqual(totals['tds_amount'], expected_tds[tds_mode])
            self.assertEqual(totals['tcs_amount'], expected_tcs[tcs_mode])
            self.assertEqual(totals['gross_total'], Decimal('1180.00') + expected_tcs[tcs_mode])
            self.assertEqual(totals['net_settlement'], totals['gross_total'] - expected_tds[tds_mode])

    def test_line_tcs_can_use_gst_inclusive_taxable_base(self):
        line = {
            'quantity': Decimal('1'), 'rate': Decimal('118.00'),
            'discount_percent': Decimal('0'), 'gst_rate': Decimal('18'),
            'tcs_applicable': True, 'tcs_rate': Decimal('1.00'),
            'tcs_section': '206C(1)', 'tcs_includes_gst': True,
        }

        calculated, totals = compute(
            [line], intra=True, is_tax_inclusive=True, tcs_mode='line'
        )

        self.assertEqual(calculated[0]['taxable'], Decimal('100.00'))
        self.assertEqual(calculated[0]['tcs_taxable_base'], Decimal('118.00'))
        self.assertEqual(calculated[0]['tcs_amount'], Decimal('1.18'))
        self.assertEqual(totals['tcs_amount'], Decimal('1.18'))
        self.assertEqual(totals['gross_total'], Decimal('119.18'))

    def test_legacy_transaction_tcs_rate_remains_supported(self):
        _, totals = compute(
            [{'quantity': Decimal('1'), 'rate': Decimal('1000'), 'gst_rate': Decimal('18')}],
            intra=True,
            tcs_rate=Decimal('0.1'),
        )

        self.assertEqual(totals['tcs_mode'], 'transaction')
        self.assertEqual(totals['tcs_amount'], Decimal('1.00'))


class TdsTransactionApiIntegrationTestCase(TestCase):
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username='tds_tester', email='tds_tester@example.com', password='password123'
        )
        self.client.force_login(self.user)
        self.org = Organization.get()
        self.org.state = 'Kerala'
        self.org.save()
        profile, _ = UserProfile.objects.get_or_create(
            user=self.user,
            defaults={'organization': self.org, 'role': UserProfile.ADMIN},
        )
        profile.organization = self.org
        profile.save(update_fields=['organization'])

        self.customer = Customer.objects.create(
            name='Test TDS Customer', email='cust@test.test', state='Kerala', organization=self.org
        )
        self.vendor = Vendor.objects.create(
            name='Test TDS Vendor', email='vend@test.test', state='Kerala',
            gstin='32BAAAA0000A1ZA', gst_treatment='business_regular', organization=self.org
        )
        self.item = Item.objects.create(
            name='Tech Consulting', selling_price=Decimal('5000.00'), purchase_price=Decimal('3000.00'),
            gst_rate=Decimal('18.00'), organization=self.org
        )

    def test_tax_settings_expose_machine_readable_tds_rates(self):
        response = self.client.get('/api/settings/taxes/')

        self.assertEqual(response.status_code, 200, response.content)
        sections = {section['section']: section for section in response.json()['tds_sections']}
        self.assertEqual(sections['194C']['rates'], [1, 2])
        self.assertEqual(sections['194Q']['rates'], [0.1])
        self.assertEqual(sections['194C']['verification_status'], 'pending')
        self.assertFalse(response.json()['direct_tax_rule_status']['automatic_posting_enabled'])
        self.assertNotIn(
            '206C(1H)',
            {section['section'] for section in response.json()['tcs_sections']},
        )
        self.assertEqual(
            response.json()['legacy_tcs_sections'][0]['verification_status'],
            'pending',
        )
        self.assertTrue(response.json()['legacy_tcs_sections'][0]['review_only'])

    def test_direct_tax_registry_is_pending_and_organization_scoped(self):
        response = self.client.get('/api/settings/direct-tax-rules/')

        self.assertEqual(response.status_code, 200, response.content)
        first_rule_set = response.json()['rule_sets'][0]
        self.assertEqual(first_rule_set['status'], DirectTaxRuleSet.STATUS_PENDING)
        self.assertFalse(first_rule_set['automatic_posting_enabled'])
        self.assertTrue(first_rule_set['rules'])

        other_org = Organization.objects.create(name='Other Direct Tax Organization')
        profile = UserProfile.objects.get(user=self.user)
        profile.organization = other_org
        profile.save(update_fields=['organization'])

        other_response = self.client.get('/api/settings/direct-tax-rules/')

        self.assertEqual(other_response.status_code, 200, other_response.content)
        other_rule_sets = other_response.json()['rule_sets']
        self.assertEqual(len(other_rule_sets), 1)
        self.assertNotEqual(other_rule_sets[0]['id'], first_rule_set['id'])
        self.assertEqual(
            DirectTaxRuleSet.objects.filter(organization=other_org).count(),
            1,
        )
        self.assertEqual(
            DirectTaxRuleSet.objects.filter(organization=self.org).count(),
            1,
        )

    def test_direct_tax_type_requires_mutually_exclusive_modes(self):
        with self.assertRaises(ApiError):
            _validate_exclusive_direct_tax_selection(
                {'direct_tax_type': 'tds'}, 'transaction', 'line'
            )

        with self.assertRaises(ApiError):
            _validate_exclusive_direct_tax_selection(
                {'direct_tax_type': 'none'}, 'transaction', 'none'
            )

        _validate_exclusive_direct_tax_selection(
            {'direct_tax_type': 'tcs'}, 'none', 'transaction'
        )
        _validate_exclusive_direct_tax_selection(
            {'tds_mode': 'transaction', 'tcs_mode': 'line'},
            'transaction',
            'line',
        )

    def test_invoice_rejects_dual_tax_with_unified_selection(self):
        response = self.client.post(
            '/api/invoices/',
            data=json.dumps({
                'customer': self.customer.id,
                'date': str(timezone.localdate()),
                'due_date': str(timezone.localdate()),
                'place_of_supply': 'Kerala',
                'direct_tax_type': 'tds',
                'tds_mode': 'transaction',
                'tds_tax_rate': '2',
                'tcs_mode': 'transaction',
                'tcs_rate': '1',
                'lines': [{
                    'item': self.item.id,
                    'description': 'Consulting',
                    'quantity': 1,
                    'rate': '5000.00',
                    'gst_rate': '18.00',
                }],
            }),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 400, response.content)
        self.assertIn(b'TDS and TCS cannot be enabled together', response.content)

    def test_quote_none_selection_keeps_legacy_tax_type_compatible(self):
        response = self.client.post(
            '/api/quotes/',
            data=json.dumps({
                'customer': self.customer.id,
                'date': str(timezone.localdate()),
                'place_of_supply': 'Kerala',
                'tax_type': 'tds',
                'direct_tax_type': 'none',
                'tds_mode': 'none',
                'tcs_mode': 'none',
                'tds_tcs_tax': 0,
                'lines': [{
                    'item': self.item.id,
                    'description': 'Consulting',
                    'quantity': 1,
                    'rate': '5000.00',
                    'gst_rate': '18.00',
                }],
            }),
            content_type='application/json',
        )

        self.assertIn(response.status_code, (200, 201), response.content)
        quote = Quote.objects.get(pk=response.json()['id'])
        self.assertEqual(quote.tax_type, 'tds')
        self.assertEqual(quote.tds_mode, 'none')
    def test_obsolete_goods_tcs_is_rejected_by_event_date(self):
        base_payload = {
            'customer': self.customer.id,
            'due_date': '2025-03-31',
            'place_of_supply': 'Kerala',
            'tcs_mode': 'transaction',
            'tcs_rate': '0.1',
            'tcs_section': '206C(1H)',
            'lines': [{
                'item': self.item.id,
                'description': 'Goods',
                'quantity': 1,
                'rate': '5000.00',
                'gst_rate': '18.00',
            }],
        }
        historical_payload = {**base_payload, 'date': '2025-03-31'}
        historical = self.client.post(
            '/api/invoices/', data=json.dumps(historical_payload), content_type='application/json'
        )
        self.assertIn(historical.status_code, (200, 201), historical.content)

        current_payload = {**base_payload, 'date': '2025-04-01', 'due_date': '2025-04-01'}
        current = self.client.post(
            '/api/invoices/', data=json.dumps(current_payload), content_type='application/json'
        )
        self.assertEqual(current.status_code, 400, current.content)
        self.assertIn(b'206C(1H)', current.content)

        line_payload = {
            **base_payload,
            'date': '2025-04-01',
            'due_date': '2025-04-01',
            'tcs_mode': 'line',
            'tcs_rate': '0',
            'tcs_section': '',
            'lines': [{
                **base_payload['lines'][0],
                'tcs_applicable': True,
                'tcs_rate': '0.1',
                'tcs_section': '206C(1H)',
            }],
        }
        line_response = self.client.post(
            '/api/invoices/', data=json.dumps(line_payload), content_type='application/json'
        )
        self.assertEqual(line_response.status_code, 400, line_response.content)
        self.assertIn(b'206C(1H)', line_response.content)

    def test_invoice_journal_keeps_estimated_tds_out_of_receivable_ledger(self):
        payload = {
            'customer': self.customer.id,
            'date': str(timezone.localdate()),
            'due_date': str(timezone.localdate()),
            'place_of_supply': 'Kerala',
            'tds_mode': 'line',
            'lines': [{
                'item': self.item.id,
                'description': 'Consulting',
                'quantity': 1,
                'rate': '10000.00',
                'gst_rate': '18.00',
                'tds_applicable': True,
                'tds_rate': '10.00',
                'tds_section': '194J',
            }],
        }
        response = self.client.post(
            '/api/invoices/', data=json.dumps(payload), content_type='application/json'
        )
        self.assertIn(response.status_code, (200, 201), response.content)
        invoice = Invoice.objects.get(pk=response.json()['id'])
        self.assertEqual(invoice.total, Decimal('10800.00'))
        self.assertEqual(invoice.gross_total, Decimal('11800.00'))
        self.assertEqual(invoice.balance_due, Decimal('11800.00'))

        journal = services.post_invoice_journal(invoice, self.user)
        items = list(JournalItem.objects.filter(journal=journal).select_related('account'))
        self.assertEqual(
            sum((item.debit for item in items if item.account.code == '1200'), Decimal('0.00')),
            Decimal('11800.00'),
        )
        self.assertFalse(any(item.account.code == '1210' for item in items))
        self.assertEqual(
            sum((item.debit for item in items), Decimal('0.00')),
            sum((item.credit for item in items), Decimal('0.00')),
        )

    def test_partial_invoice_withholding_keeps_gross_receivable_outstanding(self):
        today = timezone.localdate()
        invoice = Invoice.objects.create(
            organization=self.org,
            customer=self.customer,
            number='INV-TDS-PARTIAL',
            date=today,
            due_date=today,
            place_of_supply='Kerala',
            status='sent',
            subtotal=Decimal('10000.00'),
            cgst=Decimal('900.00'),
            sgst=Decimal('900.00'),
            total=Decimal('10800.00'),
            gross_total=Decimal('11800.00'),
        )
        payment = PaymentReceived.objects.create(
            organization=self.org,
            customer=self.customer,
            number='RCV-TDS-PARTIAL',
            date=today,
            amount=Decimal('9800.00'),
            tds_amount=Decimal('1000.00'),
            payment_type=PaymentReceived.INVOICE_PAYMENT,
        )
        ReceivedAllocation.objects.create(
            payment=payment, invoice=invoice, amount=Decimal('10800.00')
        )

        statement = services.customer_statement_report(
            self.customer.pk, today, today, org=self.org
        )
        invoice_row = next(row for row in statement['results'] if row['type'] == 'Invoice')
        payment_row = next(row for row in statement['results'] if row['type'] == 'Payment')

        invoice.refresh_from_db()
        self.assertEqual(invoice.status, 'partial')
        self.assertEqual(invoice.balance_due, Decimal('1000.00'))
        self.assertEqual(invoice_row['debit'], Decimal('11800.00'))
        self.assertEqual(payment_row['credit'], Decimal('10800.00'))
        self.assertEqual(statement['closing_balance'], Decimal('1000.00'))

    def test_credit_note_with_unverified_direct_tax_cannot_be_posted(self):
        credit_note = CreditNote.objects.create(
            organization=self.org,
            customer=self.customer,
            number='CN-TDS-UNVERIFIED',
            date=timezone.localdate(),
            due_date=timezone.localdate(),
            place_of_supply='Kerala',
            subtotal=Decimal('100.00'),
            total=Decimal('100.00'),
            tds_amount=Decimal('1.00'),
        )

        with self.assertRaises(ApiError):
            services.post_credit_note_journal(credit_note, self.user)

        self.assertFalse(
            JournalItem.objects.filter(journal__reference=credit_note.number).exists()
        )

    def test_unverified_tcs_and_vendor_tds_cannot_be_posted(self):
        invoice_response = self.client.post(
            '/api/invoices/',
            data=json.dumps({
                'customer': self.customer.id,
                'date': str(timezone.localdate()),
                'due_date': str(timezone.localdate()),
                'place_of_supply': 'Kerala',
                'tcs_mode': 'transaction',
                'tcs_rate': '0.1',
                'tcs_section': '206C(1)',
                'lines': [{
                    'item': self.item.id,
                    'description': 'Goods',
                    'quantity': 1,
                    'rate': '5000.00',
                    'gst_rate': '18.00',
                }],
            }),
            content_type='application/json',
        )
        invoice = Invoice.objects.get(pk=invoice_response.json()['id'])
        with self.assertRaises(ApiError):
            services.send_invoice(invoice, self.user)

        bill_response = self.client.post(
            '/api/bills/',
            data=json.dumps({
                'number': 'SUP-TDS-001',
                'vendor': self.vendor.id,
                'date': str(timezone.localdate()),
                'due_date': str(timezone.localdate()),
                'place_of_supply': 'Kerala',
                'tds_mode': 'transaction',
                'tds_tax_rate': '2',
                'tds_section': '194C',
                'lines': [{
                    'item': self.item.id,
                    'description': 'Contract work',
                    'quantity': 1,
                    'rate': '5000.00',
                    'gst_rate': '18.00',
                }],
            }),
            content_type='application/json',
        )
        bill = Bill.objects.get(pk=bill_response.json()['id'])
        with self.assertRaises(ApiError):
            services.approve_bill(bill, self.user)

    def test_sales_invoice_line_tds_persistence(self):
        payload = {
            'customer': self.customer.id,
            'date': str(timezone.localdate()),
            'due_date': str(timezone.localdate()),
            'place_of_supply': 'Kerala',
            'tds_mode': 'line',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Consulting',
                    'quantity': 2,
                    'rate': '5000.00',
                    'gst_rate': '18.00',
                    'tds_applicable': True,
                    'tds_rate': '10.00',
                    'tds_section': '194J'
                }
            ]
        }
        res = self.client.post('/api/invoices/', data=json.dumps(payload), content_type='application/json')
        self.assertIn(res.status_code, (200, 201), res.content)
        inv_id = res.json()['id']
        inv = Invoice.objects.get(pk=inv_id)
        self.assertEqual(inv.tds_mode, 'line')
        self.assertEqual(inv.tds_amount, Decimal('1000.00')) # 10% of 10000
        self.assertEqual(inv.subtotal, Decimal('10000.00'))
        # Total = 10000 + 1800 GST - 1000 TDS = 10800
        self.assertEqual(inv.total, Decimal('10800.00'))

        line = inv.lines.first()
        self.assertTrue(line.tds_applicable)
        self.assertEqual(line.tds_rate, Decimal('10.00'))
        self.assertEqual(line.tds_amount, Decimal('1000.00'))

        # Fetch detail API
        dres = self.client.get(f'/api/invoices/{inv_id}/')
        self.assertEqual(dres.status_code, 200)
        ddata = dres.json()
        self.assertEqual(ddata['tds_mode'], 'line')
        self.assertEqual(Decimal(str(ddata['tds_amount'])), Decimal('1000.00'))
        self.assertEqual(Decimal(str(ddata['lines'][0]['tds_rate'])), Decimal('10.00'))
        self.assertEqual(Decimal(str(ddata['lines'][0]['tds_amount'])), Decimal('1000.00'))

    def test_invoice_persists_independent_tcs_lines_and_net_settlement(self):
        payload = {
            'customer': self.customer.id,
            'date': str(timezone.localdate()),
            'due_date': str(timezone.localdate()),
            'place_of_supply': 'Kerala',
            'tds_mode': 'transaction',
            'tds_tax_rate': '2.00',
            'tds_section': '194C',
            'tcs_mode': 'line',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Line one',
                    'quantity': 1,
                    'rate': '5000.00',
                    'gst_rate': '18.00',
                    'tcs_applicable': True,
                    'tcs_rate': '1.00',
                    'tcs_section': '206C(1)'
                },
                {
                    'item': self.item.id,
                    'description': 'Line two',
                    'quantity': 1,
                    'rate': '5000.00',
                    'gst_rate': '18.00',
                    'tcs_applicable': True,
                    'tcs_rate': '2.00',
                    'tcs_section': '206C(1G)'
                }
            ]
        }

        response = self.client.post(
            '/api/invoices/', data=json.dumps(payload), content_type='application/json'
        )
        self.assertIn(response.status_code, (200, 201), response.content)
        invoice = Invoice.objects.get(pk=response.json()['id'])

        self.assertEqual(invoice.tds_amount, Decimal('200.00'))
        self.assertEqual(invoice.tcs_mode, 'line')
        self.assertEqual(invoice.tcs_amount, Decimal('150.00'))
        self.assertEqual(invoice.gross_total, Decimal('11950.00'))
        self.assertEqual(invoice.net_settlement, Decimal('11750.00'))
        self.assertEqual(invoice.total, invoice.net_settlement)
        self.assertEqual(
            list(invoice.lines.order_by('position').values_list('tcs_amount', flat=True)),
            [Decimal('50.00'), Decimal('100.00')],
        )

    def test_disabled_invoice_line_preserves_tds_selection_without_deduction(self):
        payload = {
            'customer': self.customer.id,
            'date': str(timezone.localdate()),
            'due_date': str(timezone.localdate()),
            'place_of_supply': 'Kerala',
            'tds_mode': 'line',
            'lines': [{
                'item': self.item.id,
                'description': 'Non-eligible item',
                'quantity': 1,
                'rate': '1000.00',
                'gst_rate': '18.00',
                'tds_applicable': False,
                'tds_rate': '10.00',
                'tds_section': '194J',
            }],
        }

        response = self.client.post(
            '/api/invoices/', data=json.dumps(payload), content_type='application/json'
        )

        self.assertIn(response.status_code, (200, 201), response.content)
        invoice = Invoice.objects.get(pk=response.json()['id'])
        line = invoice.lines.get()
        self.assertFalse(line.tds_applicable)
        self.assertEqual(line.tds_rate, Decimal('10.00'))
        self.assertEqual(line.tds_section, '194J')
        self.assertEqual(line.tds_amount, Decimal('0.00'))
        self.assertEqual(invoice.tds_amount, Decimal('0.00'))

    def test_recurring_invoice_preserves_line_tds_when_generating_invoice(self):
        scheduled = timezone.localdate()
        profile = RecurringInvoice.objects.create(
            organization=self.org,
            customer=self.customer,
            profile_name='TDS Recurring Profile',
            start_date=scheduled,
            next_date=scheduled,
            never_ends=True,
            lines_data={
                'tds_mode': 'line',
                'lines': [{
                    'description': 'Professional services',
                    'quantity': 1,
                    'rate': '1000.00',
                    'gst_rate': '18.00',
                    'tds_applicable': True,
                    'tds_rate': '10.00',
                    'tds_section': '194J',
                }],
            },
        )

        invoice = services.generate_invoice_from_recurring_profile(
            profile, scheduled_date=scheduled, user=self.user
        )

        self.assertEqual(invoice.tds_mode, 'line')
        self.assertEqual(invoice.tds_amount, Decimal('100.00'))
        generated_line = invoice.lines.get()
        self.assertTrue(generated_line.tds_applicable)
        self.assertEqual(generated_line.tds_rate, Decimal('10.00'))
        self.assertEqual(generated_line.tds_section, '194J')
        self.assertEqual(generated_line.tds_amount, Decimal('100.00'))

    def test_recurring_invoice_api_persists_tds_profile_settings(self):
        scheduled = timezone.localdate()
        payload = {
            'customer': self.customer.id,
            'profile_name': 'API TDS Recurring Profile',
            'frequency': 'monthly',
            'repeat_every': 1,
            'start_date': str(scheduled),
            'next_date': str(scheduled),
            'never_ends': True,
            'status': 'active',
            'total': '1080.00',
            'tds_mode': 'line',
            'lines': [{
                'description': 'Professional services',
                'quantity': 1,
                'rate': '1000.00',
                'gst_rate': '18.00',
                'tds_applicable': True,
                'tds_rate': '10.00',
                'tds_section': '194J',
            }],
        }

        response = self.client.post(
            '/api/recurring-invoices/', data=json.dumps(payload), content_type='application/json'
        )

        self.assertIn(response.status_code, (200, 201), response.content)
        profile_id = response.json()['id']
        detail = self.client.get(f'/api/recurring-invoices/{profile_id}/')
        self.assertEqual(detail.status_code, 200, detail.content)
        profile_data = detail.json()
        self.assertEqual(profile_data['tds_mode'], 'line')
        self.assertEqual(Decimal(str(profile_data['lines'][0]['tds_rate'])), Decimal('10.00'))

        invoice = services.generate_invoice_from_recurring_profile(
            RecurringInvoice.objects.get(pk=profile_id),
            scheduled_date=scheduled,
            user=self.user,
        )
        self.assertEqual(invoice.tds_amount, Decimal('100.00'))
        self.assertEqual(invoice.lines.get().tds_section, '194J')

    def test_purchase_bill_transaction_tds_persistence(self):
        payload = {
            'number': 'SUP-TDS-PERSIST-001',
            'vendor': self.vendor.id,
            'date': str(timezone.localdate()),
            'due_date': str(timezone.localdate()),
            'place_of_supply': 'Kerala',
            'tds_mode': 'transaction',
            'tds_tax_rate': '2.00',
            'tds_section': '194C',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Contract Work',
                    'quantity': 10,
                    'rate': '1000.00',
                    'gst_rate': '18.00',
                }
            ]
        }
        res = self.client.post('/api/bills/', data=json.dumps(payload), content_type='application/json')
        self.assertIn(res.status_code, (200, 201), res.content)
        bill_id = res.json()['id']
        bill = Bill.objects.get(pk=bill_id)
        self.assertEqual(bill.tds_mode, 'transaction')
        self.assertEqual(bill.tds_tax_rate, Decimal('2.00'))
        self.assertEqual(bill.tds_amount, Decimal('200.00')) # 2% of 10000
        self.assertEqual(bill.total, Decimal('11600.00')) # 10000 + 1800 - 200

        # Detail check
        dres = self.client.get(f'/api/bills/{bill_id}/')
        self.assertEqual(dres.status_code, 200)
        ddata = dres.json()
        self.assertEqual(ddata['tds_mode'], 'transaction')
        self.assertEqual(Decimal(str(ddata['tds_tax_rate'])), Decimal('2.00'))
        self.assertEqual(Decimal(str(ddata['tds_amount'])), Decimal('200.00'))

    def test_switching_modes_on_update(self):
        """Test switching from Line-Level to Transaction-Level TDS."""
        payload = {
            'customer': self.customer.id,
            'date': str(timezone.localdate()),
            'due_date': str(timezone.localdate()),
            'place_of_supply': 'Kerala',
            'tds_mode': 'line',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Consulting',
                    'quantity': 1,
                    'rate': '10000.00',
                    'gst_rate': '18.00',
                    'tds_applicable': True,
                    'tds_rate': '10.00',
                }
            ]
        }
        res = self.client.post('/api/invoices/', data=json.dumps(payload), content_type='application/json')
        inv_id = res.json()['id']
        inv = Invoice.objects.get(pk=inv_id)
        self.assertEqual(inv.tds_amount, Decimal('1000.00'))

        # Switch to transaction mode (2%)
        update_payload = {
            'customer': self.customer.id,
            'date': str(timezone.localdate()),
            'due_date': str(timezone.localdate()),
            'place_of_supply': 'Kerala',
            'tds_mode': 'transaction',
            'tds_tax_rate': '2.00',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Consulting',
                    'quantity': 1,
                    'rate': '10000.00',
                    'gst_rate': '18.00',
                    'tds_applicable': True,
                    'tds_rate': '10.00', # Old line rate must be ignored because mode is transaction
                }
            ]
        }
        ures = self.client.put(f'/api/invoices/{inv_id}/', data=json.dumps(update_payload), content_type='application/json')
        self.assertIn(ures.status_code, (200, 204), ures.content)
        inv.refresh_from_db()
        self.assertEqual(inv.tds_mode, 'transaction')
        self.assertEqual(inv.tds_amount, Decimal('200.00')) # 2% of 10000, NOT 1200.00
        line = inv.lines.first()
        self.assertEqual(line.tds_amount, Decimal('0.00'))
        self.assertEqual(inv.total, Decimal('11600.00'))

    def test_sales_order_line_and_transaction_tds(self):
        """Test Sales Order line TDS and transaction TDS."""
        payload = {
            'customer': self.customer.id,
            'date': str(timezone.localdate()),
            'place_of_supply': 'Kerala',
            'tds_mode': 'line',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Consulting SO',
                    'quantity': 2,
                    'rate': '5000.00',
                    'gst_rate': '18.00',
                    'tds_applicable': True,
                    'tds_rate': '10.00'
                }
            ]
        }
        res = self.client.post('/api/sales-orders/', data=json.dumps(payload), content_type='application/json')
        self.assertIn(res.status_code, (200, 201), res.content)
        so_id = res.json()['id']
        so = SalesOrder.objects.get(pk=so_id)
        self.assertEqual(so.tds_mode, 'line')
        self.assertEqual(so.tds_amount, Decimal('1000.00'))
        self.assertEqual(so.total, Decimal('10800.00'))

    def test_purchase_order_to_bill_conversion_tds_propagation(self):
        """Test PO conversion to Bill propagates TDS mode and amounts."""
        payload = {
            'vendor': self.vendor.id,
            'date': str(timezone.localdate()),
            'place_of_supply': 'Kerala',
            'tds_mode': 'transaction',
            'tds_tax_rate': '2.00',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'PO Item',
                    'quantity': 4,
                    'rate': '2500.00',
                    'gst_rate': '18.00'
                }
            ]
        }
        res = self.client.post('/api/purchase-orders/', data=json.dumps(payload), content_type='application/json')
        self.assertIn(res.status_code, (200, 201), res.content)
        po_id = res.json()['id']
        po = PurchaseOrder.objects.get(pk=po_id)
        self.assertEqual(po.tds_mode, 'transaction')
        self.assertEqual(po.tds_amount, Decimal('200.00'))

        # Convert PO to Bill
        cres = self.client.post(f'/api/purchase-orders/{po_id}/convert-to-bill/')
        self.assertIn(cres.status_code, (200, 201), cres.content)
        bill_id = cres.json()['id']
        bill = Bill.objects.get(pk=bill_id)
        self.assertEqual(bill.tds_mode, 'transaction')
        self.assertEqual(bill.tds_tax_rate, Decimal('2.00'))
        self.assertEqual(bill.tds_amount, Decimal('200.00'))
        self.assertEqual(bill.total, po.total)

    def test_credit_note_line_tds(self):
        """Test Credit Note with Line-Level TDS."""
        payload = {
            'customer': self.customer.id,
            'date': str(timezone.localdate()),
            'place_of_supply': 'Kerala',
            'tds_mode': 'line',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Returned Consulting',
                    'quantity': 1,
                    'rate': '5000.00',
                    'gst_rate': '18.00',
                    'tds_applicable': True,
                    'tds_rate': '5.00'
                }
            ]
        }
        res = self.client.post('/api/credit-notes/', data=json.dumps(payload), content_type='application/json')
        self.assertIn(res.status_code, (200, 201), res.content)
        cn_id = res.json()['id']
        cn = CreditNote.objects.get(pk=cn_id)
        self.assertEqual(cn.tds_mode, 'line')
        self.assertEqual(cn.tds_amount, Decimal('250.00'))
        # Subtotal: 5000, GST 18%: 900, TDS: 250 -> Total: 5650.00
        self.assertEqual(cn.total, Decimal('5650.00'))

    def test_quote_to_sales_order_to_invoice_tds_propagation(self):
        """Test Quote -> SO -> Invoice conversion propagates TDS."""
        payload = {
            'customer': self.customer.id,
            'date': str(timezone.localdate()),
            'place_of_supply': 'Kerala',
            'tds_mode': 'line',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Quoted Services',
                    'quantity': 1,
                    'rate': '10000.00',
                    'gst_rate': '18.00',
                    'tds_applicable': True,
                    'tds_rate': '10.00'
                }
            ]
        }
        res = self.client.post('/api/quotes/', data=json.dumps(payload), content_type='application/json')
        self.assertIn(res.status_code, (200, 201), res.content)
        q_id = res.json()['id']
        quote = Quote.objects.get(pk=q_id)
        self.assertEqual(quote.tds_mode, 'line')
        self.assertEqual(quote.tds_amount, Decimal('1000.00'))

        # Convert to Sales Order
        so_res = self.client.post(f'/api/quotes/{q_id}/convert-to-sales-order/')
        self.assertIn(so_res.status_code, (200, 201), so_res.content)
        so_id = so_res.json()['id']
        so = SalesOrder.objects.get(pk=so_id)
        self.assertEqual(so.tds_mode, 'line')
        self.assertEqual(so.tds_amount, Decimal('1000.00'))
        self.assertEqual(so.lines.first().tds_rate, Decimal('10.00'))

        # Convert to Invoice
        inv_res = self.client.post(f'/api/sales-orders/{so_id}/convert-to-invoice/')
        self.assertIn(inv_res.status_code, (200, 201), inv_res.content)
        inv_id = inv_res.json()['id']
        inv = Invoice.objects.get(pk=inv_id)
        self.assertEqual(inv.tds_mode, 'line')
        self.assertEqual(inv.tds_amount, Decimal('1000.00'))
        self.assertEqual(inv.lines.first().tds_rate, Decimal('10.00'))
