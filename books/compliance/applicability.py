from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

from django.utils import timezone

CENT = Decimal('0.01')
EWAY_BILL_RULE_VERSION = 'cgst-rule-138-base-2026-12-review'
EINVOICE_RULE_VERSION = 'cgst-rule-48-4-2026-12-review'
RULE_SOURCE_REFERENCES = (
    'CGST Rules, Rule 138 (e-Way Bill general threshold and consignment value; verify current amendments).',
    'CGST Rules, Rule 48(4), read with applicable CBIC notifications (e-Invoice scope; verify current amendments).',
    'CBIC Notification No. 10/2023-Central Tax (effective 1 August 2023; ₹5 crore reference threshold; verify current status).',
    'GSTN e-Invoice advisory on the 30-day reporting restriction for AATO of ₹10 crore and above (effective 1 April 2025; verify current status).',
    'https://ewaybillgst.gov.in/',
    'https://docs.ewaybillgst.gov.in/',
    'https://einvoice.gst.gov.in/',
)

EINVOICE_THRESHOLD = Decimal('50000000.00')
EINVOICE_REPORTING_RESTRICTION_THRESHOLD = Decimal('100000000.00')
EWAY_BILL_GENERAL_THRESHOLD = Decimal('50000.00')


def _amount(value, label):
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError) as error:
        raise ValueError(f'{label} must be a valid decimal amount.') from error
    if not amount.is_finite() or amount < 0:
        raise ValueError(f'{label} must be a non-negative finite amount.')
    return amount.quantize(CENT)


def calculate_eway_bill_consignment_value(
    goods_lines,
    additional_charges=(),
    *,
    exclude_exempt_goods=False,
):
    if not isinstance(goods_lines, (list, tuple)) or not goods_lines:
        raise ValueError('At least one goods line is required to calculate consignment value.')

    total = Decimal('0.00')
    for line in goods_lines:
        if not isinstance(line, dict):
            raise ValueError('Each goods line must be an object.')
        if line.get('is_exempt') is True and exclude_exempt_goods:
            continue
        line_total = _amount(line.get('taxable_value', 0), 'Line taxable value')
        for tax_key in ('cgst', 'sgst', 'utgst', 'igst', 'cess'):
            line_total += _amount(line.get(tax_key, 0), f'Line {tax_key.upper()}')
        total += line_total

    for charge in additional_charges:
        if not isinstance(charge, dict):
            raise ValueError('Each additional charge must be an object.')
        if charge.get('is_exempt') is not True:
            total += _amount(charge.get('amount', 0), 'Additional charge')

    return total.quantize(CENT)


def _result(status, reason, rule_version):
    return {
        'status': status,
        'reason': reason,
        'rule_version': rule_version,
        'statutory_verification': 'pending_primary_source_review',
        'source_references': list(RULE_SOURCE_REFERENCES),
    }


def evaluate_eway_bill_applicability(
    *,
    document_date,
    movement_type,
    from_state,
    to_state,
    goods_lines,
    additional_charges=(),
    exclude_exempt_goods=None,
):
    if not isinstance(document_date, date):
        raise ValueError('document_date must be a date.')
    if exclude_exempt_goods is not None and not isinstance(exclude_exempt_goods, bool):
        raise ValueError('exclude_exempt_goods must be a boolean or None.')
    has_exempt_goods = any(
        isinstance(line, dict) and line.get('is_exempt') is True
        for line in goods_lines
    )
    consignment_value = calculate_eway_bill_consignment_value(
        goods_lines,
        additional_charges,
        exclude_exempt_goods=exclude_exempt_goods is True,
    )
    result = _result('review_required', '', EWAY_BILL_RULE_VERSION)
    result['consignment_value'] = str(consignment_value)
    if has_exempt_goods and exclude_exempt_goods is None:
        result['reason'] = 'Legal treatment of exempt goods in this consignment requires source verification.'
        return result

    if movement_type == 'no_movement':
        result.update(status='not_applicable', reason='No physical movement of goods was declared.')
        return result
    supported_movements = {
        'supply', 'other_than_supply', 'job_work', 'import', 'export',
        'branch_transfer', 'sales_return', 'purchase_return',
    }
    if movement_type not in supported_movements:
        result['reason'] = 'Movement type is missing or not recognized; statutory review is required.'
        return result

    origin = str(from_state or '').strip().casefold()
    destination = str(to_state or '').strip().casefold()
    if not origin or not destination:
        result['reason'] = 'Dispatch and delivery states are required for applicability assessment.'
        return result
    if origin == destination:
        result['reason'] = 'Intra-state thresholds and state-specific exemptions require current rule verification.'
        return result

    if consignment_value > EWAY_BILL_GENERAL_THRESHOLD:
        result.update(
            status='applicable',
            reason='Inter-state consignment exceeds the general Rule 138 threshold; verify applicable exemptions and document conditions.',
        )
    else:
        result['reason'] = (
            'Below the general threshold, but mandatory movement cases and exemptions must be checked before concluding not applicable.'
        )
    return result


