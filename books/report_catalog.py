"""Report navigation metadata for reports backed by the accounting API."""

REPORT_CATEGORIES = (
    'Business Overview',
    'Sales',
    'Inventory',
    'Advanced Inventory',
    'Inventory Valuation',
    'Location',
    'Receivables',
    'Retention',
    'Payments Received',
    'Recurring Invoices',
    'Payables',
    'Purchases and Expenses',
    'Taxes',
    'Banking',
    'Projects and Timesheet',
    'Accountant',
    'Budgets',
    'Currency',
    'Activity',
    'Automation',
)


def _report(key, name, category, endpoint, route, default_enabled=True):
    return {
        'key': key,
        'name': name,
        'category': category,
        'endpoint': endpoint,
        'route': route,
        'created_by': 'System Generated',
        'default_enabled': default_enabled,
    }


REPORT_CATALOG = (
    _report('profit-loss', 'Profit and Loss', 'Business Overview', 'profit-loss', '#/reports/business-overview'),
    _report('profit-loss-schedule-iii', 'Profit and Loss (Schedule III)', 'Business Overview', 'profit-loss-schedule-iii', '#/reports/business-overview', False),
    _report('horizontal-profit-loss', 'Horizontal Profit and Loss', 'Business Overview', 'profit-loss', '#/reports/business-overview', False),
    _report('balance-sheet', 'Balance Sheet', 'Business Overview', 'balance-sheet', '#/reports/balance-sheet'),
    _report('horizontal-balance-sheet', 'Horizontal Balance Sheet', 'Business Overview', 'balance-sheet', '#/reports/balance-sheet', False),
    _report('balance-sheet-schedule-iii', 'Balance Sheet (Schedule III)', 'Business Overview', 'balance-sheet', '#/reports/balance-sheet', False),
    _report('movement-of-equity', 'Movement of Equity', 'Business Overview', 'movement-of-equity', '#/reports', False),
    _report('business-performance-ratios', 'Business Performance Ratios', 'Business Overview', 'business-performance-ratios', '#/reports', False),
    _report('cash-flow-forecasting', 'Cash Flow Forecasting', 'Business Overview', 'cash-flow-forecasting', '#/reports', False),
    _report('cash-flow', 'Cash Flow Statement', 'Business Overview', 'cash-flow', '#/reports/cash-flow-reports'),
    _report('business-overview', 'Business Overview', 'Business Overview', 'business-overview', '#/reports/business-overview', False),
    _report('sales-by-customer', 'Sales by Customer', 'Sales', 'sales-by-customer', '#/reports/sales-reports'),
    _report('sales-by-item', 'Sales by Item', 'Sales', 'sales-by-item', '#/reports/sales-by-item'),
    _report('sales-summary', 'Sales Summary', 'Sales', 'sales-summary', '#/reports/sales-summary'),
    _report('profit-by-item', 'Profit by Item', 'Sales', 'profit-by-item', '#/reports/profit-by-item'),
    _report('inventory-summary', 'Inventory Summary', 'Inventory', 'inventory-summary', '#/reports/inventory-summary'),
    _report('stock-movement', 'Stock Movement', 'Inventory', 'stock-movement', '#/reports/stock-movement'),
    _report('stock-in-report', 'Stock In Report', 'Inventory', 'stock-in-report', '#/reports/stock-in-report'),
    _report('stock-out-report', 'Stock Out Report', 'Inventory', 'stock-out-report', '#/reports/stock-out-report'),
    _report('stock-transfer-report', 'Stock Transfer Report', 'Inventory', 'stock-transfer-report', '#/reports/stock-transfer-report'),
    _report('opening-stock-report', 'Opening Stock Report', 'Inventory', 'opening-stock-report', '#/reports/opening-stock-report'),
    _report('stock-in-hand-report', 'Stock in Hand Report', 'Inventory', 'stock-in-hand-report', '#/reports/stock-in-hand-report'),
    _report('receivables-aging', 'AR Aging Summary', 'Receivables', 'receivables-aging', '#/reports/receivables'),
    _report('customer-balances', 'Customer Balance Summary', 'Receivables', 'customer-balances', '#/reports/customer-balances'),
    _report('vendor-balances', 'Vendor Balance Summary', 'Payables', 'vendor-balances', '#/reports/vendor-balances'),
    _report('payables-aging', 'AP Aging Summary', 'Payables', 'payables-aging', '#/reports/payables'),
    _report('purchases-by-vendor', 'Purchases by Vendor', 'Purchases and Expenses', 'purchases-by-vendor', '#/reports/purchase-reports'),
    _report('expense-report', 'Expense Details', 'Purchases and Expenses', 'expense-report', '#/reports/expense-report'),
    _report('project-report', 'Project Summary', 'Projects and Timesheet', 'project-report', '#/reports/project-report'),
    _report('timesheet-report', 'Timesheet Details', 'Projects and Timesheet', 'timesheet-report', '#/reports/timesheet-report'),
    _report('bank-reconciliation', 'Reconciliation Status', 'Banking', 'bank-reconciliation', '#/reports/bank-reconciliation'),
    _report('system-mails', 'System Mails', 'Activity', 'system-mails', '#/reports/system-mails'),
    _report('activity-logs-audit-trail', 'Activity Logs & Audit Trail', 'Activity', 'activity-logs-audit-trail', '#/reports/activity-logs-audit-trail'),
    _report('exception-report', 'Exception Report', 'Activity', 'exception-report', '#/reports/exception-report'),
    _report('portal-activities', 'Portal Activities', 'Activity', 'portal-activities', '#/reports/portal-activities'),
    _report('customer-reviews', 'Customer Reviews', 'Activity', 'customer-reviews', '#/reports/customer-reviews'),
    _report('api-usage', 'API Usage', 'Activity', 'api-usage', '#/reports/api-usage'),
    _report('pending-inventory-valuations', 'Pending Inventory Valuations', 'Activity', 'pending-inventory-valuations', '#/reports/pending-inventory-valuations'),
    _report('gstr1', 'GSTR-1 Summary', 'Taxes', 'gstr1', '#/reports/gstr1'),
    _report('gstr3b', 'GSTR-3B Summary', 'Taxes', 'gstr3b', '#/reports/gstr3b'),
    _report('itc-summary', 'Input Tax Credit Summary', 'Taxes', 'itc-summary', '#/reports/itc-summary'),
    _report('tax-liability', 'Tax Liability Summary', 'Taxes', 'tax-liability', '#/reports/tax-liability'),
    _report('account-transactions', 'Account Transactions', 'Accountant', 'account-transactions', '#/reports/account-transactions'),
    _report('day-book', 'Day Book', 'Accountant', 'day-book', '#/reports/day-book'),
    _report('general-ledger', 'General Ledger', 'Accountant', 'general-ledger', '#/reports/general-ledger'),
    _report('trial-balance', 'Trial Balance', 'Accountant', 'trial-balance', '#/reports/accounting-reports'),
)

