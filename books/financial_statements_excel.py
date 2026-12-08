from copy import copy
from decimal import Decimal
from pathlib import Path
from io import BytesIO
import re

from django.utils import timezone
from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

from . import services


Z = Decimal('0.00')
MASTER_TEMPLATE = Path(__file__).resolve().parent / 'templates' / 'financial_statements_master.xlsx'
SHEET_NAMES = (
    'Trial Balance',
    'Profit & Loss',
    'Balance Sheet',
    'P&L (Horizontal)',
    'Balance Sheet (Horizontal)',
)


def _money(value):
    return float(Decimal(str(value or 0)).quantize(Decimal('0.01')))


def _copy_row_style(source_row, target_row, sheet):
    sheet.row_dimensions[target_row].height = sheet.row_dimensions[source_row].height
    for column in range(1, sheet.max_column + 1):
        source = sheet.cell(source_row, column)
        target = sheet.cell(target_row, column)
        if source.has_style:
            target._style = copy(source._style)
        if source.number_format:
            target.number_format = source.number_format
        target.font = copy(source.font)
        target.fill = copy(source.fill)
        target.border = copy(source.border)
        target.alignment = copy(source.alignment)
        target.protection = copy(source.protection)


def _clear_rows(sheet, first, last):
    for row in range(first, last + 1):
        for column in range(1, sheet.max_column + 1):
            sheet.cell(row, column).value = None


def _insert_detail_rows(sheet, start_row, count, style_row):
    if count <= 0:
        return
    sheet.insert_rows(start_row, count)
    for row in range(start_row, start_row + count):
        _copy_row_style(style_row, row, sheet)


def _set_company_and_period(workbook, org, as_of, start, end):
    company = (getattr(org, 'name', '') or getattr(org, 'display_name', '') or 'Organization').strip()
    period_text = f'{end.strftime("%d %B %Y")}'
    if hasattr(start, 'strftime'):
        start_text = start.strftime('%d %B %Y')
    else:
        start_text = str(start)
    workbook['Trial Balance']['A1'] = company
    workbook['Trial Balance']['A2'] = f'Trial Balance as at {period_text}  (Amount in ₹)'
    workbook['Profit & Loss']['A1'] = company
    workbook['Profit & Loss']['A2'] = f'Statement of Profit and Loss for the year ended {period_text}  (Amount in ₹)'
    workbook['Balance Sheet']['A1'] = company
    workbook['Balance Sheet']['A2'] = f'Balance Sheet as at {period_text}  (Amount in ₹)'
    workbook['P&L (Horizontal)']['A1'] = company
    workbook['P&L (Horizontal)']['A2'] = f'Trading and Profit & Loss Account for the year ended {period_text}  (Horizontal Format, Amount in ₹)'
    workbook['Balance Sheet (Horizontal)']['A1'] = company
    workbook['Balance Sheet (Horizontal)']['A2'] = f'Balance Sheet as at {period_text}  (Horizontal Format, Amount in ₹)'


def _populate_trial_balance(sheet, trial, account_names=None):
    accounts = trial['accounts']
    extra = max(0, len(accounts) - 38)
    if extra:
        sheet.insert_rows(43, extra)
        for row in range(43, 43 + extra):
            _copy_row_style(42, row, sheet)
    _clear_rows(sheet, 5, 42)
    for row_number, account in enumerate(accounts, start=5):
        sheet.cell(row_number, 1).value = account.get('code') or ''
        sheet.cell(row_number, 2).value = account.get('name') or ''
        sheet.cell(row_number, 3).value = account.get('account_group') or account.get('type') or ''
        debit = account.get('debit') or Z
        credit = account.get('credit') or Z
        sheet.cell(row_number, 4).value = _money(debit)
        sheet.cell(row_number, 5).value = _money(credit)
    total_row = 43 + extra
    if extra:
        sheet['B43'] = 'Total'
    sheet.cell(total_row, 2).value = 'Total'
    sheet.cell(total_row, 4).value = f'=SUM(D5:D{total_row - 1})'
    sheet.cell(total_row, 5).value = f'=SUM(E5:E{total_row - 1})'
    difference_row = total_row + 2
    sheet.cell(difference_row, 2).value = 'Difference (Debit − Credit) – should be 0'
    sheet.cell(difference_row, 4).value = f'=D{total_row}-E{total_row}'
    return {str(account.get('code')): 5 + index for index, account in enumerate(accounts)}


