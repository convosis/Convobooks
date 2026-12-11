import datetime
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import TestCase
from django.utils import timezone

from books.models import (
    Customer,
    GSTAggregateTurnoverHistory,
    GSTRegistration,
    Invoice,
    Organization,
    UserProfile,
)


class GSTInvoiceApplicabilityApiTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='compliance-admin', password='test-password')
        self.reviewer = User.objects.create_user(username='turnover-reviewer', password='test-password')
        self.organization = Organization.objects.create(
            name='Compliance API Org',
            gstin='32AANCC9298C1ZE',
        )
        UserProfile.objects.create(
            user=self.user, organization=self.organization, role=UserProfile.ADMIN
        )
        UserProfile.objects.create(
            user=self.reviewer, organization=self.organization, role=UserProfile.ACCOUNTANT
        )
        self.registration = GSTRegistration.objects.create(
            organization=self.organization,
            gstin=self.organization.gstin,
        )
        self.customer = Customer.objects.create(
            organization=self.organization,
            name='Registered Customer',
            gstin='29AAACI1681G1ZL',
        )
        self.invoice = Invoice.objects.create(
            organization=self.organization,
            customer=self.customer,
            number='INV-COMP-001',
            date=datetime.date(2026, 1, 15),
            due_date=datetime.date(2026, 2, 14),
            place_of_supply='Kerala',
            status='sent',
        )
        self.client.force_login(self.user)

    def _record_turnover(self, year, amount):
        return GSTAggregateTurnoverHistory.objects.create(
            organization=self.organization,
            pan=self.registration.gstin[2:12],
            financial_year_start=year,
            aggregate_turnover=Decimal(amount),
            source_reference=f'Verified evidence FY {year}-{str(year + 1)[-2:]}',
            entered_by=self.user,
            verified_by=self.reviewer,
            verified_at=timezone.now(),
        )

    def test_invoice_uses_verified_pan_turnover_history_for_preflight(self):
        for year in range(2017, 2024):
            self._record_turnover(year, '49999999.99')
        self._record_turnover(2024, '50000000.00')

        response = self.client.get(
            f'/api/compliance/invoices/{self.invoice.pk}/einvoice-applicability/'
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['status'], 'applicable')
        self.assertTrue(response.json()['turnover_history_complete'])
        self.assertEqual(response.json()['gstin'], self.registration.gstin)
        self.assertEqual(
            response.json()['statutory_verification'],
            'pending_primary_source_review',
        )

    def test_missing_pan_turnover_history_requires_review(self):
        response = self.client.get(
            f'/api/compliance/invoices/{self.invoice.pk}/einvoice-applicability/'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['status'], 'review_required')
        self.assertFalse(response.json()['turnover_history_complete'])

    def test_turnover_history_from_another_organization_is_not_used(self):
        other_org = Organization.objects.create(
            name='Other Compliance Org',
            gstin='29AAACI1681G1ZL',
        )
        other_registration = GSTRegistration.objects.create(
            organization=other_org,
            gstin=other_org.gstin,
        )
        other_user = User.objects.create_user(username='other-compliance-admin', password='test-password')
        other_reviewer = User.objects.create_user(username='other-turnover-reviewer', password='test-password')
        UserProfile.objects.create(
            user=other_user, organization=other_org, role=UserProfile.ADMIN
        )
        UserProfile.objects.create(
            user=other_reviewer, organization=other_org, role=UserProfile.ACCOUNTANT
        )
        for year in range(2017, 2025):
            GSTAggregateTurnoverHistory.objects.create(
                organization=other_org,
                pan=other_registration.gstin[2:12],
                financial_year_start=year,
                aggregate_turnover=Decimal('500000000.00'),
                source_reference='Other organization records',
                entered_by=other_user,
                verified_by=other_reviewer,
                verified_at=timezone.now(),
            )

        response = self.client.get(
            f'/api/compliance/invoices/{self.invoice.pk}/einvoice-applicability/'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['status'], 'review_required')
        self.assertFalse(response.json()['turnover_history_complete'])

    def test_draft_invoice_never_reports_ready_for_irn(self):
        for year in range(2017, 2025):
            self._record_turnover(year, '50000000.00')
        self.invoice.status = 'draft'
        self.invoice.save(update_fields=['status', 'updated_at'])

        response = self.client.get(
            f'/api/compliance/invoices/{self.invoice.pk}/einvoice-applicability/'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['status'], 'review_required')
        self.assertIn('Draft invoices cannot receive an IRN', response.json()['reason'])
