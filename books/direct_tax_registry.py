from django.db import transaction

from .models import DirectTaxRule, DirectTaxRuleSet


_LEGACY_CANDIDATES = [
    {
        'tax_type': 'tds',
        'section': '194C',
        'name': 'Payment to Contractors',
        'rate_label': '1% / 2%',
        'rates': [1, 2],
        'threshold': '₹30,000 / ₹1,00,000',
    },
    {
        'tax_type': 'tds',
        'section': '194J',
        'name': 'Fees for Professional / Technical Services',
        'rate_label': '2% / 10%',
        'rates': [2, 10],
        'threshold': '₹30,000',
    },
    {
        'tax_type': 'tds',
        'section': '194I',
        'name': 'Rent on Land, Building, or Furniture',
        'rate_label': '10%',
        'rates': [10],
        'threshold': '₹2,40,000',
    },
    {
        'tax_type': 'tds',
        'section': '194H',
        'name': 'Commission or Brokerage',
        'rate_label': '5%',
        'rates': [5],
        'threshold': '₹15,000',
    },
    {
        'tax_type': 'tds',
        'section': '194Q',
        'name': 'Purchase of Goods',
        'rate_label': '0.1%',
        'rates': [0.1],
        'threshold': '₹50,00,000',
    },
    {
        'tax_type': 'tds',
        'section': '194A',
        'name': 'Interest other than Interest on Securities',
        'rate_label': '10%',
        'rates': [10],
        'threshold': '₹40,000',
    },
    {
        'tax_type': 'tcs',
        'section': '206C(1)',
        'name': 'TCS on Alcoholic Liquor / Timber / Minerals',
        'rate_label': '1% - 5%',
        'threshold': 'Nil',
    },
    {
        'tax_type': 'tcs',
        'section': '206C(1G)',
        'name': 'TCS on Foreign Remittance under LRS / Overseas Tour',
        'rate_label': '5% / 20%',
        'threshold': '₹7,00,000',
    },
    {
        'tax_type': 'tcs',
        'section': '206C(1H)',
        'name': 'Legacy sale-of-goods TCS candidate (historical review only)',
        'rate_label': '',
        'threshold': 'Pending source verification',
        'conditions': {'review_category': 'historical_candidate'},
    },
]

_LEGACY_SOURCE = {
    'title': 'Legacy ConvosisBooks estimate; not an authoritative statutory citation',
    'status': 'Requires primary-source verification and CA approval',
}


@transaction.atomic
def ensure_pending_rule_set(organization):
    rule_set = DirectTaxRuleSet.objects.filter(organization=organization).order_by('-version').first()
    if rule_set:
        return rule_set

    rule_set, created = DirectTaxRuleSet.objects.get_or_create(
        organization=organization,
        version=1,
        defaults={
            'title': 'Legacy direct-tax estimate candidates',
            'legal_framework': 'Income-tax rules pending primary-source and CA verification',
            'status': DirectTaxRuleSet.STATUS_PENDING,
            'source_references': [
                {
                    'title': 'Income Tax Department portal',
                    'url': 'https://www.incometax.gov.in/iec/foportal/',
                    'status': 'Primary statutory citations not yet verified',
                },
            ],
            'review_notes': (
                'Rates and thresholds are imported from existing application estimates only. '
                'They are not verified statutory rules, must not be represented as compliant, '
                'and remain non-enforcing until supported by primary sources and approved by a CA.'
            ),
            'automatic_posting_enabled': False,
        },
    )
    if not created:
        return rule_set

    for candidate in _LEGACY_CANDIDATES:
        source_references = candidate.get('source_references') or [_LEGACY_SOURCE]
        threshold = candidate.get('threshold')
        DirectTaxRule.objects.create(
            rule_set=rule_set,
            tax_type=candidate['tax_type'],
            section=candidate['section'],
            name=candidate['name'],
            rate_label=candidate.get('rate_label', ''),
            rates=candidate.get('rates', []),
            thresholds=[{'display': threshold, 'amount': None}] if threshold else [],
            conditions={
                'verification_status': 'pending',
                **candidate.get('conditions', {}),
            },
            taxable_base={'verification_status': 'pending'},
            effective_to=candidate.get('effective_to'),
            verification_status=candidate.get('verification_status', 'pending'),
            source_references=source_references,
        )
    return rule_set


def serialize_rule(rule):
    thresholds = rule.thresholds if isinstance(rule.thresholds, list) else []
    threshold = next(
        (item.get('display', '') for item in thresholds if isinstance(item, dict)),
        '',
    )
    return {
        'tax_type': rule.tax_type,
        'section': rule.section,
        'name': rule.name,
        'rate': rule.rate_label,
        'rate_label': rule.rate_label,
        'rates': rule.rates if isinstance(rule.rates, list) else [],
        'threshold': threshold,
        'thresholds': thresholds,
        'conditions': rule.conditions if isinstance(rule.conditions, dict) else {},
        'taxable_base': rule.taxable_base,
        'effective_from': rule.effective_from,
        'effective_to': rule.effective_to,
        'verification_status': rule.verification_status,
        'source_references': rule.source_references,
    }


def serialize_rule_set(rule_set):
    rules = [serialize_rule(rule) for rule in rule_set.rules.all()]
    return {
        'id': rule_set.pk,
        'version': rule_set.version,
        'title': rule_set.title,
        'legal_framework': rule_set.legal_framework,
        'effective_from': rule_set.effective_from,
        'effective_to': rule_set.effective_to,
        'status': rule_set.status,
        'source_references': rule_set.source_references,
        'review_notes': rule_set.review_notes,
        'automatic_posting_enabled': False,
        'rules': rules,
        'created_at': rule_set.created_at,
        'updated_at': rule_set.updated_at,
    }
