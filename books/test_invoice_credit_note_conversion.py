import json
from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase

from books.models import BankAccount, CreditNote, CreditNoteLine, Customer, Invoice, InvoiceLine, Item, Organization, SalesOrder, SalesOrderLine, UserProfile


class InvoiceCreditNoteConversionTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='invoice-cn-owner', password='secret')
        self.org = Organization.objects.create(name='Invoice CN Org', owner=self.user, state='Kerala')
        UserProfile.objects.create(user=self.user, organization=self.org, role=UserProfile.ADMIN)
        self.customer = Customer.objects.create(
            organization=self.org, name='CN Customer', state='Kerala', gstin='32AANCC9298C1ZE'
        )
        self.item = Item.objects.create(
            organization=self.org, name='CN Item', sku='CN-ITEM', selling_price=Decimal('100.00'), gst_rate=Decimal('18.00')
        )
        self.invoice = Invoice.objects.create(
            organization=self.org, number='INV-CN-001', customer=self.customer,
            date=date(2026, 12, 1), due_date=date(2026, 12, 31), place_of_supply='Kerala',
            status='sent', tax_pricing_type='tax_exclusive', customer_type='b2b',
            branch='Main Branch', location='Main Warehouse', notes='Original invoice notes',
            terms='Due on Receipt', custom_fields_data={'po': 'PO-7'},
            billing_address_data={'city': 'Kochi'}, shipping_address_data={'city': 'Kochi'},
            subtotal=Decimal('100.00'), cgst=Decimal('9.00'), sgst=Decimal('9.00'),
            total=Decimal('118.00'), gross_total=Decimal('118.00'), net_settlement=Decimal('118.00'),
        )
        InvoiceLine.objects.create(
            invoice=self.invoice, item=self.item, description='CN Item line', hsn_sac='9983',
            quantity=Decimal('1.000'), rate=Decimal('100.00'), discount_percent=Decimal('0.00'),
            gst_rate=Decimal('18.00'), taxable=Decimal('100.00'), tax_amount=Decimal('18.00'),
            line_total=Decimal('118.00'), position=0,
        )
        self.client.force_login(self.user)

    def convert(self):
        return self.client.post(
            f'/api/invoices/{self.invoice.pk}/create-credit-note/',
            data='{}', content_type='application/json'
        )

    def test_conversion_maps_source_fields_and_stays_draft(self):
        response = self.convert()
        self.assertEqual(response.status_code, 200, response.content)
        cn = CreditNote.objects.get(pk=response.json()['credit_note_id'])
        self.assertEqual(cn.status, 'draft')
        self.assertEqual(cn.invoice_id, self.invoice.pk)
        self.assertEqual(cn.customer_id, self.customer.pk)
        self.assertEqual(cn.tax_pricing_type, 'tax_exclusive')
        self.assertEqual(cn.billing_address_data, {'city': 'Kochi'})
        self.assertEqual(cn.custom_fields_data, {'po': 'PO-7'})
        self.assertEqual(cn.lines.first().quantity, Decimal('1.000'))
        self.assertEqual(cn.lines.first().discount_percent, Decimal('0.00'))

    def test_repeated_conversion_reuses_existing_draft(self):
        first = self.convert()
        second = self.convert()
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.json()['credit_note_id'], first.json()['credit_note_id'])
        self.assertEqual(CreditNote.objects.filter(invoice=self.invoice, status='draft').count(), 1)

    def test_update_rejects_crediting_more_than_remaining_invoice_quantity(self):
        issued = CreditNote.objects.create(
            organization=self.org, number='CN-ISSUED-001', customer=self.customer, invoice=self.invoice,
            date=date(2026, 12, 2), due_date=date(2026, 12, 2), place_of_supply='Kerala', status='open',
            total=Decimal('59.00'), subtotal=Decimal('50.00'), cgst=Decimal('4.50'), sgst=Decimal('4.50'),
        )
        CreditNoteLine.objects.create(
            credit_note=issued, item=self.item, description='CN Item line', hsn_sac='9983',
            quantity=Decimal('0.500'), rate=Decimal('100.00'), taxable=Decimal('50.00'),
            tax_amount=Decimal('9.00'), line_total=Decimal('59.00'), position=0,
        )
        draft = self.convert().json()['credit_note_id']
        payload = {
            'customer': self.customer.pk, 'date': '2026-12-03', 'reason': 'Partial return',
            'lines': [{'item': self.item.pk, 'description': 'CN Item line', 'quantity': '0.600', 'rate': '100', 'gst_rate': '18'}],
        }
        response = self.client.put(f'/api/credit-notes/{draft}/', data=json.dumps(payload), content_type='application/json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('remaining invoice quantity', response.json()['message'].lower())

    def test_credit_note_send_is_idempotent_and_records_communication_metadata(self):
        cn = CreditNote.objects.create(
            organization=self.org, number='CN-SEND-001', customer=self.customer,
            date=date(2026, 12, 4), due_date=date(2026, 12, 4), place_of_supply='Kerala',
            status='open', subtotal=Decimal('100.00'), cgst=Decimal('9.00'),
            sgst=Decimal('9.00'), total=Decimal('118.00'), gross_total=Decimal('118.00'),
        )
        first = self.client.post(f'/api/credit-notes/{cn.pk}/send/', data='{}', content_type='application/json')
        second = self.client.post(f'/api/credit-notes/{cn.pk}/send/', data='{}', content_type='application/json')
        self.assertEqual(first.status_code, 200, first.content)
        self.assertEqual(second.status_code, 200, second.content)
        cn.refresh_from_db()
        self.assertEqual(cn.communication_status, 'sent')
        self.assertIsNotNone(cn.sent_at)
        self.assertEqual(cn.sent_by_id, self.user.pk)

    def test_credit_note_adjustment_and_refund_update_authoritative_balance(self):
        invoice = Invoice.objects.create(
            organization=self.org, number='INV-CN-002', customer=self.customer,
            date=date(2026, 12, 4), due_date=date(2026, 12, 31), place_of_supply='Kerala',
            status='sent', total=Decimal('60.00'), gross_total=Decimal('60.00'),
        )
        cn = CreditNote.objects.create(
            organization=self.org, number='CN-SETTLE-001', customer=self.customer,
            date=date(2026, 12, 4), due_date=date(2026, 12, 4), place_of_supply='Kerala',
            status='open', subtotal=Decimal('100.00'), total=Decimal('100.00'), gross_total=Decimal('100.00'),
        )
        BankAccount.objects.create(
            organization=self.org, name='Settlement Bank', bank_name='Test Bank',
            account_number='1234', current_balance=Decimal('500.00'), bank_balance=Decimal('500.00'),
        )
        adjusted = self.client.post(
            f'/api/credit-notes/{cn.pk}/apply/',
            data=json.dumps({'allocations': [{'invoice': invoice.pk, 'amount': '40.00'}], 'idempotency_key': 'adjust-1'}),
            content_type='application/json',
        )
        self.assertEqual(adjusted.status_code, 200, adjusted.content)
        refunded = self.client.post(
            f'/api/credit-notes/{cn.pk}/refund/',
            data=json.dumps({'amount': '20.00', 'account': 'Settlement Bank', 'idempotency_key': 'refund-1'}),
            content_type='application/json',
        )
        self.assertEqual(refunded.status_code, 200, refunded.content)
        cn.refresh_from_db()
        self.assertEqual(cn.total - Decimal('40.00') - Decimal('20.00'), Decimal('40.00'))
        self.assertEqual(refunded.json()['remaining_balance'], '40.00')

    def test_sales_order_partial_invoicing_creates_only_remaining_quantity(self):
        order = SalesOrder.objects.create(
            organization=self.org, number='SO-PARTIAL-001', customer=self.customer,
            date=date(2026, 12, 5), due_date=date(2026, 12, 31), place_of_supply='Kerala',
            status='open', subtotal=Decimal('700.00'), total=Decimal('700.00'),
        )
        order_line = SalesOrderLine.objects.create(
            order=order, item=self.item, description='CN Item line', hsn_sac='9983',
            quantity=Decimal('7.000'), rate=Decimal('100.00'), gst_rate=Decimal('0.00'),
            taxable=Decimal('700.00'), tax_amount=Decimal('0.00'), line_total=Decimal('700.00'), position=0,
        )
        existing = Invoice.objects.create(
            organization=self.org, number='INV-PARTIAL-001', customer=self.customer,
            source_sales_order=order, date=date(2026, 12, 5), due_date=date(2026, 12, 31),
            place_of_supply='Kerala', status='sent', subtotal=Decimal('300.00'),
            total=Decimal('300.00'), gross_total=Decimal('300.00'),
        )
        InvoiceLine.objects.create(
            invoice=existing, source_sales_order_line=order_line, item=self.item,
            description='CN Item line', hsn_sac='9983', quantity=Decimal('3.000'),
            rate=Decimal('100.00'), gst_rate=Decimal('0.00'), taxable=Decimal('300.00'),
            tax_amount=Decimal('0.00'), line_total=Decimal('300.00'), position=0,
        )
        response = self.client.post(
            f'/api/sales-orders/{order.pk}/convert-to-invoice/', data='{}', content_type='application/json'
        )
        self.assertEqual(response.status_code, 200, response.content)
        created = Invoice.objects.get(pk=response.json()['invoice_id'])
        self.assertEqual(created.lines.get(source_sales_order_line=order_line).quantity, Decimal('4.000'))
        order.refresh_from_db()
        self.assertEqual(order.status, 'invoiced')
        second = self.client.post(
            f'/api/sales-orders/{order.pk}/convert-to-invoice/', data='{}', content_type='application/json'
        )
        self.assertEqual(second.status_code, 409, second.content)
