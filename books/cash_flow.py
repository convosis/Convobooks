from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Sum

from .models import Account, BankAccount, BankTransfer, FixedAsset, Journal, JournalItem


ZERO = Decimal('0.00')

_CASH_SUBTYPES = {
    'bank',
    'cash',
    'cash_and_cash_equivalents',
    'cash_equivalent',
    'cash_equivalents',
    'cash_in_hand',
    'checking_account',
    'current_account',
    'savings_account',
}
_OPERATING_TYPES = {
    'credit_note_refund',
    'expense',
    'mileage_claim_reimbursement',
    'payment_in',
    'payment_out',
    'retainer_payment',
    'retainer_payment_void',
    'retainer_refund',
}
_TRANSFER_TYPES = {'bank_transfer', 'cash_transfer', 'internal_transfer', 'transfer'}
_SUBTYPE_CLASSIFICATION = {
    'accrued_expenses': 'operating',
    'accrued_income': 'operating',
    'accounts_payable': 'operating',
    'accounts_receivable': 'operating',
    'bank_loan': 'financing',
    'borrowings': 'financing',
    'capital_asset': 'investing',
    'contra_revenue': 'operating',
    'cogs': 'operating',
    'customer_advance': 'operating',
    'deferred_revenue': 'operating',
    'dividend_income': 'investing',
    'dividends_received': 'investing',
    'dividends_paid': 'financing',
    'equity': 'financing',
    'fixed_asset': 'investing',
    'finance_cost': 'financing',
    'interest_expense': 'financing',
    'interest_income': 'investing',
    'interest_received': 'investing',
    'inventory': 'operating',
    'intangible_asset': 'investing',
    'investment': 'investing',
    'lease_liability': 'financing',
    'loan': 'financing',
    'loan_payable': 'financing',
    'long_term_borrowing': 'financing',
    'long_term_investment': 'investing',
    'long_term_liability': 'financing',
    'long_term_loan': 'financing',
    'operating_expense': 'operating',
    'operating_revenue': 'operating',
    'prepaid_expense': 'operating',
    'property_plant_equipment': 'investing',
    'retained_earnings': 'financing',
    'secured_loan': 'financing',
    'short_term_borrowing': 'financing',
    'tax_credit': 'operating',
    'tax_expense': 'operating',
    'tax_payable': 'operating',
    'tax_receivable': 'operating',
    'unsecured_loan': 'financing',
}
_SUBTYPE_ACCOUNT_TYPES = {
    'accrued_expenses': {'liability'},
    'accrued_income': {'asset'},
    'accounts_payable': {'liability'},
    'accounts_receivable': {'asset'},
    'bank_loan': {'liability'},
    'borrowings': {'liability'},
    'capital_asset': {'asset'},
    'contra_revenue': {'income'},
    'cogs': {'expense'},
    'customer_advance': {'liability'},
    'deferred_revenue': {'liability'},
    'dividend_income': {'income'},
    'dividends_received': {'income'},
    'dividends_paid': {'equity', 'liability'},
    'equity': {'equity'},
    'fixed_asset': {'asset'},
    'finance_cost': {'expense'},
    'interest_expense': {'expense'},
    'interest_income': {'income'},
    'interest_received': {'income'},
    'inventory': {'asset'},
    'intangible_asset': {'asset'},
    'investment': {'asset'},
    'lease_liability': {'liability'},
    'loan': {'liability'},
    'loan_payable': {'liability'},
    'long_term_borrowing': {'liability'},
    'long_term_investment': {'asset'},
    'long_term_liability': {'liability'},
    'long_term_loan': {'liability'},
    'operating_expense': {'expense'},
    'operating_revenue': {'income'},
    'prepaid_expense': {'asset'},
    'property_plant_equipment': {'asset'},
    'retained_earnings': {'equity'},
    'secured_loan': {'liability'},
    'short_term_borrowing': {'liability'},
    'tax_credit': {'asset'},
    'tax_expense': {'expense'},
    'tax_payable': {'liability'},
    'tax_receivable': {'asset'},
    'unsecured_loan': {'liability'},
}


def _normalized(value):
    return str(value or '').strip().lower().replace('-', '_').replace(' ', '_')