REPORTS_BY_KEY = {report['key']: report for report in REPORT_CATALOG}


def report_visibility_setting_key(report_key):
    return 'enableReport' + ''.join(part.title() for part in report_key.replace('_', '-').split('-'))


def get_report_visibility(org):
    defaults = {
        report['key']: report['default_enabled']
        for report in REPORT_CATALOG
    }
    if not org:
        return defaults

    general_settings = getattr(org, 'general_settings', None) or {}
    preferences = general_settings.get('enterprise_preferences') or {}
    general_modules = preferences.get('generalModules') or {}
    for key, default in defaults.items():
        enabled = general_modules.get(report_visibility_setting_key(key), default)
        if type(enabled) is bool:
            defaults[key] = enabled
    return defaults


def get_report_catalog(org=None, include_hidden=False):
    visibility = get_report_visibility(org)
    reports = []
    for report in REPORT_CATALOG:
        enabled = visibility[report['key']]
        if not include_hidden and not enabled:
            continue
        catalog_entry = {
            key: value
            for key, value in report.items()
            if key != 'default_enabled'
        }
        catalog_entry['enabled'] = enabled
        reports.append(catalog_entry)
    return reports


def report_visibility_fields():
    return [
        {
            'key': report_visibility_setting_key(report['key']),
            'label': report['name'],
            'section': 'Reports',
            'type': 'toggle',
            'help': 'Show or hide this report in the Reports Center and report navigation.',
        }
        for report in REPORT_CATALOG
    ]