def _populate_vertical_pnl(workbook, pnl):
    sheet = workbook['Profit & Loss']
    revenue = pnl['revenue_from_operations']
    other_income = pnl['other_income']
    cogs = pnl['cogs']
    categorized = pnl['categorized_expenses']
    employee = categorized['employee_benefits']
    finance = categorized['finance_costs']
    depreciation = categorized['depreciation']
    other = categorized['other_expenses']

    sheet['B6'] = _money(pnl['total_revenue_from_operations'])
    sheet['B8'] = _money(pnl['total_revenue_from_operations'])
    sheet['B10'] = _money(pnl['total_other_income'])
    sheet['B12'] = _money(pnl['total_other_income'])
    sheet['B13'] = _money(pnl['total_income'])
    sheet['B16'] = _money(pnl['total_cogs'])
    sheet['B17'] = _money(sum((row['amount'] for row in employee), Z))
    sheet['B18'] = _money(sum((row['amount'] for row in finance), Z))
    sheet['B19'] = _money(sum((row['amount'] for row in depreciation), Z))
    sheet['B20'] = _money(sum((row['amount'] for row in other), Z))
    sheet['B21'] = _money(pnl['total_expenses'])
    sheet['B23'] = _money(pnl['profit_before_tax'])
    sheet['B24'] = _money(pnl['total_current_tax_expense'])
    sheet['B25'] = _money(pnl['net_profit'])
    sheet['B28'] = _money(pnl['gross_profit'])
    sheet['B29'] = float(pnl['gross_profit_margin']) / 100 if pnl['gross_profit_margin'] else 0
    sheet['B30'] = float(pnl['net_profit_margin']) / 100 if pnl['net_profit_margin'] else 0
    sheet['B29'].number_format = '0.00%'
    sheet['B30'].number_format = '0.00%'

    # Preserve the five report sections while replacing sample account detail rows.
    for row in range(6, 8):
        sheet.cell(row, 1).value = None
        sheet.cell(row, 2).value = None
    for index, row in enumerate(revenue, start=6):
        sheet.cell(index, 1).value = f'      {row["name"]}'
        sheet.cell(index, 2).value = _money(row['amount'])
    for row in range(10, 12):
        sheet.cell(row, 1).value = None
        sheet.cell(row, 2).value = None
    for index, row in enumerate(other_income, start=10):
        sheet.cell(index, 1).value = f'      {row["name"]}'
        sheet.cell(index, 2).value = _money(row['amount'])

    for row in range(33, 42):
        sheet.cell(row, 1).value = None
        sheet.cell(row, 2).value = None
    for index, row in enumerate(other, start=33):
        sheet.cell(index, 1).value = f'      {row["name"]}'
        sheet.cell(index, 2).value = _money(row['amount'])
    sheet['B42'] = _money(sum((row['amount'] for row in other), Z))


