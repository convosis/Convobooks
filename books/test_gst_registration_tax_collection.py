from datetime import date
from decimal import Decimal

from django.test import TestCase

from books import calc
from books.gst import party_input_tax_treatment, supplier_collection_eligibility
from books.models import Customer, GSTRegistration, Organization, UserProfile, Vendor
from books.gstin import validate_gstin_checksum
from django.contrib.auth import get_user_model


class GSTRegistrationTaxCollectionTests(TestCase):
    def setUp(self):
        user = get_user_model().objects.create_user(username='gst-owner', password='secret')
        self.org = Organization.objects.create(name='GST test org', state='Kerala', owner=user)
        UserProfile.objects.create(user=user, organization=self.org, role='admin', normalized_email='gst-owner@example.com')

    def registration(self, **kwargs):
        return GSTRegistration.objects.create(
            organization=self.org, gstin=self.valid_gstin('32', 'BAAAA0000A'), **kwargs
        )

    @staticmethod
    def valid_gstin(state, pan):
        for check in '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ':
            candidate = f'{state}{pan}1Z{check}'
            if validate_gstin_checksum(candidate):
                return candidate
        raise AssertionError('Unable to create GSTIN fixture')

    def test_composition_registration_cannot_collect_and_tax_is_removed(self):
        self.registration(registration_type='composition')
        decision = supplier_collection_eligibility(self.org, event_date=date(2026, 12, 1))
        self.assertFalse(decision['eligible'])
        _, totals = calc.compute(
            [{'quantity': 1, 'rate': 1000, 'discount_percent': 0, 'gst_rate': 18}],
            intra=True, gst_eligible=decision['eligible'],
        )
        self.assertEqual(totals['cgst'] + totals['sgst'], Decimal('0.00'))
        self.assertEqual(totals['total'], Decimal('1000.00'))

    def test_suspended_and_effective_dates_block_collection(self):
        reg = self.registration(status='suspended', effective_from=date(2026, 1, 1))
        self.assertFalse(supplier_collection_eligibility(self.org, event_date=date(2026, 12, 1))['eligible'])
        reg.status = 'active'
        reg.effective_to = date(2026, 6, 30)
        reg.save(update_fields=['status', 'effective_to'])
        self.assertFalse(supplier_collection_eligibility(self.org, event_date=date(2026, 12, 1))['eligible'])

    def test_purchase_tax_is_supplier_based_not_recipient_based(self):
        vendor = Vendor.objects.create(
            organization=self.org, name='Regular supplier', gstin=self.valid_gstin('32', 'CAAAA0000A'),
            gst_treatment='business_regular',
        )
        customer = Customer.objects.create(organization=self.org, name='Consumer')
        self.assertTrue(party_input_tax_treatment(vendor)['supplier_charges_gst'])
        self.assertFalse(party_input_tax_treatment(customer)['supplier_charges_gst'])