def _cash_account_ids(organization):
    asset_accounts = Account.objects.filter(
        organization=organization,
        account_type=Account.ASSET,
    )
    ids = set(
        asset_accounts.filter(sub_type__in=_CASH_SUBTYPES).values_list('pk', flat=True)
    )
    ids.update(
        asset_accounts.filter(code='1400', is_system=True).values_list('pk', flat=True)
    )
    ids.update(
        BankAccount.objects.filter(
            organization=organization,
            account_type__in={
                BankAccount.CASH,
                BankAccount.CHECKING,
                BankAccount.CURRENT,
                BankAccount.SAVINGS,
                'bank',
            },
            gl_account__organization=organization,
            gl_account__account_type=Account.ASSET,
        ).values_list('gl_account_id', flat=True)
    )
    return ids


def _journal_items(organization, cash_account_ids, start=None, end=None, business_location=None):
    items = JournalItem.objects.filter(
        journal__organization=organization,
        journal__status='published',
        account_id__in=cash_account_ids,
    )
    if start is not None:
        items = items.filter(journal__date__gte=start)
    if end is not None:
        items = items.filter(journal__date__lte=end)
    if business_location is not None:
        items = items.filter(journal__business_location=business_location)
    return items


def _cash_balance(organization, cash_account_ids, start=None, end=None, business_location=None):
    balances = _journal_items(
        organization, cash_account_ids, start, end, business_location
    ).aggregate(debits=Sum('debit'), credits=Sum('credit'))
    return (balances['debits'] or ZERO) - (balances['credits'] or ZERO)


def _unassigned_cash_balance(organization, cash_account_ids, end=None):
    items = _journal_items(organization, cash_account_ids, end=end).filter(
        journal__business_location__isnull=True,
    )
    balances = items.aggregate(debits=Sum('debit'), credits=Sum('credit'))
    return (balances['debits'] or ZERO) - (balances['credits'] or ZERO)


def dashboard_cash_summary(start, end, organization, business_location=None):
    """Return dashboard cash flows and month-end cash-equivalent ledger positions."""
    fy_start = date(end.year if end.month >= 4 else end.year - 1, 4, 1)
    months = []
    year, month = start.year, start.month
    while (year, month) <= (end.year, end.month):
        months.append((year, month))
        month += 1
        if month == 13:
            year, month = year + 1, 1

    if not organization:
        return {
            'fy_start': fy_start,
            'opening': ZERO,
            'incoming': ZERO,
            'outgoing': ZERO,
            'closing': ZERO,
            'in': [ZERO for _ in months],
            'out': [ZERO for _ in months],
            'net_position': [ZERO for _ in months],
        }

    cash_account_ids = _cash_account_ids(organization)
    opening = _cash_balance(
        organization, cash_account_ids, end=fy_start - timedelta(days=1),
        business_location=business_location,
    )
    first_ledger_date = min(start, fy_start)
    running = _cash_balance(
        organization, cash_account_ids, end=first_ledger_date - timedelta(days=1),
        business_location=business_location,
    )
    items = JournalItem.objects.filter(
        journal__organization=organization,
        journal__status='published',
        journal__date__range=(first_ledger_date, end),
        account_id__in=cash_account_ids,
    )
    if business_location is not None:
        items = items.filter(journal__business_location=business_location)
    journal_movements = items.values(
        'journal_id', 'journal__date', 'journal__entry_type',
    ).annotate(debits=Sum('debit'), credits=Sum('credit')).order_by(
        'journal__date', 'journal_id',
    )

    monthly_net = defaultdict(lambda: ZERO)
    monthly_in = defaultdict(lambda: ZERO)
    monthly_out = defaultdict(lambda: ZERO)
    fy_incoming = ZERO
    fy_outgoing = ZERO
    for movement in journal_movements:
        movement_date = movement['journal__date']
        month_key = (movement_date.year, movement_date.month)
        debits = movement['debits'] or ZERO
        credits = movement['credits'] or ZERO
        monthly_net[month_key] += debits - credits
        entry_type = _normalized(movement['journal__entry_type'])
        if entry_type in _TRANSFER_TYPES or entry_type == 'currency_adjustment':
            continue
        if fy_start <= movement_date <= end:
            fy_incoming += debits
            fy_outgoing += credits
        if start <= movement_date <= end:
            monthly_in[month_key] += debits
            monthly_out[month_key] += credits

    chart_start = first_ledger_date
    chart_month = (chart_start.year, chart_start.month)
    chart_end = (end.year, end.month)
    month_positions = {}
    while chart_month <= chart_end:
        running += monthly_net[chart_month]
        month_positions[chart_month] = running
        chart_month = (chart_month[0] + (1 if chart_month[1] == 12 else 0),
                       1 if chart_month[1] == 12 else chart_month[1] + 1)

    return {
        'fy_start': fy_start,
        'opening': opening,
        'incoming': fy_incoming,
        'outgoing': fy_outgoing,
        'closing': running,
        'in': [monthly_in[key] for key in months],
        'out': [monthly_out[key] for key in months],
        'net_position': [month_positions.get(key, ZERO) for key in months],
    }