def _populate_balance_sheet(workbook, balance):
    sheet = workbook['Balance Sheet']
    assets = balance['assets']
    liabilities = balance['liabilities']
    equity = balance['equity']
    shareholders = [row for row in equity if row['name'] != 'Current Period Net Earnings']
    earnings = [row for row in equity if row['name'] == 'Current Period Net Earnings']

    # Clear existing detail ranges; fixed section rows remain in the template.
    for row in range(7, 10):
        sheet.cell(row, 1).value = None
        sheet.cell(row, 2).value = None
    for index, row in enumerate(shareholders, start=7):
        sheet.cell(index, 1).value = f'      {row["name"]}'
        sheet.cell(index, 2).value = _money(row['amount'])
    earnings_amount = sum((row['amount'] for row in earnings), Z)
    sheet['A9'] = '      Add: Profit for the Year'
    sheet['B9'] = _money(earnings_amount)

    non_current_liab = [row for row in liabilities if row['statement_section'] == 'non_current_liabilities']
    current_liab = [row for row in liabilities if row['statement_section'] == 'current_liabilities']
    for row in range(12, 19):
        sheet.cell(row, 1).value = None
        sheet.cell(row, 2).value = None
    for index, row in enumerate(non_current_liab, start=12):
        sheet.cell(index, 1).value = f'      {row["name"]}'
        sheet.cell(index, 2).value = _money(row['amount'])
    current_start = 14
    for index, row in enumerate(current_liab, start=current_start):
        sheet.cell(index, 1).value = f'      {row["name"]}'
        sheet.cell(index, 2).value = _money(row['amount'])

    fixed_assets = [row for row in assets if row['statement_section'] == 'non_current_assets']
    current_assets = [row for row in assets if row['statement_section'] == 'current_assets']
    fixed_amount = sum((row['amount'] for row in fixed_assets), Z)
    accum = sum((row['amount'] for row in assets if row['sub_type'] == 'accumulated_depreciation'), Z)
    net_fixed = fixed_amount - abs(accum)

    sheet['B24'] = _money(fixed_amount)
    sheet['B25'] = _money(-abs(accum))
    sheet['B26'] = _money(net_fixed)
    for row in range(28, 34):
        sheet.cell(row, 1).value = None
        sheet.cell(row, 2).value = None
    for index, row in enumerate(current_assets, start=28):
        sheet.cell(index, 1).value = f'      {row["name"]}'
        sheet.cell(index, 2).value = _money(row['amount'])

    sheet['B10'] = _money(sum((row['amount'] for row in shareholders), Z) + earnings_amount)
    sheet['B19'] = _money(sum((row['amount'] for row in current_liab), Z))
    sheet['B20'] = _money(sum((row['amount'] for row in shareholders), Z) + earnings_amount + sum((row['amount'] for row in non_current_liab), Z) + sum((row['amount'] for row in current_liab), Z))
    sheet['B34'] = _money(sum((row['amount'] for row in current_assets), Z))
    sheet['B35'] = _money(net_fixed + sum((row['amount'] for row in current_assets), Z))
    sheet['B37'] = _money(balance['total_assets'] - balance['total_liabilities_and_equity'])


def _populate_horizontal_pnl(sheet, pnl):
    categorized = pnl['categorized_expenses']
    employee = sum((row['amount'] for row in categorized['employee_benefits']), Z)
    finance = sum((row['amount'] for row in categorized['finance_costs']), Z)
    depreciation = sum((row['amount'] for row in categorized['depreciation']), Z)
    other = categorized['other_expenses']
    sheet['B6'] = _money(pnl['total_cogs'])
    sheet['B7'] = _money(pnl['gross_profit'])
    operating = pnl['revenue_from_operations']
    sheet['E6'] = _money(operating[0]['amount'] if operating else 0)
    sheet['E7'] = _money(operating[1]['amount'] if len(operating) > 1 else 0)
    sheet['B9'] = _money(pnl['total_cogs'] + pnl['gross_profit'])
    sheet['E9'] = _money(pnl['total_revenue_from_operations'])
    sheet['B12'] = _money(employee)
    sheet['B13'] = _money(sum((row['amount'] for row in other if 'Rent' in row['name']), Z))
    sheet['B14'] = _money(sum((row['amount'] for row in other if 'Electricity' in row['name']), Z))
    sheet['B15'] = _money(sum((row['amount'] for row in other if 'Telephone' in row['name'] or 'Internet' in row['name']), Z))
    sheet['B16'] = _money(sum((row['amount'] for row in other if 'Advertising' in row['name']), Z))
    sheet['B17'] = _money(sum((row['amount'] for row in other if 'Professional' in row['name'] or 'Consultancy' in row['name']), Z))
    sheet['B18'] = _money(sum((row['amount'] for row in other if 'Travel' in row['name'] or 'Conveyance' in row['name']), Z))
    sheet['B19'] = _money(sum((row['amount'] for row in other if 'Printing' in row['name'] or 'Stationery' in row['name']), Z))
    sheet['B20'] = _money(sum((row['amount'] for row in other if 'Repairs' in row['name'] or 'Maintenance' in row['name']), Z))
    sheet['B21'] = _money(sum((row['amount'] for row in other if 'Bank' in row['name'] or 'Charges' in row['name']), Z))
    sheet['B22'] = _money(depreciation)
    sheet['B23'] = _money(finance)
    sheet['B24'] = _money(pnl['total_current_tax_expense'])
    sheet['B25'] = _money(pnl['net_profit'])
    sheet['E12'] = _money(pnl['gross_profit'])
    sheet['E13'] = _money(pnl['total_other_income'] - sum((row['amount'] for row in pnl['other_income'] if 'Discount' in row['name']), Z))
    sheet['E14'] = _money(sum((row['amount'] for row in pnl['other_income'] if 'Discount' in row['name']), Z))
    sheet['B27'] = _money(pnl['total_expenses'] + pnl['net_profit'])
    sheet['E27'] = _money(pnl['gross_profit'] + pnl['total_other_income'])