def evaluate_einvoice_applicability(
    *,
    document_date,
    document_type,
    recipient_type,
    pan_turnover_history,
    turnover_history_complete=False,
    supplier_registered=True,
    supplier_exempt=False,
    today=None,
):
    if not isinstance(document_date, date):
        raise ValueError('document_date must be a date.')
    if today is None:
        today = timezone.localdate()
    if not isinstance(today, date):
        raise ValueError('today must be a date.')

    result = _result('review_required', '', EINVOICE_RULE_VERSION)
    if not supplier_registered or supplier_exempt:
        result.update(status='not_applicable', reason='Supplier registration or exemption makes this supplier e-Invoice assessment inapplicable.')
        return result
    if document_type in {'bill_of_supply', 'financial_credit_note', 'imported_supplier_invoice'}:
        result.update(status='not_applicable', reason='This document type is not an issuer-generated e-Invoice document.')
        return result
    if document_type not in {'invoice', 'credit_note', 'debit_note'}:
        result['reason'] = 'Document type requires statutory classification before e-Invoice assessment.'
        return result
    if recipient_type == 'b2c':
        result.update(status='not_applicable', reason='B2C documents are outside this e-Invoice assessment.')
        return result
    if recipient_type not in {'b2b', 'export', 'sez', 'deemed_export', 'government'}:
        result['reason'] = 'Recipient or supply category requires statutory classification.'
        return result
    if document_date < date(2023, 8, 1):
        result.update(status='not_applicable', reason='The configured general ₹5 crore threshold rule is effective from 1 August 2023.')
        return result
    if not isinstance(pan_turnover_history, (list, tuple)):
        raise ValueError('PAN-level turnover history must be a list of financial-year records.')

    financial_year_start = document_date.year if document_date.month >= 4 else document_date.year - 1
    prior_turnovers = []
    for entry in pan_turnover_history:
        if not isinstance(entry, dict):
            raise ValueError('Each PAN turnover record must be an object.')
        year = entry.get('financial_year_start')
        if not isinstance(year, int) or year < 2017 or year >= financial_year_start:
            continue
        prior_turnovers.append(_amount(entry.get('aggregate_turnover'), 'PAN aggregate turnover'))

    if any(value >= EINVOICE_THRESHOLD for value in prior_turnovers):
        result['turnover_threshold_crossed'] = True
    elif turnover_history_complete:
        result.update(
            status='not_applicable',
            reason='Complete prior PAN-level turnover history is below the configured threshold.',
            turnover_threshold_crossed=False,
        )
        return result
    else:
        result['reason'] = 'Complete PAN-level aggregate turnover history is required before deciding non-applicability.'
        result['turnover_threshold_crossed'] = None
        return result

    result['status'] = 'applicable'
    result['reason'] = 'At least one prior financial year meets the configured PAN-level turnover threshold.'
    result['reporting_deadline'] = None
    if document_date >= date(2025, 4, 1) and any(
        value >= EINVOICE_REPORTING_RESTRICTION_THRESHOLD for value in prior_turnovers
    ):
        deadline = document_date + timedelta(days=30)
        result['reporting_deadline'] = deadline.isoformat()
        if today > deadline:
            result.update(
                status='blocked',
                reason='The configured 30-day reporting window has expired; do not attempt IRN generation.',
            )
    return result
