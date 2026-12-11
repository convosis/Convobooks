from datetime import date
from decimal import Decimal

from django.test import SimpleTestCase

from books.compliance.applicability import (
    calculate_eway_bill_consignment_value,
    evaluate_einvoice_applicability,
    evaluate_eway_bill_applicability,
)


class GSTComplianceApplicabilityTests(SimpleTestCase):
    def test_eway_bill_general_threshold_is_strictly_exceeded(self):
        base = {
            'document_date': date(2026, 12, 1),
            'movement_type': 'supply',
            'from_state': 'Kerala',
            'to_state': 'Tamil Nadu',
            'additional_charges': [],
        }
        exact_threshold = evaluate_eway_bill_applicability(
            **base, goods_lines=[{'taxable_value': '50000.00'}]
        )
        above_threshold = evaluate_eway_bill_applicability(
            **base, goods_lines=[{'taxable_value': '50000.01'}]
        )

        self.assertEqual(exact_threshold['status'], 'review_required')
        self.assertEqual(above_threshold['status'], 'applicable')
        self.assertEqual(above_threshold['consignment_value'], '50000.01')
        self.assertEqual(above_threshold['statutory_verification'], 'pending_primary_source_review')

    def test_eway_value_uses_decimal_tax_and_omits_exempt_goods(self):
        value = calculate_eway_bill_consignment_value(
            [
                {'taxable_value': '100.10', 'cgst': '9.01', 'sgst': '9.01'},
                {'taxable_value': '500.00', 'is_exempt': True},
            ],
            [{'amount': '5.88'}],
            exclude_exempt_goods=True,
        )

        self.assertEqual(value, Decimal('124.00'))

    def test_intra_state_movement_requires_state_rule_review(self):
        result = evaluate_eway_bill_applicability(
            document_date=date(2026, 12, 1),
            movement_type='branch_transfer',
            from_state='Karnataka',
            to_state='karnataka',
            goods_lines=[{'taxable_value': '80000'}],
        )

        self.assertEqual(result['status'], 'review_required')
        self.assertIn('state-specific', result['reason'])

    def test_einvoice_uses_prior_pan_turnover_and_includes_threshold_boundary(self):
        result = evaluate_einvoice_applicability(
            document_date=date(2026, 12, 1),
            document_type='invoice',
            recipient_type='b2b',
            pan_turnover_history=[
                {'financial_year_start': 2024, 'aggregate_turnover': '50000000.00'},
            ],
            turnover_history_complete=True,
        )

        self.assertEqual(result['status'], 'applicable')
        self.assertTrue(result['turnover_threshold_crossed'])

    def test_einvoice_history_and_reporting_deadline_are_enforced(self):
        no_history = evaluate_einvoice_applicability(
            document_date=date(2026, 12, 1),
            document_type='invoice',
            recipient_type='b2b',
            pan_turnover_history=[],
        )
        expired = evaluate_einvoice_applicability(
            document_date=date(2025, 4, 1),
            document_type='invoice',
            recipient_type='b2b',
            pan_turnover_history=[
                {'financial_year_start': 2023, 'aggregate_turnover': '100000000.00'},
            ],
            turnover_history_complete=True,
            today=date(2025, 5, 2),
        )

        self.assertEqual(no_history['status'], 'review_required')
        self.assertEqual(expired['status'], 'blocked')
        self.assertEqual(expired['reporting_deadline'], '2025-05-01')

    def test_b2c_and_complete_below_threshold_history_are_not_applicable(self):
        b2c = evaluate_einvoice_applicability(
            document_date=date(2026, 12, 1),
            document_type='invoice',
            recipient_type='b2c',
            pan_turnover_history=[],
        )
        below_threshold = evaluate_einvoice_applicability(
            document_date=date(2026, 12, 1),
            document_type='invoice',
            recipient_type='b2b',
            pan_turnover_history=[
                {'financial_year_start': 2024, 'aggregate_turnover': '49999999.99'},
            ],
            turnover_history_complete=True,
        )

        self.assertEqual(b2c['status'], 'not_applicable')
        self.assertEqual(below_threshold['status'], 'not_applicable')
