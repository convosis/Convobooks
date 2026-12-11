from decimal import Decimal
import json
from django.test import TestCase, Client
from django.contrib.auth import get_user_model
from django.utils import timezone
from books.models import (
    Account, Branch, Organization, Customer, Vendor, Item, Invoice, Bill,
    Quote, SalesOrder, PurchaseOrder, CreditNote, VendorCredit,
    RecurringInvoice, DeliveryChallan, Project, UserProfile
)
from books import calc, services
from books.api import parse_lines

User = get_user_model()

class ItemTableDiscountTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='disc_user', email='disc_user@example.com', password='password123'
        )
        self.org = Organization.objects.create(
            name='Discount Test Org', owner=self.user, state='Kerala'
        )
        UserProfile.objects.create(
            user=self.user, organization=self.org, role='admin', normalized_email='disc_user@example.com'
        )
        self.client = Client()
        self.client.force_login(self.user)

        self.customer = Customer.objects.create(
            name='Test Customer', company='Customer Co', gstin='32AAAAA0000A1Z5',
            customer_type='business', organization=self.org, state='Kerala'
        )
        self.vendor = Vendor.objects.create(
            name='Test Vendor', gstin='32BBBBB0000B1Z2', organization=self.org, state='Kerala'
        )
        self.item1 = Item.objects.create(
            name='Laptop', sku='SKU-LAPTOP-01', selling_price=Decimal('50000.00'), purchase_price=Decimal('40000.00'),
            gst_rate=Decimal('18.00'), organization=self.org
        )
        self.item2 = Item.objects.create(
            name='Mouse', sku='SKU-MOUSE-02', selling_price=Decimal('1000.00'), purchase_price=Decimal('700.00'),
            gst_rate=Decimal('18.00'), organization=self.org
        )

    def create_document_line_rows(self, account, location, project):
        return [
            {'row_type': 'header', 'description': 'Services'},
            {
                'item': self.item1.pk,
                'description': 'Consulting',
                'hsn_sac': '998314',
                'quantity': 1,
                'rate': 100,
                'gst_rate': 18,
                'account_id': account.pk,
                'reporting_tags': {'Location': location.pk, 'Project': project.pk},
            },
        ]

    def create_item_detail_masters(self):
        location = Branch.objects.create(
            organization=self.org, name='HQ', location_type=Branch.LOCATION_TYPE_BUSINESS
        )
        project = Project.objects.create(
            organization=self.org, customer=self.customer, name='Implementation'
        )
        return location, project

    def test_invoice_quote_sales_order_and_purchase_order_preserve_item_details(self):
        income_account = Account.objects.create(
            organization=self.org, code='4011', name='Consulting Income', account_type='income'
        )
        expense_account = Account.objects.create(
            organization=self.org, code='5011', name='Consulting Expense', account_type='expense'
        )
        location, project = self.create_item_detail_masters()
        line_rows = self.create_document_line_rows(income_account, location, project)

        invoice_response = self.client.post('/api/invoices/', data=json.dumps({
            'customer': self.customer.pk,
            'date': timezone.localdate().isoformat(),
            'due_date': timezone.localdate().isoformat(),
            'place_of_supply': 'Kerala',
            'lines': line_rows,
        }), content_type='application/json')
        self.assertIn(invoice_response.status_code, (200, 201), invoice_response.content)
        invoice = Invoice.objects.get(pk=invoice_response.json()['id'])
        self.assertEqual(invoice.total, Decimal('118.00'))
        self.assertEqual(list(invoice.lines.values_list('row_type', flat=True)), ['header', 'item'])
        invoice_line = invoice.lines.get(row_type='item')
        self.assertEqual(invoice_line.account, income_account)
        self.assertEqual(invoice_line.reporting_tags, {'Location': location.pk, 'Project': project.pk})
        self.assertEqual(invoice_line.hsn_sac, '998314')

        quote_response = self.client.post('/api/quotes/', data=json.dumps({
            'customer': self.customer.pk,
            'date': timezone.localdate().isoformat(),
            'expiry_date': timezone.localdate().isoformat(),
            'place_of_supply': 'Kerala',
            'lines': line_rows,
        }), content_type='application/json')
        self.assertIn(quote_response.status_code, (200, 201), quote_response.content)
        quote_id = quote_response.json()['id']
        so_response = self.client.post(
            f'/api/quotes/{quote_id}/convert-to-sales-order/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(so_response.status_code, 200, so_response.content)
        sales_order = SalesOrder.objects.get(pk=so_response.json()['sales_order_id'])
        self.assertEqual(list(sales_order.lines.values_list('row_type', flat=True)), ['header', 'item'])
        self.assertEqual(sales_order.lines.get(row_type='item').account, income_account)
        invoice_response = self.client.post(
            f'/api/sales-orders/{sales_order.pk}/convert-to-invoice/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(invoice_response.status_code, 200, invoice_response.content)
        converted_invoice = Invoice.objects.get(pk=invoice_response.json()['invoice_id'])
        self.assertEqual(converted_invoice.lines.get(row_type='item').account, income_account)
        self.assertEqual(converted_invoice.lines.get(row_type='item').reporting_tags, {
            'Location': location.pk, 'Project': project.pk
        })

        po_line_rows = self.create_document_line_rows(expense_account, location, project)
        po_response = self.client.post('/api/purchase-orders/', data=json.dumps({
            'vendor': self.vendor.pk,
            'date': timezone.localdate().isoformat(),
            'delivery_date': timezone.localdate().isoformat(),
            'place_of_supply': 'Kerala',
            'lines': po_line_rows,
        }), content_type='application/json')
        self.assertIn(po_response.status_code, (200, 201), po_response.content)
        purchase_order = PurchaseOrder.objects.get(pk=po_response.json()['id'])
        self.assertEqual(purchase_order.total, Decimal('118.00'))
        self.assertEqual(list(purchase_order.lines.values_list('row_type', flat=True)), ['header', 'item'])
        po_line = purchase_order.lines.get(row_type='item')
        self.assertEqual(po_line.account, expense_account)
        self.assertEqual(po_line.reporting_tags, {'Location': location.pk, 'Project': project.pk})
        self.assertEqual(po_line.hsn_sac, '998314')

    def test_recurring_invoice_preserves_item_details_when_generating_invoice(self):
        income_account = Account.objects.create(
            organization=self.org, code='4012', name='Recurring Income', account_type='income'
        )
        location, project = self.create_item_detail_masters()
        response = self.client.post('/api/recurring-invoices/', data=json.dumps({
            'customer': self.customer.pk,
            'profile_name': 'Monthly consulting',
            'frequency': 'monthly',
            'start_date': timezone.localdate().isoformat(),
            'next_date': timezone.localdate().isoformat(),
            'never_ends': True,
            'lines': self.create_document_line_rows(income_account, location, project),
        }), content_type='application/json')
        self.assertEqual(response.status_code, 201, response.content)
        profile = RecurringInvoice.objects.get(pk=response.json()['id'])
        self.assertEqual(profile.lines_data['lines'][0]['row_type'], 'header')
        self.assertEqual(profile.lines_data['lines'][1]['account_id'], income_account.pk)

        generated = self.client.post(
            f'/api/recurring-invoices/{profile.pk}/generate-invoice/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(generated.status_code, 200, generated.content)
        invoice = Invoice.objects.get(pk=generated.json()['invoice_id'])
        self.assertEqual(invoice.total, Decimal('118.00'))
        self.assertEqual(list(invoice.lines.values_list('row_type', flat=True)), ['header', 'item'])
        line = invoice.lines.get(row_type='item')
        self.assertEqual(line.account, income_account)
        self.assertEqual(line.reporting_tags, {'Location': location.pk, 'Project': project.pk})
        self.assertEqual(line.hsn_sac, '998314')

    def test_parse_lines_percentage_discount(self):
        lines_input = [{
            'item': self.item1.pk,
            'description': 'Laptop',
            'quantity': 2,
            'rate': 50000.00,
            'discount': 10,
            'discount_type': 'percentage',
            'gst_rate': 18.00
        }]
        parsed = parse_lines(lines_input, org=self.org)
        self.assertEqual(len(parsed), 1)
        self.assertEqual(parsed[0]['discount_percent'], Decimal('10.00'))
        self.assertEqual(parsed[0]['discount_amount'], Decimal('0.00'))

    def test_parse_lines_rupee_amount_discount(self):
        lines_input = [{
            'item': self.item1.pk,
            'description': 'Laptop',
            'quantity': 2,
            'rate': 50000.00,
            'discount': 5000,
            'discount_type': 'amount',
            'gst_rate': 18.00
        }]
        parsed = parse_lines(lines_input, org=self.org)
        self.assertEqual(len(parsed), 1)
        self.assertEqual(parsed[0]['discount_percent'], Decimal('0.00'))
        self.assertEqual(parsed[0]['discount_amount'], Decimal('5000.00'))

    def test_parse_lines_rupee_symbol_discount_type(self):
        lines_input = [{
            'item': self.item2.pk,
            'description': 'Mouse',
            'quantity': 5,
            'rate': 1000.00,
            'discount': 250,
            'discount_type': '₹',
            'gst_rate': 18.00
        }]
        parsed = parse_lines(lines_input, org=self.org)
        self.assertEqual(len(parsed), 1)
        self.assertEqual(parsed[0]['discount_percent'], Decimal('0.00'))
        self.assertEqual(parsed[0]['discount_amount'], Decimal('250.00'))

    def test_calc_compute_with_rupee_amount_discount(self):
        # Qty: 2, Rate: 50000 => Gross: 100,000. Discount amount: ₹5,000.
        # Taxable should be 95,000. GST 18% intra (9% CGST, 9% SGST) => 8,550 + 8,550 = 17,100.
        # Total = 112,100.
        line = {
            'item': self.item1,
            'description': 'Laptop',
            'hsn_sac': '',
            'quantity': Decimal('2'),
            'rate': Decimal('50000.00'),
            'discount_percent': Decimal('0.00'),
            'discount_amount': Decimal('5000.00'),
            'gst_rate': Decimal('18.00'),
            'position': 1
        }
        comp, tot = calc.compute([line], intra=True, is_tax_inclusive=False)
        self.assertEqual(comp[0]['taxable'], Decimal('95000.00'))
        self.assertEqual(comp[0]['tax_amount'], Decimal('17100.00'))
        self.assertEqual(comp[0]['line_total'], Decimal('112100.00'))
        self.assertEqual(tot['subtotal'], Decimal('95000.00'))
        self.assertEqual(tot['cgst'], Decimal('8550.00'))
        self.assertEqual(tot['sgst'], Decimal('8550.00'))
        self.assertEqual(tot['total'], Decimal('112100.00'))

    def test_invoice_create_and_detail_with_rupee_and_percentage_discounts(self):
        payload = {
            'customer': self.customer.pk,
            'number': 'INV-DISC-001',
            'date': timezone.localdate().isoformat(),
            'due_date': timezone.localdate().isoformat(),
            'place_of_supply': 'Kerala',
            'tax_pricing_type': 'tax_exclusive',
            'lines': [
                {
                    'item': self.item1.pk,
                    'description': 'Laptop with ₹5000 discount',
                    'quantity': 2,
                    'rate': 50000.00,
                    'discount': 5000.00,
                    'discount_type': 'amount',
                    'gst_rate': 18.00
                },
                {
                    'item': self.item2.pk,
                    'description': 'Mouse with 10% discount',
                    'quantity': 10,
                    'rate': 1000.00,
                    'discount': 10.00,
                    'discount_type': 'percentage',
                    'gst_rate': 18.00
                }
            ]
        }
        resp = self.client.post('/api/invoices/', data=json.dumps(payload), content_type='application/json')
        self.assertIn(resp.status_code, (200, 201), resp.content)
        data = resp.json()
        inv_id = data.get('id')
        self.assertTrue(inv_id)

        # GET invoice detail
        get_resp = self.client.get(f'/api/invoices/{inv_id}/')
        self.assertEqual(get_resp.status_code, 200)
        inv_data = get_resp.json()
        lines = inv_data.get('lines', [])
        self.assertEqual(len(lines), 2)

        # Check line 1 (Rupee discount)
        l1 = lines[0]
        self.assertEqual(Decimal(str(l1['discount_amount'])), Decimal('5000.00'))
        self.assertEqual(l1['discount_type'], 'amount')
        self.assertEqual(Decimal(str(l1['taxable'])), Decimal('95000.00'))

        # Check line 2 (Percentage discount: 10 * 1000 = 10,000 gross - 10% = 9,000 taxable)
        l2 = lines[1]
        self.assertEqual(Decimal(str(l2['discount_percent'])), Decimal('10.00'))
        self.assertEqual(l2['discount_type'], 'percentage')
        self.assertEqual(Decimal(str(l2['taxable'])), Decimal('9000.00'))

    def test_quote_to_invoice_conversion_preserves_line_discount_amount(self):
        payload = {
            'customer': self.customer.pk,
            'number': 'QTN-DISC-001',
            'date': timezone.localdate().isoformat(),
            'expiry_date': timezone.localdate().isoformat(),
            'place_of_supply': 'Kerala',
            'tax_pricing_type': 'tax_exclusive',
            'lines': [
                {
                    'item': self.item1.pk,
                    'description': 'Quote Laptop',
                    'quantity': 1,
                    'rate': 50000.00,
                    'discount': 3000.00,
                    'discount_type': 'amount',
                    'gst_rate': 18.00
                }
            ]
        }
        resp = self.client.post('/api/quotes/', data=json.dumps(payload), content_type='application/json')
        self.assertIn(resp.status_code, (200, 201))
        q_id = resp.json()['id']

        # Convert Quote to Invoice
        conv_resp = self.client.post(f'/api/quotes/{q_id}/convert-to-invoice/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(conv_resp.status_code, 200)
        inv_id = conv_resp.json()['invoice_id']

        # Verify created invoice lines have discount_amount = 3000
        inv_resp = self.client.get(f'/api/invoices/{inv_id}/')
        inv_line = inv_resp.json()['lines'][0]
        self.assertEqual(Decimal(str(inv_line['discount_amount'])), Decimal('3000.00'))
        self.assertEqual(inv_line['discount_type'], 'amount')
        self.assertEqual(Decimal(str(inv_line['taxable'])), Decimal('47000.00'))

    def test_sales_order_create_and_convert_to_invoice(self):
        payload = {
            'customer': self.customer.pk,
            'number': 'SO-DISC-001',
            'date': timezone.localdate().isoformat(),
            'lines': [
                {
                    'item': self.item1.pk,
                    'description': 'SO Item',
                    'quantity': 1,
                    'rate': 50000.00,
                    'discount': 2500.00,
                    'discount_type': 'amount',
                    'gst_rate': 18.00
                }
            ]
        }
        resp = self.client.post('/api/sales-orders/', data=json.dumps(payload), content_type='application/json')
        self.assertIn(resp.status_code, (200, 201))
        so_id = resp.json()['id']

        # Check SalesOrder detail
        so_resp = self.client.get(f'/api/sales-orders/{so_id}/')
        self.assertEqual(Decimal(str(so_resp.json()['lines'][0]['discount_amount'])), Decimal('2500.00'))
        self.assertEqual(so_resp.json()['lines'][0]['discount_type'], 'amount')

        # Convert to Invoice
        conv_resp = self.client.post(f'/api/sales-orders/{so_id}/convert-to-invoice/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(conv_resp.status_code, 200)
        inv_id = conv_resp.json()['invoice_id']

        inv_resp = self.client.get(f'/api/invoices/{inv_id}/')
        self.assertEqual(Decimal(str(inv_resp.json()['lines'][0]['discount_amount'])), Decimal('2500.00'))

    def test_purchase_order_and_bill_discount(self):
        payload = {
            'vendor': self.vendor.pk,
            'number': 'PO-DISC-001',
            'date': timezone.localdate().isoformat(),
            'lines': [
                {
                    'item': self.item1.pk,
                    'description': 'PO Laptop',
                    'quantity': 1,
                    'rate': 40000.00,
                    'discount': 1500.00,
                    'discount_type': 'amount',
                    'gst_rate': 18.00
                }
            ]
        }
        resp = self.client.post('/api/purchase-orders/', data=json.dumps(payload), content_type='application/json')
        self.assertIn(resp.status_code, (200, 201))
        po_id = resp.json()['id']

        # Convert to Bill
        conv_resp = self.client.post(f'/api/purchase-orders/{po_id}/convert-to-bill/', data=json.dumps({}), content_type='application/json')
        self.assertEqual(conv_resp.status_code, 200)
        bill_id = conv_resp.json()['bill_id']

        bill_resp = self.client.get(f'/api/bills/{bill_id}/')
        bill_line = bill_resp.json()['lines'][0]
        self.assertEqual(Decimal(str(bill_line['discount_amount'])), Decimal('1500.00'))
        self.assertEqual(bill_line['discount_type'], 'amount')
        self.assertEqual(Decimal(str(bill_line['taxable'])), Decimal('38500.00'))

    def test_credit_note_and_vendor_credit_discount(self):
        cn_payload = {
            'customer': self.customer.pk,
            'number': 'CN-DISC-001',
            'date': timezone.localdate().isoformat(),
            'reason': 'Damaged Goods',
            'lines': [
                {
                    'item': self.item2.pk,
                    'description': 'Mouse',
                    'quantity': 2,
                    'rate': 1000.00,
                    'discount': 200.00,
                    'discount_type': 'amount',
                    'gst_rate': 18.00
                }
            ]
        }
        resp = self.client.post('/api/credit-notes/', data=json.dumps(cn_payload), content_type='application/json')
        self.assertIn(resp.status_code, (200, 201))
        cn_id = resp.json()['id']

        cn_resp = self.client.get(f'/api/credit-notes/{cn_id}/')
        cn_data = cn_resp.json()
        cn_line = cn_data['lines'][0]
        self.assertEqual(Decimal(str(cn_line['discount_amount'])), Decimal('200.00'))
        self.assertEqual(cn_line['discount_type'], 'amount')
        self.assertEqual(Decimal(str(cn_line['taxable'])), Decimal('1800.00'))
        self.assertEqual(cn_data['party_details']['name'], self.customer.name)
        self.assertEqual(Decimal(str(cn_data['subtotal'])), Decimal('1800.00'))
        self.assertEqual(Decimal(str(cn_data['tax_amount'])), Decimal('324.00'))
        self.assertEqual(cn_data['notes'], 'Damaged Goods')

        vc_resp = self.client.post('/api/vendor-credits/', data=json.dumps({
            'vendor': self.vendor.pk,
            'number': 'VC-DISC-001',
            'date': timezone.localdate().isoformat(),
            'reason': 'Damaged Goods Return',
            'lines': [{
                'item': self.item2.pk,
                'description': 'Mouse return',
                'quantity': 1,
                'rate': 700,
                'gst_rate': 18
            }]
        }), content_type='application/json')
        self.assertIn(vc_resp.status_code, (200, 201))
        vc_data = self.client.get(f"/api/vendor-credits/{vc_resp.json()['id']}/").json()
        self.assertEqual(vc_data['party_details']['name'], self.vendor.name)
        self.assertEqual(Decimal(str(vc_data['subtotal'])), Decimal('700.00'))
        self.assertEqual(Decimal(str(vc_data['tax_amount'])), Decimal('126.00'))
        self.assertEqual(vc_data['notes'], 'Damaged Goods Return')