def _populate_horizontal_balance_sheet(workbook, balance):
    sheet = workbook['Balance Sheet (Horizontal)']
    for row in range(6, 10):
        sheet.cell(row, 6).value = Z
    for row in range(12, 19):
        sheet.cell(row, 6).value = Z
    for row in range(11, 16):
        sheet.cell(row, 2).value = Z
    sheet['F10'] = Z
    sheet['G10'] = Z
    sheet['G18'] = Z
    equity = [row for row in balance['equity'] if row['name'] != 'Current Period Net Earnings']
    earnings = sum((row['amount'] for row in balance['equity'] if row['name'] == 'Current Period Net Earnings'), Z)
    share_capital = sum((row['amount'] for row in equity if 'Share Capital' in row['name']), Z)
    opening_reserve = sum((row['amount'] for row in equity if 'Share Capital' not in row['name']), Z)
    sheet['C5'] = _money(share_capital)
    sheet['B7'] = _money(opening_reserve)
    sheet['B8'] = _money(earnings)
    sheet['C8'] = _money(opening_reserve + earnings)
    sheet['C9'] = _money(sum((row['amount'] for row in balance['liabilities'] if row['statement_section'] == 'non_current_liabilities'), Z))
    sheet['C15'] = _money(sum((row['amount'] for row in balance['liabilities'] if row['statement_section'] == 'current_liabilities'), Z))

    assets = balance['assets']
    fixed = [row for row in assets if row['statement_section'] == 'non_current_assets']
    accum = sum((row['amount'] for row in fixed if row['sub_type'] == 'accumulated_depreciation'), Z)
    fixed = [row for row in fixed if row['sub_type'] != 'accumulated_depreciation']
    for index, row in enumerate(fixed[:4], start=6):
        sheet.cell(index, 6).value = _money(row['amount'])
    sheet['F10'] = _money(-abs(accum))
    fixed_total = sum((row['amount'] for row in fixed), Z) - abs(accum)
    sheet['G10'] = _money(fixed_total)

    current = [row for row in assets if row['statement_section'] == 'current_assets']
    for index, row in enumerate(current, start=12):
        if index <= 18:
            sheet.cell(index, 6).value = _money(row['amount'])
    sheet['G18'] = _money(sum((row['amount'] for row in current), Z))

    liabilities = balance['liabilities']
    current_liabilities = [row for row in liabilities if row['statement_section'] == 'current_liabilities']
    for index, row in enumerate(current_liabilities, start=11):
        if index <= 15:
            sheet.cell(index, 2).value = _money(row['amount'])
    sheet['C15'] = _money(sum((row['amount'] for row in current_liabilities), Z))
    sheet['G20'] = _money(balance['total_assets'])
    sheet['C20'] = _money(balance['total_liabilities_and_equity'])
    sheet['C22'] = _money(balance['total_assets'] - balance['total_liabilities_and_equity'])