def _account_classification(account):
    subtype = _normalized(account.sub_type)
    category = _SUBTYPE_CLASSIFICATION.get(subtype)
    if category and account.account_type in _SUBTYPE_ACCOUNT_TYPES[subtype]:
        return category
    return None


def calculate_cash_flow(start, end, organization, business_location=None):
    """Calculate cash flows from published GL entries, keeping unknown flows visible."""
    if not organization:
        return {
            'start': start,
            'end': end,
            'opening_cash_balance': ZERO,
            'closing_cash_balance': ZERO,
            'net_change_in_cash': ZERO,
            'net_cash_from_operating_activities': ZERO,
            'investing_activities': ZERO,
            'financing_activities': ZERO,
            'exchange_rate_effects': ZERO,
            'unclassified_cash_movements': ZERO,
            'reconciliation_difference': ZERO,
            'unclassified_journals': [],
            'warnings': [{
                'code': 'organization_unavailable',
                'message': 'An organization is required to calculate this report.',
            }],
        }

    cash_account_ids = _cash_account_ids(organization)
    opening = _cash_balance(
        organization, cash_account_ids, end=start - timedelta(days=1),
        business_location=business_location,
    )
    closing = _cash_balance(
        organization, cash_account_ids, end=end,
        business_location=business_location,
    )
    period_journals = Journal.objects.filter(
        organization=organization,
        status='published',
        date__range=(start, end),
    ).prefetch_related('items__account').order_by('date', 'id')
    if business_location is not None:
        period_journals = period_journals.filter(business_location=business_location)

    totals = defaultdict(lambda: ZERO)
    legacy_totals = defaultdict(lambda: ZERO)
    unclassified_journals = []
    foreign_currency_journals = []
    cash_account_map = {}

    if cash_account_ids:
        cash_account_map = Account.objects.in_bulk(cash_account_ids)

    for journal in period_journals:
        lines = list(journal.items.all())
        cash_lines = [line for line in lines if line.account_id in cash_account_ids]
        if not cash_lines:
            continue
        cash_movement = sum(
            (line.debit - line.credit for line in cash_lines),
            ZERO,
        )
        if cash_movement == ZERO:
            continue

        entry_type = _normalized(journal.entry_type)
        if entry_type == 'currency_adjustment':
            totals['exchange_rate_effects'] += cash_movement
            continue

        base_currency = (organization.base_currency or 'INR').strip().upper()
        journal_currency = (journal.currency or base_currency).strip().upper()
        if journal_currency != base_currency:
            foreign_currency_journals.append({
                'number': journal.number,
                'date': journal.date.isoformat(),
                'currency': journal_currency,
                'amount': cash_movement,
            })

        if entry_type in _OPERATING_TYPES:
            totals['operating'] += cash_movement
            if entry_type == 'payment_in':
                legacy_totals['customer_receipts'] += cash_movement
            elif entry_type == 'payment_out':
                legacy_totals['supplier_payments'] += cash_movement
            elif entry_type in {'expense', 'mileage_claim_reimbursement'}:
                legacy_totals['operating_expenses'] += cash_movement
            continue

        if entry_type == 'fixed_asset_disposal':
            totals['investing'] += cash_movement
            continue

        non_cash_lines = [line for line in lines if line.account_id not in cash_account_ids]
        if entry_type in _TRANSFER_TYPES:
            unknown_accounts = [
                (line.account, line.credit - line.debit) for line in non_cash_lines
                if line.debit != ZERO or line.credit != ZERO
            ]
            category_amounts = {}
        else:
            category_amounts = defaultdict(lambda: ZERO)
            unknown_accounts = []
            for line in non_cash_lines:
                if line.debit == ZERO and line.credit == ZERO:
                    continue
                category = _account_classification(line.account)
                amount = line.credit - line.debit
                if category:
                    category_amounts[category] += amount
                else:
                    unknown_accounts.append((line.account, amount))

        for category, amount in category_amounts.items():
            totals[category] += amount

        unclassified_amount = sum((amount for _, amount in unknown_accounts), ZERO)
        if entry_type in _TRANSFER_TYPES and cash_movement != ZERO:
            unclassified_amount = cash_movement
        elif not non_cash_lines:
            unclassified_amount = cash_movement
        else:
            classified_amount = sum(category_amounts.values(), ZERO)
            unclassified_amount += cash_movement - classified_amount - unclassified_amount
        if unclassified_amount != ZERO or unknown_accounts:
            totals['unclassified'] += unclassified_amount
            unclassified_journals.append({
                'journal_number': journal.number,
                'date': journal.date.isoformat(),
                'entry_type': journal.entry_type,
                'amount': unclassified_amount,
                'accounts': [
                    {
                        'code': account.code,
                        'sub_type': account.sub_type,
                        'amount': amount,
                    }
                    for account, amount in unknown_accounts
                ],
            })

    warnings = []
    if not cash_account_ids:
        warnings.append({
            'code': 'cash_accounts_unavailable',
            'message': 'No eligible cash, bank, or cash-equivalent GL accounts were identified.',
        })
    if unclassified_journals:
        warnings.append({
            'code': 'unclassified_cash_movements',
            'message': 'Some cash movements could not be classified from journal and account metadata.',
            'count': len(unclassified_journals),
            'amount': totals['unclassified'],
        })
    if foreign_currency_journals:
        warnings.append({
            'code': 'foreign_currency_without_cash_flow_rate',
            'message': 'Foreign-currency journal cash movements lack a transaction-level exchange rate; ledger amounts are shown without retranslation.',
            'count': len(foreign_currency_journals),
        })
    fixed_asset_count = FixedAsset.objects.filter(
        organization=organization,
        purchase_date__range=(start, end),
    ).count()
    if fixed_asset_count:
        warnings.append({
            'code': 'fixed_asset_register_not_linked',
            'message': 'Fixed-asset register entries are not linked to acquisition journals; verify their corresponding GL purchase entries.',
            'count': fixed_asset_count,
        })
    if business_location is not None:
        transfers = BankTransfer.objects.filter(
            organization=organization,
            date__range=(start, end),
        )
        transfer_count = transfers.count()
        if transfer_count:
            warnings.append({
                'code': 'unassigned_branch_transfers',
                'message': 'Bank transfers have no branch assignment and are excluded from this branch report.',
                'count': transfer_count,
                'amount': transfers.aggregate(amount=Sum('amount'))['amount'] or ZERO,
            })
    if business_location is not None and cash_account_ids:
        unassigned_opening = _unassigned_cash_balance(
            organization, cash_account_ids, end=start - timedelta(days=1),
        )
        unassigned_closing = _unassigned_cash_balance(
            organization, cash_account_ids, end=end,
        )
        unassigned_period = unassigned_closing - unassigned_opening
        if unassigned_opening != ZERO or unassigned_period != ZERO:
            warnings.append({
                'code': 'unassigned_branch_cash',
                'message': 'Cash movements without a branch are excluded from this branch report.',
                'opening_balance': unassigned_opening,
                'period_change': unassigned_period,
            })

    net_change = closing - opening
    classified = totals['operating'] + totals['investing'] + totals['financing']
    reconciliation_difference = (
        net_change - classified - totals['exchange_rate_effects'] - totals['unclassified']
    )
    receipts = max(ZERO, legacy_totals['customer_receipts'])
    supplier_payments = max(ZERO, -legacy_totals['supplier_payments'])
    operating_expenses = max(ZERO, -legacy_totals['operating_expenses'])
    return {
        'start': start,
        'end': end,
        'opening_cash_balance': opening,
        'closing_cash_balance': closing,
        'cash_receipts_from_customers': receipts,
        'cash_paid_to_suppliers': supplier_payments,
        'cash_paid_for_operating_expenses': operating_expenses,
        'other_operating_activities': (
            totals['operating'] - receipts + supplier_payments + operating_expenses
        ),
        'net_cash_from_operating_activities': totals['operating'],
        'investing_activities': totals['investing'],
        'financing_activities': totals['financing'],
        'exchange_rate_effects': totals['exchange_rate_effects'],
        'classified_net_cash_flow': classified,
        'unclassified_cash_movements': totals['unclassified'],
        'net_change_in_cash': net_change,
        'reconciliation_difference': reconciliation_difference,
        'unclassified_journals': unclassified_journals,
        'foreign_currency_journals': foreign_currency_journals,
        'cash_accounts': [
            {'code': account.code, 'sub_type': account.sub_type}
            for account in cash_account_map.values()
        ],
        'warnings': warnings,
    }
