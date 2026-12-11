import json
from datetime import date, timedelta
from decimal import Decimal

from django.test import Client
from django.utils import timezone

from books import services
from books.models import (
    Bill,
    Branch,
    Expense,
    Invoice,
    Organization,
    Quote,
    Vendor,
)
from books.tests import BaseAccountingTestCase


class VendorGstDashboardQuoteTests(BaseAccountingTestCase):
    def setUp(self):
        super().setUp()
        self.client = Client()
        self.client.force_login(self.admin_user)
        session = self.client.session
        session['active_org_id'] = self.org.pk
        session.save()

    def test_vendor_gst_treatment_persists_and_validates_by_registration(self):
        for treatment, gstin, country in (
            ('business_regular', '32AANCC9298C1ZE', 'India'),
            ('business_composition', '32AANCC9298C1ZE', 'India'),
            ('unregistered', '', 'India'),
            ('overseas', '', 'United Kingdom'),
        ):
            response = self.client.post(
                '/api/vendors/',
                data=json.dumps({
                    'name': f'{treatment} supplier',
                    'gst_treatment': treatment,
                    'gstin': gstin,
                    'billing_country': country,
                }),
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 201, response.content)
            vendor_id = response.json()['id']
            vendor = Vendor.objects.get(pk=vendor_id)
            self.assertEqual(vendor.gst_treatment, treatment)
            details = self.client.get(f'/api/vendors/{vendor_id}/').json()
            self.assertEqual(details['gst_treatment'], treatment)
            self.assertEqual(details['billing_country'], country)

        for treatment in ('business_regular', 'business_composition'):
            response = self.client.post(
                '/api/vendors/',
                data=json.dumps({
                    'name': f'missing GSTIN {treatment}',
                    'gst_treatment': treatment,
                    'billing_country': 'India',
                }),
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 400)
            self.assertIn('gstin', response.json()['errors'])

        missing_treatment = self.client.post(
            '/api/vendors/',
            data=json.dumps({
                'name': 'Unclassified supplier',
                'billing_country': 'India',
            }),
            content_type='application/json',
        )
        self.assertEqual(missing_treatment.status_code, 400)
        self.assertIn('gstin', missing_treatment.json()['errors'])

    def test_legacy_vendor_without_gstin_can_still_be_updated(self):
        vendor = Vendor.objects.create(
            organization=self.org,
            name='Legacy supplier',
            gst_treatment='business_regular',
            billing_country='India',
        )

        response = self.client.put(
            f'/api/vendors/{vendor.pk}/',
            data=json.dumps({
                'name': vendor.name,
                'gst_treatment': vendor.gst_treatment,
                'gstin': '',
                'billing_country': 'India',
                'notes': 'Updated without changing legacy GST classification.',
            }),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 200, response.content)
        vendor.refresh_from_db()
        self.assertEqual(vendor.gst_treatment, 'business_regular')
        self.assertEqual(vendor.gstin, '')

    def test_vendor_update_without_treatment_preserves_existing_classification(self):
        vendor = Vendor.objects.create(
            organization=self.org,
            name='Unregistered supplier',
            gst_treatment='unregistered',
            billing_country='India',
        )

        response = self.client.put(
            f'/api/vendors/{vendor.pk}/',
            data=json.dumps({'name': vendor.name, 'billing_country': 'India'}),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 200, response.content)
        vendor.refresh_from_db()
        self.assertEqual(vendor.gst_treatment, 'unregistered')

    def test_dashboard_chart_uses_posted_invoices_and_expenses_in_selected_scope(self):
        branch = Branch.objects.create(organization=self.org, name='North Branch')
        other_branch = Branch.objects.create(organization=self.org, name='South Branch')
        start, end = date(2026, 11, 1), date(2026, 11, 30)
        self.vendor.gst_treatment = 'business_composition'
        self.vendor.save(update_fields=['gst_treatment'])

        for number, status, subtotal in (
            ('INV-DASH-SENT', 'sent', '100.00'),
            ('INV-DASH-PARTIAL', 'partial', '200.00'),
            ('INV-DASH-PAID', 'paid', '300.00'),
            ('INV-DASH-LEGACY-PARTIAL', 'partially_paid', '80.00'),
            ('INV-DASH-UNPAID', 'unpaid', '70.00'),
            ('INV-DASH-OVERDUE', 'overdue', '150.00'),
            ('INV-DASH-DRAFT', 'draft', '400.00'),
            ('INV-DASH-VOID', 'void', '500.00'),
        ):
            Invoice.objects.create(
                organization=self.org,
                customer=self.customer,
                number=number,
                date=date(2026, 11, 15),
                due_date=date(2026, 12, 15),
                place_of_supply='Kerala',
                status=status,
                subtotal=Decimal(subtotal),
                total=Decimal(subtotal),
                business_location=branch,
            )
        Invoice.objects.create(
            organization=self.org,
            customer=self.customer,
            number='INV-DASH-OTHER-BRANCH',
            date=date(2026, 11, 15),
            due_date=date(2026, 12, 15),
            place_of_supply='Kerala',
            status='sent',
            subtotal=Decimal('900.00'),
            total=Decimal('900.00'),
            business_location=other_branch,
        )
        north_expense = Expense.objects.create(
            organization=self.org,
            vendor=self.vendor,
            expense_account=self.gl_exp,
            number='EXP-DASH-NORTH',
            date=date(2026, 11, 16),
            amount=Decimal('50.00'),
            total=Decimal('50.00'),
            business_location=branch,
        )
        Expense.objects.create(
            organization=self.org,
            vendor=self.vendor,
            expense_account=self.gl_exp,
            number='EXP-DASH-SOUTH',
            date=date(2026, 11, 16),
            amount=Decimal('60.00'),
            total=Decimal('60.00'),
            business_location=other_branch,
        )
        dashboard_bill = Bill.objects.create(
            organization=self.org,
            vendor=self.vendor,
            number='BILL-DASH-OPEN',
            date=date(2026, 11, 16),
            due_date=date(2026, 12, 16),
            place_of_supply='Kerala',
            status='open',
            subtotal=Decimal('700.00'),
            total=Decimal('700.00'),
            business_location=branch,
        )
        expense_details = self.client.get(f'/api/expenses/{north_expense.pk}/').json()
        bill_details = self.client.get(f'/api/bills/{dashboard_bill.pk}/').json()
        self.assertEqual(
            expense_details['party_details']['gst_treatment'], 'business_composition'
        )
        self.assertEqual(
            bill_details['party_details']['gst_treatment'], 'business_composition'
        )

        report = services.dashboard(
            start, end, org=self.org, business_location=branch
        )
        self.assertEqual(report['monthly']['revenue'], [Decimal('900.00')])
        self.assertEqual(report['monthly']['expenses'], [Decimal('50.00')])
        self.assertTrue(report['monthly']['has_data'])
        self.assertEqual(report['kpis']['revenue']['value'], Decimal('900.00'))

        api_response = self.client.get(
            f'/api/dashboard/?start={start.isoformat()}&end={end.isoformat()}&branch_id={branch.pk}'
        )
        self.assertEqual(api_response.status_code, 200, api_response.content)
        self.assertEqual(api_response.json()['monthly']['expenses'], ['50.00'])

        other_org = Organization.objects.create(name='Other dashboard organization')
        foreign_branch = Branch.objects.create(
            organization=other_org, name='Foreign Branch'
        )
        foreign_branch_response = self.client.get(
            f'/api/dashboard/?branch_id={foreign_branch.pk}'
        )
        self.assertEqual(foreign_branch_response.status_code, 400)

        empty_period = services.dashboard(
            date(2026, 10, 1), date(2026, 10, 31),
            org=self.org, business_location=branch,
        )
        self.assertEqual(empty_period['monthly']['revenue'], [Decimal('0.00')])
        self.assertEqual(empty_period['monthly']['expenses'], [Decimal('0.00')])
        self.assertFalse(empty_period['monthly']['has_data'])

    def test_dashboard_chart_does_not_use_amounts_to_detect_zero_value_data(self):
        today = timezone.localdate()
        Invoice.objects.create(
            organization=self.org,
            customer=self.customer,
            number='INV-DASH-ZERO',
            date=today,
            due_date=today + timedelta(days=30),
            place_of_supply='Kerala',
            status='sent',
            subtotal=Decimal('0.00'),
            total=Decimal('0.00'),
        )

        report = services.dashboard(today, today, org=self.org)

        self.assertEqual(report['monthly']['revenue'], [Decimal('0.00')])
        self.assertTrue(report['monthly']['has_data'])

    def test_quote_expiry_is_optional_but_still_validated_when_provided(self):
        quote_date = timezone.localdate()
        payload = {
            'customer': self.customer.pk,
            'date': quote_date.isoformat(),
            'place_of_supply': 'Kerala',
            'lines': [{
                'item': self.item.pk,
                'description': 'Consulting',
                'quantity': '1',
                'rate': '100.00',
                'gst_rate': '0.00',
            }],
        }
        created = self.client.post(
            '/api/quotes/', data=json.dumps(payload), content_type='application/json'
        )
        self.assertEqual(created.status_code, 201, created.content)
        quote_id = created.json()['id']
        quote = Quote.objects.get(pk=quote_id)
        self.assertIsNone(quote.expiry_date)
        self.assertIsNone(self.client.get(f'/api/quotes/{quote_id}/').json()['expiry_date'])

        with_expiry = dict(payload, expiry_date=(quote_date + timedelta(days=14)).isoformat())
        updated = self.client.put(
            f'/api/quotes/{quote_id}/',
            data=json.dumps(with_expiry),
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200, updated.content)
        quote.refresh_from_db()
        self.assertEqual(quote.expiry_date, quote_date + timedelta(days=14))

        cleared = self.client.put(
            f'/api/quotes/{quote_id}/',
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(cleared.status_code, 200, cleared.content)
        quote.refresh_from_db()
        self.assertIsNone(quote.expiry_date)

        pdf = self.client.get(f'/api/pdf-templates/quotes/{quote_id}/render/')
        self.assertEqual(pdf.status_code, 200, pdf.content)
        self.assertEqual(pdf['Content-Type'], 'application/pdf')

        converted = self.client.post(f'/api/quotes/{quote_id}/convert-to-invoice/')
        self.assertEqual(converted.status_code, 200, converted.content)

        invalid = dict(payload, expiry_date=(quote_date - timedelta(days=1)).isoformat())
        invalid_response = self.client.post(
            '/api/quotes/', data=json.dumps(invalid), content_type='application/json'
        )
        self.assertEqual(invalid_response.status_code, 400)
        self.assertIn('expiry_date', invalid_response.json()['errors'])