def build_financial_statements_excel(org, as_of=None, start=None, end=None, business_location=None, report=None, worksheet=None, complete=True):
    if not MASTER_TEMPLATE.exists():
        raise FileNotFoundError('Financial statement master template is missing.')
    as_of = as_of or timezone.localdate()
    end = end or as_of
    start = start or end.replace(month=1, day=1)

    trial = services.trial_balance_report(as_of, org=org, business_location=business_location)
    pnl = services.profit_and_loss_report(start, end, org=org, business_location=business_location)
    balance = services.balance_sheet_report(as_of, org=org, business_location=business_location)

    workbook = load_workbook(MASTER_TEMPLATE)
    _set_company_and_period(workbook, org, as_of, start, end)

    account_row_map = _populate_trial_balance(workbook['Trial Balance'], trial)
    _populate_vertical_pnl(workbook, pnl)
    _populate_balance_sheet(workbook, balance)
    _populate_horizontal_pnl(workbook['P&L (Horizontal)'], pnl)
    _populate_horizontal_balance_sheet(workbook, balance)

    if complete:
        vertical_pnl = workbook['Profit & Loss']
        vertical_pnl['B8'] = '=SUM(B6:B7)'
        vertical_pnl['B12'] = '=SUM(B10:B11)'
        vertical_pnl['B13'] = '=B8+B12'
        vertical_pnl['B21'] = '=SUM(B16:B20)'
        vertical_pnl['B23'] = '=B13-B21'
        vertical_pnl['B25'] = '=B23-B24'
        vertical_pnl['B28'] = '=B8-B16'
        vertical_pnl['B29'] = '=IFERROR(B28/B8,0)'
        vertical_pnl['B30'] = '=IFERROR(B25/B8,0)'
        vertical_pnl['B42'] = '=SUM(B33:B41)'

        bs = workbook['Balance Sheet']
        bs['B9'] = "='Profit & Loss'!B25"
        bs['B10'] = '=SUM(B7:B9)'
        bs['B19'] = '=SUM(B14:B18)'
        bs['B20'] = '=B10+B12+B19'
        bs['B34'] = '=SUM(B28:B33)'
        bs['B35'] = '=B26+B34'
        bs['B37'] = '=B35-B20'

        horizontal_pnl = workbook['P&L (Horizontal)']
        horizontal_pnl['B9'] = '=SUM(B6:B7)'
        horizontal_pnl['E9'] = '=SUM(E6:E7)'
        horizontal_pnl['B27'] = '=SUM(B12:B25)'
        horizontal_pnl['E27'] = '=SUM(E12:E25)'

        horizontal_bs = workbook['Balance Sheet (Horizontal)']
        horizontal_bs['B8'] = "='P&L (Horizontal)'!B25"
        horizontal_bs['C8'] = '=B7+B8'
        horizontal_bs['C20'] = '=SUM(C5:C18)'
        horizontal_bs['G20'] = '=SUM(G5:G18)'
        horizontal_bs['C22'] = '=C20-G20'

    if not complete:
        selected = worksheet or report
        aliases = {
            'trial-balance': 'Trial Balance',
            'profit-loss': 'Profit & Loss',
            'balance-sheet': 'Balance Sheet',
            'pnl-horizontal': 'P&L (Horizontal)',
            'horizontal-profit-loss': 'P&L (Horizontal)',
            'balance-sheet-horizontal': 'Balance Sheet (Horizontal)',
            'horizontal-balance-sheet': 'Balance Sheet (Horizontal)',
        }
        sheet_name = aliases.get(selected, selected if selected in SHEET_NAMES else 'Trial Balance')
        for name in list(workbook.sheetnames):
            if name != sheet_name:
                workbook.remove(workbook[name])

    workbook.calculation.fullCalcOnLoad = True
    workbook.calculation.forceFullCalc = True
    workbook.calculation.calcMode = 'auto'
    output = BytesIO()
    workbook.save(output)
    return output.getvalue()
