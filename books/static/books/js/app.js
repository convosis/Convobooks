'use strict';

function partyForm(kind, id, onDone, onCancel) {
  if (typeof window._partyFormImpl === 'function' && window._partyFormImpl !== partyForm) {
    return window._partyFormImpl(kind, id, onDone, onCancel);
  }
  if (typeof window.partyForm === 'function' && window.partyForm !== partyForm) {
    return window.partyForm(kind, id, onDone, onCancel);
  }
  console.warn('partyForm not loaded');
}
if (typeof window !== 'undefined' && !window.partyForm) {
  window.partyForm = partyForm;
}
function partyDetail(kind, id) {
  if (typeof window._partyDetailImpl === 'function' && window._partyDetailImpl !== partyDetail) {
    return window._partyDetailImpl(kind, id);
  }
  if (typeof window.partyDetail === 'function' && window.partyDetail !== partyDetail) {
    return window.partyDetail(kind, id);
  }
  console.warn('partyDetail not loaded');
}
if (typeof window !== 'undefined' && !window.partyDetail) {
  window.partyDetail = partyDetail;
}

const IC = { home: 'M3 11l9-8 9 8v10h-6v-6H9v6H3z', items: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10', inventory: 'M4 4h16v6H4zM4 14h16v6H4z', sales: 'M3 4h3l2 11h10l2-8H7', purchases: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2', time: 'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18', banking: 'M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18', filing: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7', accountant: 'M12 4a3 3 0 100 6 3 3 0 000-6M5 20c0-4 3-6 7-6s7 2 7 6', reports: 'M5 20V10M12 20V4M19 20v-7', documents: 'M3 6h7l2 2h9v11H3z', pay: 'M3 7h18v10H3zM3 11h18' };
const NAV = [
  ['Home', 'home', ['Dashboard', 'Getting Started', 'Recent Updates']],
  ['Items', 'items', ['Items', 'Composite Items', 'Item Categories', 'Price Lists']],
  ['Inventory', 'inventory', ['Inventory Summary', 'Stock Adjustments', 'Stock Transfers']],
  ['Sales', 'sales', ['Customers', 'Quotes', 'Sales Orders', 'Invoices', 'Recurring Invoices', 'Retainer Invoices', 'Delivery Challans', 'Payments Received', 'Credit Notes', 'E-Way Bills']],
  ['Purchases', 'purchases', ['Vendors', 'Expenses', 'Purchase Orders', 'Bills', 'Payments Made', 'Vendor Credits']],
  ['Time Tracking', 'time', ['Projects', 'Tasks', 'Milestones', 'Timesheets']],
  ['Banking', 'banking', []],
  ['Filing & Compliance', 'filing', ['GST Filing', 'GSTR-1 Summary', 'GSTR-3B Summary', 'Input Tax Credit Summary', 'Tax Liability Summary']],
  ['Accountant', 'accountant', ['Manual Journals', 'Bulk Update', 'Currency Adjustments', 'Chart of Accounts', 'Budgets', 'Transaction Locking', 'Fixed Assets', 'Statutory Audit Logs', 'Tenant Administration', 'Security & Compliance']],
  ['Reports', 'reports', [
    'Reports Center',
  ]],
  ['Documents', 'documents', ['All Documents', 'Files', 'Bank Statements', 'Folders', 'Trash']],
  ['Convosis Payments', 'pay', ['Payment Overview', 'Payment Transactions', 'Payment Settings']],
];
const DEFAULT_ROUTES = {
  home: 'home/dashboard',
  items: 'items/items',
  inventory: 'inventory/inventory-summary',
  sales: 'sales/customers',
  purchases: 'purchases/vendors',
  time: 'time/projects',
  banking: 'banking',
  filing: 'filing/gst-gstins',
  accountant: 'accountant/manual-journals',
  reports: 'reports/reports-center',
  documents: 'documents/all-documents',
  pay: 'pay/payment-overview',
  settings: 'settings/dashboard',
};
const ROUTES = {
  'home': r => renderDashboard(r),
  'home/dashboard': r => renderDashboard(r),
  'home/getting-started': gettingStarted,
  'home/recent-updates': recentUpdates,

  'items': r => listPage(r, LISTS.items),
  'items/items': r => listPage(r, LISTS.items),
  'items/items/new': () => itemForm(),
  'items/composite-items': () => compositeItemsPage(),
  'items/composite-items/new': () => compositeItemForm(),
  'items/items-services': r => listPage(r, LISTS.items),
  'items/item-categories': r => listPage(r, LISTS['item-categories']),
  'items/price-lists': r => listPage(r, LISTS['price-lists']),

  'inventory': r => listPage(r, LISTS.inventory),
  'inventory/inventory-summary': r => listPage(r, LISTS.inventory),
  'inventory/stock-adjustments': r => listPage(r, LISTS.adjustments),
  'inventory/stock-adjustments/new': () => adjustForm(),
  'inventory/stock-transfers': r => listPage(r, LISTS['stock-transfers']),
  'inventory/stock-transfers/new': () => stockTransferModal(),
  'inventory/stock-movement': r => { location.hash = '#/reports/stock-movement'; },
  'inventory/warehouses': () => { location.hash = '#/settings/branches'; },
  'inventory/warehouses/new': () => { location.hash = '#/settings/branches'; },

  'sales': r => listPage(r, LISTS.customers),
  'sales/customers': r => listPage(r, LISTS.customers),
  'sales/customers/new': r => { listPage(r, LISTS.customers); partyForm('customers'); },
  'sales/quotes': r => listPage(r, LISTS.quotes),
  'sales/quotes/new': r => docMasterDetail(r, 'quotes', 'new'),
  'sales/sales-orders': r => listPage(r, LISTS['sales-orders']),
  'sales/sales-orders/new': r => docMasterDetail(r, 'sales-orders', 'new'),
  'sales/invoices': r => listPage(r, LISTS.invoices),
  'sales/invoices/new': () => invoiceForm(null, $('#pg'), () => { location.hash = '#/sales/invoices'; route(); }),
  'sales/recurring-invoices': r => listPage(r, LISTS['recurring-invoices']),
  'sales/recurring-invoices/new': () => recurringInvoiceForm(null, $('#pg'), () => { location.hash = '#/sales/recurring-invoices'; route(); }),
  'sales/retainer-invoices': r => listPage(r, LISTS['retainer-invoices']),
  'sales/retainer-invoices/new': () => retainerInvoiceForm(null, $('#pg'), (savedDoc) => {
    if (savedDoc) docMasterDetail($('#pg'), 'retainer-invoices', savedDoc.id);
    else { location.hash = '#/sales/retainer-invoices'; route(); }
  }),
  'sales/delivery-challans': r => listPage(r, LISTS['delivery-challans']),
  'sales/delivery-challans/new': () => challanModal(),
  'sales/payments-received': r => listPage(r, LISTS['payments-received']),
  'sales/payments-received/new': () => paymentForm('payments-received'),
  'sales/credit-notes': r => listPage(r, LISTS['credit-notes']),
  'sales/credit-notes/new': () => docForm('credit-notes'),
  'sales/e-way-bills': r => listPage(r, LISTS['e-way-bills']),
  'sales/e-way-bills/new': () => ewayBillModal(),

  'purchases': r => listPage(r, LISTS.vendors),
  'purchases/vendors': r => listPage(r, LISTS.vendors),
  'purchases/vendors/new': r => { listPage(r, LISTS.vendors); partyForm('vendors'); },
  'purchases/expenses': r => expensesPage(r),
  'purchases/expenses/receipts': r => expenseReceiptsInbox(r),
  'purchases/expenses/new': () => expenseForm(),
  'purchases/purchase-orders': r => listPage(r, LISTS['purchase-orders']),
  'purchases/purchase-orders/new': r => docMasterDetail(r, 'purchase-orders', 'new'),
  'purchases/bills': r => listPage(r, LISTS.bills),
  'purchases/bills/new': r => docMasterDetail(r, 'bills', 'new'),
  'purchases/payments-made': r => listPage(r, LISTS['payments-made']),
  'purchases/payments-made/new': () => paymentForm('payments-made'),
  'purchases/vendor-credits': r => listPage(r, LISTS['vendor-credits']),
  'purchases/vendor-credits/new': () => docForm('vendor-credits'),

  'time': r => listPage(r, LISTS.projects),
  'time/projects': r => listPage(r, LISTS.projects),
  'time/projects/new': () => projectModal(),
  'time/timesheets': r => listPage(r, LISTS.timesheets),
  'time/timesheets/new': () => timelogModal(),

  'banking': r => renderBankingModule(r, 'dashboard'),
  'banking/bank-accounts/new': () => bankAccountForm(),
  'banking/dashboard': r => renderBankingModule(r, 'dashboard'),
  'banking/banking-dashboard': r => renderBankingModule(r, 'dashboard'),
  'banking/bank-accounts': r => renderBankingModule(r, 'bank-accounts'),
  'banking/bank-statements': r => renderBankingModule(r, 'bank-statements'),
  'banking/all-transactions': r => renderBankingModule(r, 'all-transactions'),
  'banking/uncategorized-transactions': r => renderBankingModule(r, 'uncategorized-transactions'),
  'banking/matched-transactions': r => renderBankingModule(r, 'matched-transactions'),
  'banking/categorized-transactions': r => renderBankingModule(r, 'categorized-transactions'),
  'banking/unmatched-transactions': r => renderBankingModule(r, 'unmatched-transactions'),
  'banking/bank-reconciliation': r => renderBankingModule(r, 'bank-reconciliation'),
  'banking/transfers-between-accounts': r => renderBankingModule(r, 'transfers-between-accounts'),
  'banking/transfers': r => renderBankingModule(r, 'transfers-between-accounts'),
  'banking/transactions': r => renderBankingModule(r, 'all-transactions'),
  'banking/deposits': r => renderBankingModule(r, 'deposits'),
  'banking/bank-rules': r => renderBankingModule(r, 'bank-rules'),
  'banking/import-bank-statements': r => renderBankingModule(r, 'import-bank-statements'),
  'banking/banking-reports': r => renderBankingModule(r, 'banking-reports'),
  'banking/reconciliation-history': r => renderBankingModule(r, 'reconciliation-history'),

  'filing': r => gstFilingPage(r, 'registrations'),
  'filing/gst-filing': r => gstFilingPage(r, 'registrations'),
  'filing/gst-gstins': r => gstFilingPage(r, 'registrations'),
  'filing/gstr-1-summary': r => gstFilingPage(r, 'gstr1'),
  'filing/gstr-3b-summary': r => gstFilingPage(r, 'gstr3b'),
  'filing/input-tax-credit-summary': r => gstFilingPage(r, 'itc'),
  'filing/tax-liability-summary': r => gstFilingPage(r, 'tax'),

  'accountant': r => listPage(r, LISTS['manual-journals']),
  'accountant/manual-journals': r => listPage(r, LISTS['manual-journals']),
  'accountant/manual-journals/new': r => {
    listPage(r, LISTS['manual-journals']);
    journalForm();
  },
  'accountant/chart-of-accounts': r => chartOfAccountsPage(r),
  'accountant/chart-of-accounts/new': () => accountForm(),
  'accountant/bulk-update': r => bulkUpdatePage(r),
  'accountant/base-currency-adjustments': r => baseCurrencyAdjustmentPage(r),
  'accountant/currency-adjustments': r => baseCurrencyAdjustmentPage(r),
  'accountant/budgets': r => listPage(r, LISTS.budgets),
  'accountant/fixed-assets': r => listPage(r, LISTS['fixed-assets']),
  'accountant/transaction-locking': r => transactionLockingPage(r),
  'accountant/statutory-audit-logs': r => listPage(r, LISTS['audit-logs']),
  'accountant/tenant-admin': r => tenantAdminPage(r),
  'accountant/tenant-administration': r => tenantAdminPage(r),
  'accountant/security-compliance': r => securityCompliancePage(r),

  'settings': r => typeof renderSettingsDashboard === 'function' ? renderSettingsDashboard(r) : null,
  'settings/dashboard': r => typeof renderSettingsDashboard === 'function' ? renderSettingsDashboard(r) : null,
  'settings/all': r => typeof renderSettingsDashboard === 'function' ? renderSettingsDashboard(r) : null,
  'settings/enterprise': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'enterprise-settings', 'Enterprise Settings Registry', renderEnterpriseSettingsPage) : null,
  'settings/organization': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'profile', 'Organization Profile', renderOrgProfilePage) : null,
  'settings/users': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'users', 'Users', renderSettingsUsersPage) : null,
  'settings/roles': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'roles', 'Roles', renderSettingsRolesPage) : null,
  'settings/custom-fields': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'custom-fields', 'Custom Fields', renderCustomFieldsSettingsPage) : null,
  'settings/roles/new': r => typeof renderRoleEditorPage === 'function' ? renderRoleEditorPage(r, 'new') : null,
  'settings/profile': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'profile', 'Organization Profile', renderOrgProfilePage) : null,
  'settings/branding': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'branding', 'Company Branding', renderBrandingPage) : null,
  'settings/custom-domain': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'custom-domain', 'Custom Domain', renderCustomDomainPage) : null,
  'settings/networking': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'networking', 'Networking & Security', renderNetworkingPage) : null,
  'settings/ai': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'ai', 'AI Control Center', renderAiControlCenterPage) : null,
  'settings/taxes': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'taxes', 'Taxes', renderTaxesPage) : null,
  'settings/direct-taxes': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'direct-taxes', 'Direct Taxes', renderDirectTaxesPage) : null,
  'settings/eway-bills': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'eway-bills', 'e-Way Bills', renderEwayBillsPage) : null,
  'settings/einvoicing': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'einvoicing', 'e-Invoicing', renderEinvoicingPage) : null,
  'settings/msme': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'msme', 'MSME Settings', renderMsmePage) : null,
  'settings/general': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'general', 'General Preferences', renderGeneralSettingsPage) : null,
  'settings/currencies': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'currencies', 'Currencies', renderCurrenciesPage) : null,
  'settings/payment-terms': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'payment-terms', 'Payment Terms', renderPaymentTermsPage) : null,
  'settings/opening-balances': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'opening-balances', 'Opening Balances', renderOpeningBalancesPage) : null,
  'settings/reminders': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'reminders', 'Reminders', renderRemindersPage) : null,
  'settings/customer-portal': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'customer-portal', 'Customer Portal', renderCustomerPortalPage) : null,
  'settings/number-series': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'number-series', 'Transaction Number Series', renderNumberSeriesPage) : null,
  'settings/business-locations': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'branches', 'Branches', renderBusinessLocationsPage) : null,
  'settings/branches': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'branches', 'Branches', renderBusinessLocationsPage) : null,
  'settings/pdf-templates': r => typeof renderSettingsShell === 'function' && typeof window.renderPdfTemplatesPage === 'function' ? renderSettingsShell(r, 'pdf-templates', 'PDF Templates', window.renderPdfTemplatesPage) : null,
  'settings/email-notifications': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'email-notifications', 'Email Notifications', renderNotificationsPage) : null,
  'settings/sms-notifications': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'sms-notifications', 'SMS Notifications', renderNotificationsPage) : null,
  'settings/digital-signature': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'digital-signature', 'Digital Signature', renderDigitalSignaturePage) : null,
  'settings/subscription-billing': r => typeof renderSettingsShell === 'function' ? renderSettingsShell(r, 'subscription-billing', 'Manage Subscription', subscriptionBillingPage) : subscriptionBillingPage(r),
  'settings/tenant-admin': r => tenantAdminPage(r),
  'developer/platform': r => developerPlatformPage(r),
  'platform/super-admin': r => superAdminDashboard(r),

  'reports': r => reportsCenterPage(r),
  'reports/reports-center': r => reportsCenterPage(r),
  'reports/system-mails': r => activityReportPage(r, 'system-mails', 'System Mails'),
  'reports/activity-logs-audit-trail': r => activityReportPage(r, 'activity-logs-audit-trail', 'Activity Logs & Audit Trail'),
  'reports/exception-report': r => activityReportPage(r, 'exception-report', 'Exception Report'),
  'reports/portal-activities': r => activityReportPage(r, 'portal-activities', 'Portal Activities'),
  'reports/customer-reviews': r => activityReportPage(r, 'customer-reviews', 'Customer Reviews'),
  'reports/api-usage': r => activityReportPage(r, 'api-usage', 'API Usage'),
  'reports/pending-inventory-valuations': r => activityReportPage(r, 'pending-inventory-valuations', 'Pending Inventory Valuations'),
  'reports/stock-movement': r => listPage(r, LISTS.movements),
  'reports/inventory-summary': r => listPage(r, LISTS.inventory),
  'reports/stock-in-report': r => stockInReportPage(r),
  'reports/stock-out-report': r => stockOutReportPage(r),
  'reports/stock-transfer-report': r => stockTransferReportPage(r),
  'reports/opening-stock-report': r => openingStockReportPage(r),
  'reports/stock-in-hand-report': r => stockInHandReportPage(r),
  'reports/business-overview': r => profitAndLossPage(r),
  'reports/balance-sheet': r => balanceSheetPage(r),
  'reports/cash-flow': r => cashFlowPage(r),
  'reports/sales-by-item': r => reportTablePage(r, 'sales-by-item', 'Sales by Item', 'Sales'),
  'reports/sales-summary': r => reportTablePage(r, 'sales-summary', 'Sales Summary', 'Sales'),
  'reports/profit-by-item': r => reportTablePage(r, 'profit-by-item', 'Profit by Item', 'Sales'),
  'reports/customer-balances': r => reportTablePage(r, 'customer-balances', 'Customer Balance Summary', 'Receivables'),
  'reports/vendor-balances': r => reportTablePage(r, 'vendor-balances', 'Vendor Balance Summary', 'Payables'),
  'reports/expense-report': r => reportTablePage(r, 'expense-report', 'Expense Details', 'Purchases and Expenses'),
  'reports/project-report': r => reportTablePage(r, 'project-report', 'Project Summary', 'Projects and Timesheet'),
  'reports/timesheet-report': r => reportTablePage(r, 'timesheet-report', 'Timesheet Details', 'Projects and Timesheet'),
  'reports/bank-reconciliation': r => reportTablePage(r, 'bank-reconciliation', 'Reconciliation Status', 'Banking'),
  'reports/gstr1': r => gstFilingPage(r, 'gstr1'),
  'reports/gstr3b': r => gstFilingPage(r, 'gstr3b'),
  'reports/itc-summary': r => gstFilingPage(r, 'itc'),
  'reports/tax-liability': r => gstFilingPage(r, 'tax'),
  'reports/account-transactions': r => reportTablePage(r, 'account-transactions', 'Account Transactions', 'Accountant'),
  'reports/day-book': r => reportTablePage(r, 'day-book', 'Day Book', 'Accountant'),
  'reports/general-ledger': r => reportTablePage(r, 'general-ledger', 'General Ledger', 'Accountant'),
  'reports/sales-reports': r => reportTablePage(r, 'sales-by-customer', 'Sales By Customer Report', 'Sales'),
  'reports/purchase-reports': r => reportTablePage(r, 'purchases-by-vendor', 'Purchases By Vendor Report', 'Purchases'),
  'reports/inventory-reports': r => reportTablePage(r, 'inventory-summary', 'Inventory Valuation Summary', 'Inventory'),
  'reports/receivables': r => reportTablePage(r, 'receivables-aging', 'Accounts Receivable Aging Summary', 'Receivables'),
  'reports/payables': r => reportTablePage(r, 'payables-aging', 'Accounts Payable Aging Summary', 'Payables'),
  'reports/tax-reports': r => gstFilingPage(r, 'overview'),
  'reports/accounting-reports': r => trialBalancePage(r),
  'reports/cash-flow-reports': r => cashFlowPage(r),

  'documents': r => documentsPage(r, 'all'),
  'documents/all-documents': r => documentsPage(r, 'all'),
  'documents/files': r => documentsPage(r, 'files'),
  'documents/bank-statements': r => documentsPage(r, 'bank_statement'),
  'documents/folders': r => documentsPage(r, 'folders'),
  'documents/trash': r => documentsPage(r, 'trash'),

  'pay': r => paymentOverviewPage(r),
  'pay/payment-overview': r => paymentOverviewPage(r),
  'pay/payment-transactions': r => listPage(r, LISTS['payment-transactions']),
  'pay/payment-settings': r => paymentSettingsPage(r),
};
const PASTEL = {
  home: 'icon-sky',
  items: 'icon-indigo',
  inventory: 'icon-peach',
  sales: 'icon-sky',
  purchases: 'icon-peach',
  time: 'icon-mint',
  banking: 'icon-mint',
  filing: 'icon-lavender',
  accountant: 'icon-indigo',
  reports: 'icon-lavender',
  documents: 'icon-sky',
  pay: 'icon-rose'
};
let openG = pref.get('open', ['home']);
if (!Array.isArray(openG)) openG = ['home'];
else if (openG.length > 1) openG = [openG[0]];

function navigateOrRun(routePath, fallbackAction) {
  const targetHash = '#/' + routePath.replace(/^#?\/?/, '');
  if (location.hash === targetHash) {
    if (fallbackAction) fallbackAction();
    else route();
  } else {
    location.hash = targetHash;
  }
}

function isNavSubActive(cur, target) {
  if (!cur || !target) return false;
  const c = cur.replace(/^\/+|\/+$/g, '').split('?')[0];
  const t = target.replace(/^\/+|\/+$/g, '').split('?')[0];
  if (c === t) return true;
  if (c.startsWith(t + '/')) return true;
  const aliases = {
    'items/items-services': 'items/items',
    'inventory/stock-movement': 'reports/stock-movement',
    'filing/gst-gstins': 'filing/gst-filing',
  };
  if (aliases[c] === t) return true;
  const cBase = c.split('/')[0] + '/' + c.split('/')[1];
  if (aliases[cBase] === t) return true;
  return false;
}
window.navigateOrRun = navigateOrRun;
window.isNavSubActive = isNavSubActive;

const NAV_NEW_ACTIONS = {
  'items/items': () => navigateOrRun('items/items/new', () => itemForm()),
  'items/composite-items': () => navigateOrRun('items/composite-items/new', () => compositeItemForm()),
  'items/item-categories': () => categoryModal(),
  'items/price-lists': () => priceListModal(),
  'inventory/stock-adjustments': () => navigateOrRun('inventory/stock-adjustments/new', () => adjustForm()),
  'inventory/stock-transfers': () => navigateOrRun('inventory/stock-transfers/new', () => stockTransferModal()),
  'reports/stock-movement': () => stockMoveModal(),
  'reports/stock-transfer-report': () => stockMoveModal(),
  'sales/customers': () => navigateOrRun('sales/customers/new', () => partyForm('customers')),
  'sales/quotes': () => navigateOrRun('sales/quotes/new', () => docMasterDetail($('#pg'), 'quotes', 'new')),
  'sales/sales-orders': () => navigateOrRun('sales/sales-orders/new', () => docMasterDetail($('#pg'), 'sales-orders', 'new')),
  'sales/invoices': () => navigateOrRun('sales/invoices/new', () => invoiceForm(null, $('#pg'), () => { location.hash = '#/sales/invoices'; route(); })),
  'sales/recurring-invoices': () => navigateOrRun('sales/recurring-invoices/new', () => recurringInvoiceForm(null, $('#pg'), () => { location.hash = '#/sales/recurring-invoices'; route(); })),
  'sales/retainer-invoices': () => navigateOrRun('sales/retainer-invoices/new', () => retainerInvoiceForm(null, $('#pg'), (savedDoc) => {
    if (savedDoc) docMasterDetail($('#pg'), 'retainer-invoices', savedDoc.id);
    else { location.hash = '#/sales/retainer-invoices'; route(); }
  })),
  'sales/delivery-challans': () => challanModal(),
  'sales/payments-received': () => paymentForm('payments-received'),
  'sales/credit-notes': () => docForm('credit-notes'),
  'sales/e-way-bills': () => ewayBillModal(),
  'purchases/vendors': () => navigateOrRun('purchases/vendors/new', () => partyForm('vendors')),
  'purchases/expenses': () => navigateOrRun('purchases/expenses/new', () => expenseForm()),
  'purchases/purchase-orders': () => navigateOrRun('purchases/purchase-orders/new', () => docMasterDetail($('#pg'), 'purchase-orders', 'new')),
  'purchases/bills': () => navigateOrRun('purchases/bills/new', () => docMasterDetail($('#pg'), 'bills', 'new')),
  'purchases/payments-made': () => paymentForm('payments-made'),
  'purchases/vendor-credits': () => docForm('vendor-credits'),
  'time/projects': () => projectModal(),
  'time/timesheets': () => timelogModal(),
  'banking/bank-accounts': () => bankAccountForm(),
  'accountant/manual-journals': () => {
    if (location.hash !== '#/accountant/manual-journals') {
      location.hash = '#/accountant/manual-journals';
    }
    journalForm();
  },
  'accountant/chart-of-accounts': () => accountForm(),
  'documents/all-documents': () => documentUploadModal(),
  'documents/files': () => documentUploadModal(),
  'documents/folders': () => folderModal()
};

function getNavAddAction(k, c) {
  const s = slug(c);
  const target = k + '/' + s;
  return NAV_NEW_ACTIONS[target] || NAV_NEW_ACTIONS[k + '/' + c] || NAV_NEW_ACTIONS[c] || null;
}

function isNavSubmoduleEnabled(groupKey, childTitle) {
  if (!window.APP || !window.APP.org || !window.APP.org.enabled_modules) return true;
  const em = window.APP.org.enabled_modules;
  const s = slug(childTitle);
  if (groupKey === 'sales') {
    if (s === 'quotes' && em.quotes === false) return false;
    if (s === 'sales-orders' && em.sales_orders === false) return false;
    if (s === 'delivery-challans' && em.delivery_challans === false) return false;
    if (s === 'retainer-invoices' && em.retainer_invoices === false) return false;
  } else if (groupKey === 'time') {
    if (s === 'projects' && em.projects === false) return false;
    if (s === 'tasks' && em.tasks === false) return false;
    if (s === 'milestones' && em.milestones === false) return false;
    if (s === 'timesheets' && em.timesheets === false) return false;
  } else if (groupKey === 'accountant') {
    const defaultAccountantSubmodules = [
      'manual-journals',
      'bulk-update',
      'currency-adjustments',
      'chart-of-accounts',
      'budgets',
      'transaction-locking',
    ];
    if (defaultAccountantSubmodules.includes(s)) return true;
    if (s === 'fixed-assets' && em.fixed_assets !== true) return false;
    if (s === 'statutory-audit-logs' && em.statutory_audit_logs !== true) return false;
    if (s === 'tenant-administration' && em.tenant_administration !== true) return false;
    if (s === 'security-compliance' && em.security_compliance !== true) return false;
  } else if (groupKey === 'filing') {
    const moduleKeys = {
      'gstr-1-summary': 'gstr1_summary',
      'gstr-3b-summary': 'gstr3b_summary',
      'input-tax-credit-summary': 'input_tax_credit_summary',
      'tax-liability-summary': 'tax_liability_summary',
    };
    if (moduleKeys[s] && em[moduleKeys[s]] !== true) return false;
  }
  return true;
}

function drawNav(cur) {
  const normCur = (cur || (location.hash.slice(2) || 'home/dashboard')).replace(/^\/+|\/+$/g, '').split('?')[0];
  const items = NAV.map(([l, k, ch], i) => {
    const visibleCh = (ch || []).filter(c => isNavSubmoduleEnabled(k, c));
    if (k === 'time' && visibleCh.length === 0) return '';
    const hasSub = visibleCh && visibleCh.length > 0;
    const isAct = normCur === k || normCur.startsWith(k + '/');
    const isOpen = openG.includes(k);
    return `${i === 11 ? '<div class="sec">APPS</div>' : ''}<div class="ni ${isOpen ? 'open' : ''} ${isAct ? 'act' : ''}"><button type="button" data-g="${k}" aria-expanded="${isOpen}"><div class="nav-pastel-icon ${PASTEL[k] || 'icon-sky'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[k]}"/></svg></div><span class="lb">${esc(l)}</span>${k === 'home' ? '<span class="pastel-chip chip-sky">Live</span>' : ''}${hasSub ? `<span class="ar-btn" data-toggle-g="${k}" title="Toggle submenu" aria-label="Toggle submenu"><svg class="ar" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></span>` : ''}</button>${hasSub ? `<div class="ch">${visibleCh.map(c => {
      const target = k + '/' + slug(c);
      const subActive = isNavSubActive(normCur, target);
      const hasAdd = Boolean(getNavAddAction(k, c));
      return `<a href="#/${target}" class="${subActive ? 'on' : ''}" ${subActive ? 'aria-current="page"' : ''}><span class="nav-sub-label">${esc(c)}</span>${hasAdd ? `<span class="nav-add-btn" data-nav-add="${target}" title="New ${esc(c)}" aria-label="New ${esc(c)}">+</span>` : ''}</a>`;
    }).join('')}</div>` : ''}</div>`;

  }).join('');
  const roleName = APP.user.role_display || (APP.user.role ? APP.user.role.toUpperCase() : 'Administrator');
  const footer = `<div class="sidebar-footer"><div class="user-snippet" onclick="orgForm()"><div class="user-avatar-badge" id="sidebarUserAvatar">${esc((APP.user.name || 'A')[0].toUpperCase())}</div><div class="user-info"><span class="user-name" id="sidebarUserName">${esc(APP.user.name || APP.user.username || 'Admin')}</span><span class="user-role-tag" id="sidebarUserRoleTag"><span style="width:6px; height:6px; background:var(--accent); border-radius:50%; display:inline-block;"></span><span id="sidebarUserRole">${esc(roleName)}</span></span></div></div></div>`;
  $('#side').innerHTML = items + footer;
}
window.renderSidebar = () => drawNav();

function route(restoreTop) {
  if (window.Modal && typeof Modal.guardRouteChange === 'function'
    && Modal.guardRouteChange({ type: 'route' })) return;
  if (typeof window.__customerDetailCleanup === 'function') window.__customerDetailCleanup();
  window.__appRouteVersion = (window.__appRouteVersion || 0) + 1;
  destroyCharts(); PAGE.reload = null;
  if (window.Modal && Modal.stack) {
    while (Modal.stack.length) {
      const topM = Modal.stack.pop();
      if (topM && topM.el && topM.el.remove) topM.el.remove();
    }
  }
  document.body.classList.remove('modal-open');
  let rawFull = (location.hash.slice(2) || 'home/dashboard').replace(/\/$/, '');
  let raw = rawFull.split('?')[0];
  let h = DEFAULT_ROUTES[raw] || raw;
  if (!h || h === 'home') h = 'home/dashboard';

  if (h.startsWith('settings')) {
    document.body.classList.add('in-settings');
  } else {
    document.body.classList.remove('in-settings');
    window._lastAppHash = location.hash || '#/home/dashboard';
  }

  const curGroup = h.split('/')[0];
  if (curGroup) {
    if (!openG.includes(curGroup)) {
      openG = [curGroup];
      pref.set('open', openG);
    }
  }

  const pg = $('#pg'), root = document.createElement('div');
  pg.classList.remove('reports-center-page');
  pg.replaceChildren(root);
  drawNav(h);
  document.body.classList.remove('mo');
  closePops();

  // Organisation Module Gating Direct Route Guard
  const directModuleCheck = {
    'sales/quotes': { key: 'quotes', name: 'Quotes' },
    'sales/sales-orders': { key: 'sales_orders', name: 'Sales Orders' },
    'sales/delivery-challans': { key: 'delivery_challans', name: 'Delivery Challans' },
    'sales/retainer-invoices': { key: 'retainer_invoices', name: 'Retainer Invoices' },
    'time/projects': { key: 'projects', name: 'Projects' },
    'time/tasks': { key: 'tasks', name: 'Tasks', redirect: '#/time/projects' },
    'time/milestones': { key: 'milestones', name: 'Milestones', redirect: '#/time/projects' },
    'time/timesheets': { key: 'timesheets', name: 'Timesheets', redirect: '#/time/projects' },
    'filing/gstr-1-summary': { key: 'gstr1_summary', name: 'GSTR-1 Summary', redirect: '#/filing/gst-gstins' },
    'filing/gstr-3b-summary': { key: 'gstr3b_summary', name: 'GSTR-3B Summary', redirect: '#/filing/gst-gstins' },
    'filing/input-tax-credit-summary': { key: 'input_tax_credit_summary', name: 'Input Tax Credit Summary', redirect: '#/filing/gst-gstins' },
    'filing/tax-liability-summary': { key: 'tax_liability_summary', name: 'Tax Liability Summary', redirect: '#/filing/gst-gstins' },
    'accountant/fixed-assets': { key: 'fixed_assets', name: 'Fixed Assets', redirect: '#/accountant' },
    'accountant/statutory-audit-logs': { key: 'statutory_audit_logs', name: 'Statutory Audit Logs', redirect: '#/accountant' },
    'accountant/tenant-administration': { key: 'tenant_administration', name: 'Tenant Administration', redirect: '#/accountant' },
    'accountant/security-compliance': { key: 'security_compliance', name: 'Security & Compliance', redirect: '#/accountant' },
  };
  for (const [prefix, modInfo] of Object.entries(directModuleCheck)) {
    if (h === prefix || h.startsWith(prefix + '/')) {
      if (window.APP && window.APP.org && window.APP.org.enabled_modules && window.APP.org.enabled_modules[modInfo.key] === false) {
        if (modInfo.redirect) {
          location.hash = modInfo.redirect;
          return;
        }
        root.innerHTML = `
          <div class="bc">Home / Gating / Locked</div>
          <div class="card" style="padding:40px;text-align:center;margin-top:20px;border-left:4px solid var(--warn,#f59e0b);">
            <i class="fa-solid fa-lock" style="font-size:42px;color:var(--warn,#f59e0b);margin-bottom:16px;"></i>
            <h2 style="font-size:20px;margin-bottom:8px;">${esc(modInfo.name)} Module is Disabled</h2>
            <p style="color:var(--muted);max-width:520px;margin:0 auto 16px;">
              The ${esc(modInfo.name)} module is currently disabled for this organization.
              An administrator can activate it under <strong>Enterprise Settings &rarr; Preferences &rarr; General Modules</strong>.
            </p>
            <button class="btn p" onclick="location.hash='#/settings/enterprise/preferences'" type="button">Open Enterprise Settings</button>
          </div>`;
        return;
      }
    }
  }

  let fn = ROUTES[h] || ROUTES[raw];
  if (!fn) {
    const rawParts = raw.split('/');
    if (rawParts.length >= 3) {
      const [m, sm, ...rest] = rawParts;
      const subAction = rest.join('/');
      const docKinds = ['quotes', 'sales-orders', 'invoices', 'recurring-invoices', 'retainer-invoices', 'delivery-challans', 'bills', 'purchase-orders'];
      if (docKinds.includes(sm)) {
        fn = r => docMasterDetail(r, sm, subAction);
      } else if (m === 'sales' && sm === 'payments-received') {
        if (subAction === 'new') fn = () => paymentForm('payments-received');
        else if (/^\d+$/.test(subAction)) fn = () => paymentDetail('payments-received', subAction);
        else fn = r => listPage(r, LISTS['payments-received']);
      } else if (m === 'purchases' && sm === 'expenses') {
        if (subAction === 'receipts') fn = r => expenseReceiptsInbox(r);
        else if (subAction.startsWith('edit/')) fn = () => expenseForm(subAction.split('edit/')[1]);
        else if (/^\d+$/.test(subAction)) fn = r => expensesPage(r, subAction);
      } else if (sm === 'customers') {
        if (subAction === 'new') fn = () => partyForm('customers');
        else if (subAction.startsWith('edit/')) fn = () => partyForm('customers', subAction.split('edit/')[1]);
        else fn = () => partyDetail('customers', subAction);
      } else if (sm === 'vendors') {
        if (subAction === 'new') fn = () => partyForm('vendors');
        else if (subAction.startsWith('edit/')) fn = () => partyForm('vendors', subAction.split('edit/')[1]);
        else fn = () => partyDetail('vendors', subAction);
      } else if (sm === 'items' && m === 'items') {
        if (subAction === 'new') fn = () => itemForm();
        else fn = () => itemForm(subAction);
      }
    }
  }
  if (!fn && (h.startsWith('settings/roles/') || raw.startsWith('settings/roles/'))) {
    const roleId = (h.startsWith('settings/roles/') ? h : raw).split('settings/roles/')[1];
    fn = r => typeof renderRoleEditorPage === 'function' ? renderRoleEditorPage(r, roleId) : null;
  }
  if (fn) { Promise.resolve().then(() => fn(root)).catch(e => { root.innerHTML = errBox(e.message); console.error(e); }); }
  else { const g = NAV.find(n => h.startsWith(n[1] + '/')), nm = g && g[2].find(c => slug(c) === h.split('/')[1]); plannedPage(root, g && g[0], nm); }
  if (typeof restoreTop === 'number') {
    requestAnimationFrame(() => window.scrollTo({ top: restoreTop, behavior: 'instant' }));
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}
async function refresh() { try { await loadMe(); } catch (e) { } if (PAGE.reload) PAGE.reload(); else route(); }

async function loadMe() {
  const me = await api('me/');
  APP.user = me.user; APP.org = me.organization; APP.today = me.today; APP.counts = me.counts;
  applyOrg();
}
function applyOrg() {
  const [y, m] = APP.today.split('-').map(Number), fy = m >= 4 ? y : y - 1;
  $('#orgname').textContent = APP.org.name;
  $('#orgfy').textContent = `FY ${fy}-${String((fy + 1) % 100).padStart(2, '0')}`;
  $('#um').textContent = (APP.user.name || 'A')[0].toUpperCase();
  const rDisp = APP.user.role_display || (APP.user.role ? APP.user.role.toUpperCase() : 'Administrator');
  const who = $('#who');
  if (who) who.textContent = 'Signed in as ' + (APP.user.username || '') + (rDisp ? ' (' + rDisp + ')' : '');
  const ucn = $('#userCardName');
  if (ucn) ucn.textContent = APP.user.name || APP.user.username || 'User';
  const uce = $('#userCardEmail');
  if (uce) uce.textContent = APP.user.email || '';
  const ucUid = $('#userCardUserId');
  if (ucUid) ucUid.textContent = (APP.user && (APP.user.user_id || APP.user.user_id_code)) || '-';
  const ucOid = $('#userCardOrgId');
  if (ucOid) ucOid.textContent = (APP.org && (APP.org.organization_id || APP.org.org_id)) || '-';
  const av = $('#sidebarUserAvatar'); if (av) av.textContent = (APP.user.name || 'A')[0].toUpperCase();
  const un = $('#sidebarUserName'); if (un) un.textContent = APP.user.name || APP.user.username || 'Admin';
  const ur = $('#sidebarUserRole'); if (ur) ur.textContent = rDisp;

  const btnSuperAdmin = $('#btnSuperAdminNav');
  if (btnSuperAdmin) {
    btnSuperAdmin.style.display = (APP.user && APP.user.is_superuser) ? 'flex' : 'none';
  }

  if (APP.user && APP.user.permissions) {
    if (APP.user.permissions.is_read_only) {
      document.body.classList.add('role-auditor');
      const qc = $('#qc'); if (qc) qc.style.display = 'none';
      $$('.nav-add-btn').forEach(btn => btn.style.display = 'none');
    } else {
      document.body.classList.remove('role-auditor');
      const qc = $('#qc'); if (qc) qc.style.display = '';
    }
  }
}

const closePops = () => {
  $$('.pop.on').forEach(p => { p.classList.remove('on'); p.style.display = ''; });
  $$('.user-menu-wrap.open').forEach(w => w.classList.remove('open'));
  const userMenu = $('#userMenuWrapper');
  if (userMenu) userMenu.classList.add('menu-dismissed');
};

(function initUserMenuHover() {
  const wrap = $('#userMenuWrapper') || $('#um')?.closest('.user-menu-wrap') || $('#um')?.closest('.rel');
  const menu = $('#umm');
  if (!wrap || !menu) return;
  let timer = null;

  wrap.addEventListener('mouseenter', () => {
    if (wrap.classList.contains('menu-dismissed')) return;
    clearTimeout(timer);
    menu.classList.add('on');
    wrap.classList.add('open');
  });

  wrap.addEventListener('mouseleave', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      menu.classList.remove('on');
      wrap.classList.remove('open');
      wrap.classList.remove('menu-dismissed');
    }, 180);
  });
})();

document.addEventListener('touchstart', e => {
  const t = e.target;
  if (!t.closest('.pop') && !t.closest('#um') && !t.closest('#qc') && !t.closest('#notifBtn') && !t.closest('#orgbtn')) {
    closePops();
  }
}, { passive: true });

document.addEventListener('click', e => {
  if (e.target.classList && (e.target.classList.contains('modal-backdrop') || e.target.classList.contains('custom-modal-overlay'))) {
    e.target.remove();
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closePops();
    const bds = document.querySelectorAll('.modal-backdrop, .custom-modal-overlay');
    if (bds.length) {
      bds[bds.length - 1].remove();
    }
  }
});
const QC = [
  ['Customer', () => navigateOrRun('sales/customers/new', () => partyForm('customers'))],
  ['Vendor', () => navigateOrRun('purchases/vendors/new', () => partyForm('vendors'))],
  ['Invoice', () => navigateOrRun('sales/invoices/new', () => invoiceForm(null, $('#pg'), () => { location.hash = '#/sales/invoices'; route(); }))],
  ['Bill', () => navigateOrRun('purchases/bills/new', () => docMasterDetail($('#pg'), 'bills', 'new'))],
  ['Sales Order', () => navigateOrRun('sales/sales-orders/new', () => docMasterDetail($('#pg'), 'sales-orders', 'new'))],
  ['Expense', () => navigateOrRun('purchases/expenses/new', () => expenseForm())],
  ['Journal Entry', () => journalForm()],
  ['Upload Document', () => documentUploadModal()],
  ['Bank Account', () => bankAccountForm()],
  ['Payment received', () => paymentForm('payments-received')],
  ['Payment made', () => paymentForm('payments-made')],
  ['Item', () => navigateOrRun('items/items/new', () => itemForm())],
  ['Stock adjustment', () => navigateOrRun('inventory/stock-adjustments/new', () => adjustForm())],
  ['Stock transfer', () => navigateOrRun('inventory/stock-transfers/new', () => stockTransferModal())]
];
const qcmEl = $('#qcm');
if (qcmEl) qcmEl.innerHTML = QC.map((q, i) => `<button class="mi" type="button" data-q="${i}">New ${esc(q[0].toLowerCase())}</button>`).join('');

function openRecord(t, id) {
  const M = {
    customer: ['sales/customers', () => partyDetail('customers', id)],
    vendor: ['purchases/vendors', () => partyDetail('vendors', id)],
    invoice: ['sales/invoices', () => docMasterDetail($('#pg'), 'invoices', id)],
    bill: ['purchases/bills', () => docMasterDetail($('#pg'), 'bills', id)],
    item: ['items/items-services', () => itemForm(id)],
    sales_order: ['sales/sales-orders', () => viewSalesOrderDetail(id)],
    'sales-order': ['sales/sales-orders', () => viewSalesOrderDetail(id)],
    stock_transfer: ['inventory/stock-transfers', () => viewStockTransferDetail(id)],
    'stock-transfer': ['inventory/stock-transfers', () => viewStockTransferDetail(id)]
  };
  const [r, fn] = M[t];
  if (location.hash !== '#/' + r) location.hash = '#/' + r;
  try {
    const res = fn();
    if (res && typeof res.catch === 'function') res.catch(e => toast(e.message, 'err'));
  } catch (e) {
    toast(e.message, 'err');
  }
}

const NotificationCenter = {
  async fetch() {
    try {
      const data = await api('notifications/');
      const dot = $('#notifDot');
      const countChip = $('#notifCountChip');
      const count = (data && data.unread_count) || 0;
      if (dot) dot.style.display = count > 0 ? 'block' : 'none';
      if (countChip) countChip.textContent = count;

      const container = $('#notifListContainer');
      if (!container) return;

      if (!data || !data.notifications || !data.notifications.length) {
        container.innerHTML = `
          <div style="padding:32px 20px;text-align:center;color:var(--tx-muted);">
            <div style="font-size:26px;margin-bottom:6px;">🔔</div>
            <div style="font-weight:600;font-size:13px;color:var(--tx);">All caught up!</div>
            <div style="font-size:12px;margin-top:2px;">No unread alerts or notifications</div>
          </div>
        `;
        return;
      }

      container.innerHTML = data.notifications.map(n => `
        <div class="notif-item" data-notif-id="${n.id}" data-link="${esc(n.link || '')}" style="display:flex;gap:12px;padding:12px 16px;border-bottom:1px solid var(--bd);cursor:pointer;background:${n.is_read ? 'transparent' : 'var(--surface-glass-subtle)'};transition:background 0.15s ease;">
          <div style="width:32px;height:32px;border-radius:8px;background:${n.category === 'billing' ? 'rgba(239,68,68,0.15)' : n.category === 'banking' ? 'rgba(16,185,129,0.15)' : n.category === 'inventory' ? 'rgba(245,158,11,0.15)' : 'rgba(99,102,241,0.15)'};color:${n.category === 'billing' ? '#ef4444' : n.category === 'banking' ? '#10b981' : n.category === 'inventory' ? '#f59e0b' : '#6366f1'};display:grid;place-items:center;font-size:14px;flex-shrink:0;">
            ${n.category === 'billing' ? '💳' : n.category === 'banking' ? '🏦' : n.category === 'inventory' ? '📦' : '⚖️'}
          </div>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:2px;">
              <span style="font-weight:${n.is_read ? '500' : '700'};font-size:12.5px;color:var(--tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(n.title)}</span>
              <span style="font-size:10px;color:var(--tx-muted);flex-shrink:0;">${esc(n.created_at)}</span>
            </div>
            <div style="font-size:11.5px;color:var(--tx-muted);line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(n.message)}</div>
          </div>
        </div>
      `).join('');
    } catch (e) {
    }
  },

  async markRead(id) {
    try {
      await api(`notifications/${id}/mark-read/`, { method: 'POST' });
      this.fetch();
    } catch(e) {}
  },

  async markAllRead() {
    try {
      await api('notifications/mark-all-read/', { method: 'POST' });
      toast('All notifications marked as read', 'ok');
      this.fetch();
    } catch(e) { toast(e.message, 'err'); }
  }
};

document.addEventListener('click', async e => {
  const t = e.target;
  const tog = (btn, pop) => {
    if (!t.closest(btn)) return false;
    const p = $(pop);
    if (!p) return false;
    const on = p.classList.contains('on');
    closePops();
    if (!on) {
      if (btn === '#um') $('#userMenuWrapper')?.classList.remove('menu-dismissed');
      p.classList.add('on');
      const w = p.closest('.user-menu-wrap');
      if (w) w.classList.add('open');
    }
    return true;
  };
  const closeUserCardBtn = t.closest('#btnCloseUserCard');
  if (closeUserCardBtn) {
    e.preventDefault();
    e.stopPropagation();
    const wrap = $('#userMenuWrapper') || $('#um')?.closest('.user-menu-wrap');
    if (wrap) {
      wrap.classList.add('menu-dismissed');
      wrap.classList.remove('open');
    }
    const menu = $('#umm');
    if (menu) menu.classList.remove('on');
    closePops();
    return;
  }
  if (tog('#notifBtn', '#notifPop')) { NotificationCenter.fetch(); return; }
  if (tog('#qc', '#qcm') || tog('#um', '#umm')) return;

  const markAllBtn = t.closest('#markAllReadBtn');
  if (markAllBtn) { NotificationCenter.markAllRead(); return; }

  const notifItem = t.closest('.notif-item');
  if (notifItem) {
    closePops();
    const nid = notifItem.dataset.notifId;
    const link = notifItem.dataset.link;
    if (nid) NotificationCenter.markRead(nid);
    if (link) location.hash = link;
    return;
  }

  const q = t.closest('[data-q]');
  if (q) {
    if (q._busy) return;
    q._busy = true;
    setTimeout(() => { delete q._busy; }, 600);
    closePops();
    const action = QC[q.dataset.q] && QC[q.dataset.q][1];
    if (action) {
      try {
        const res = action();
        if (res && typeof res.catch === 'function') res.catch(err => toast(err.message, 'err'));
      } catch (err) {
        toast(err.message, 'err');
      }
    }
    return;
  }
  const sr = t.closest('#qr [data-t]');
  if (sr) { closePops(); $('#q').value = ''; openRecord(sr.dataset.t, sr.dataset.id); return; }
  const a = t.closest('[data-a]');
  if (a && a.closest('#umm')) {
    closePops();
    if (a.dataset.a === 'org') orgForm();
    if (a.dataset.a === 'logout') {
      const ok = await confirmBox({
        title: 'Sign Out Confirmation',
        message: 'Are you sure you want to sign out of Convosis Books?',
        okText: 'Sign Out',
        danger: true
      });
      if (!ok) return;
      try {
        if (APP && APP.user && APP.user.username) {
          try {
            localStorage.setItem('convosis_last_login_username', APP.user.username);
            document.cookie = 'convosis_last_user=' + encodeURIComponent(APP.user.username) + '; path=/; max-age=31536000; SameSite=Lax';
          } catch(e) {}
        }
        await fetch('/accounts/logout/', { method: 'POST', headers: { 'X-CSRFToken': csrf() }, credentials: 'same-origin' });
      } finally {
        location.href = '/accounts/login/';
      }
    }
    return;
  }
  if (!t.closest('.pop')) {
    closePops();
    const np = $('#notifPop'); if (np) np.style.display = 'none';
  }

  const navAdd = t.closest('[data-nav-add]');
  if (navAdd) {
    if (navAdd._busy) return;
    navAdd._busy = true;
    setTimeout(() => { delete navAdd._busy; }, 600);
    e.preventDefault();
    e.stopPropagation();
    const target = navAdd.dataset.navAdd;
    const parts = target.split('/');
    const action = NAV_NEW_ACTIONS[target] || getNavAddAction(parts[0], parts[1]);
    if (action) {
      try {
        const res = action();
        if (res && typeof res.catch === 'function') res.catch(err => toast(err.message, 'err'));
      } catch (err) {
        toast(err.message, 'err');
      }
    }
    return;
  }

  const togG = t.closest('[data-toggle-g]');
  const g = t.closest('[data-g]');
  if (togG || g) {
    const k = (togG && togG.dataset.toggleG) || (g && g.dataset.g);
    const navG = NAV.find(n => n[1] === k);
    const hasSub = Boolean(navG && navG[2] && navG[2].length > 0);
    if (k === 'home' && !togG) {
      const dest = DEFAULT_ROUTES.home || 'home/dashboard';
      const curNav = (location.hash.slice(2) || 'home/dashboard').replace(/^\/+|\/+$/g, '').split('?')[0];
      openG = ['home'];
      pref.set('open', openG);
      document.body.classList.remove('col', 'mo');
      if (curNav === dest) {
        drawNav(dest);
      } else {
        location.hash = '#/' + dest;
      }
      return;
    }
    if (hasSub) {
      if (openG.includes(k)) {
        openG = [];
      } else {
        openG = [k];
      }
      pref.set('open', openG);
      document.body.classList.remove('col');
      const curNav = (location.hash.slice(2) || 'home/dashboard').replace(/\/$/, '').split('?')[0];
      drawNav(curNav);
      return;
    }
    document.body.classList.remove('col');
    const dest = DEFAULT_ROUTES[k] || k;
    if (location.hash === '#/' + dest) {
      drawNav(dest);
      route();
    } else {
      location.hash = '#/' + dest;
    }
    return;
  }
  if (t.closest('#burger')) {
    if (innerWidth <= 900) {
      document.body.classList.toggle('mo');
    } else {
      document.body.classList.toggle('col');
      try { pref.set('sidebar_collapsed', document.body.classList.contains('col')); } catch(e) {}
    }
    window.dispatchEvent(new Event('resize'));
    setTimeout(() => window.dispatchEvent(new Event('resize')), 120);
    setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
      if (window.DASH && DASH.charts) {
        Object.values(DASH.charts).forEach(c => { if (c && c.resize) c.resize(); });
      }
    }, 260);
    return;
  }
  if (t.closest('#orgbtn')) orgForm();
  if (t.closest('[data-retry]') && PAGE.reload) PAGE.reload();
});
const rfshBtn = $('#rfsh');
if (rfshBtn) rfshBtn.addEventListener('click', () => { refresh(); toast('Refreshed'); });

let qt;
const qInp = $('#q');
if (qInp) {
  qInp.addEventListener('input', e => {
    clearTimeout(qt);
    const v = e.target.value.trim(), box = $('#qr');
    if (v.length < 2) { if (box) box.classList.remove('on'); return; }
    qt = setTimeout(async () => {
      try {
        const r = await api('search/?' + qs({ q: v }));
        if (qInp.value.trim() !== v) return;
        if (box) {
          box.innerHTML = r.length ? r.map(x => `<button class="mi" type="button" data-t="${esc(x.type)}" data-id="${esc(x.id)}"><b>${esc(x.label)}</b> <span class="sub">${esc(x.sub)}</span></button>`).join('') : '<div class="sub" style="padding:8px">No results</div>';
          box.classList.add('on');
        }
      } catch (err) { }
    }, 220);
  });
}
document.addEventListener('keydown', e => {
  if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && !Modal.count()) { e.preventDefault(); $('#q').focus(); }
  if (e.key === 'Escape') {
    closePops();
    const np = $('#notifPop'); if (np) np.style.display = 'none';
  }
});

loadMe().then(() => {
  if (pref.get('sidebar_collapsed', false) && innerWidth > 900) {
    document.body.classList.add('col');
  }
  route();
  const routeScrollPositions = new Map();
  window._routeScrollPositions = routeScrollPositions;
  addEventListener('hashchange', event => {
    let oldHash = '';
    let newHash = '';
    try {
      oldHash = new URL(event.oldURL).hash || '';
      newHash = new URL(event.newURL).hash || '';
    } catch (e) {}
    if (oldHash) routeScrollPositions.set(oldHash, window.scrollY || window.pageYOffset || 0);
    route(routeScrollPositions.has(newHash) ? routeScrollPositions.get(newHash) : 0);
  });
  NotificationCenter.fetch();
  setInterval(() => NotificationCenter.fetch(), 45000);
}).catch(err => {
  $('#pg').innerHTML = errBox('Could not load the application: ' + err.message, false);
});

window.openChangeContactModal = function(initialType = 'email') {
  let activeType = initialType;
  let targetValue = '';

  const currentEmail = (window.APP && APP.user && APP.user.email) || '';
  const currentPhone = (window.APP && APP.user && APP.user.phone) || '';

  const m = Modal.show({
    title: 'Update Contact Information',
    width: '480px',
    body: `
      <div class="change-contact-wrap">
        <div class="contact-tab-switcher" style="display:flex;gap:6px;background:rgba(0,0,0,0.05);padding:4px;border-radius:10px;margin-bottom:18px;">
          <button type="button" id="tabEmailUpdate" class="btn ${activeType === 'email' ? 'p' : ''}" style="flex:1;font-size:13px;padding:7px 10px;">Update Email</button>
          <button type="button" id="tabMobileUpdate" class="btn ${activeType === 'mobile' ? 'p' : ''}" style="flex:1;font-size:13px;padding:7px 10px;">Update Mobile</button>
        </div>

        <div id="contactRequestStep">
          <div class="form-group" style="margin-bottom:14px;">
            <div id="lblCurrentContact" style="font-size:12.5px;color:var(--tx-muted,#64748b);">Current Email: <strong>${esc(currentEmail || 'Not set')}</strong></div>
          </div>
          <div class="form-group">
            <label id="lblNewContact" style="font-weight:600;font-size:13px;">New Email Address*</label>
            <input type="email" id="txtNewContact" class="in" placeholder="new.email@company.com" style="width:100%;margin-top:6px;">
          </div>
          <div style="margin-top:20px;display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn" id="btnCancelContact">Cancel</button>
            <button type="button" class="btn p" id="btnSendContactOtp">Send Verification OTP</button>
          </div>
        </div>

        <div id="contactVerifyStep" style="display:none;">
          <div style="background:rgba(37,99,235,0.08);border:1px solid rgba(37,99,235,0.2);padding:10px 14px;border-radius:8px;font-size:13px;margin-bottom:14px;text-align:center;">
            A 6-digit verification code was sent to <strong id="lblContactMasked"></strong>
          </div>
          <div style="display:flex;gap:8px;justify-content:center;margin:18px 0;" id="contactOtpRow">
            <input type="text" class="contact-otp-box in" maxlength="1" inputmode="numeric" style="width:42px;height:48px;text-align:center;font-size:20px;font-weight:700;border-radius:8px;">
            <input type="text" class="contact-otp-box in" maxlength="1" inputmode="numeric" style="width:42px;height:48px;text-align:center;font-size:20px;font-weight:700;border-radius:8px;">
            <input type="text" class="contact-otp-box in" maxlength="1" inputmode="numeric" style="width:42px;height:48px;text-align:center;font-size:20px;font-weight:700;border-radius:8px;">
            <input type="text" class="contact-otp-box in" maxlength="1" inputmode="numeric" style="width:42px;height:48px;text-align:center;font-size:20px;font-weight:700;border-radius:8px;">
            <input type="text" class="contact-otp-box in" maxlength="1" inputmode="numeric" style="width:42px;height:48px;text-align:center;font-size:20px;font-weight:700;border-radius:8px;">
            <input type="text" class="contact-otp-box in" maxlength="1" inputmode="numeric" style="width:42px;height:48px;text-align:center;font-size:20px;font-weight:700;border-radius:8px;">
          </div>
          <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px;">
            <button type="button" class="btn" id="btnContactBack">Back</button>
            <button type="button" class="btn p" id="btnContactVerify">Verify & Update</button>
          </div>
        </div>
      </div>
    `
  });

  const tabEmail = m.find('#tabEmailUpdate');
  const tabMobile = m.find('#tabMobileUpdate');
  const lblCurrent = m.find('#lblCurrentContact');
  const lblNew = m.find('#lblNewContact');
  const txtNew = m.find('#txtNewContact');
  const reqStep = m.find('#contactRequestStep');
  const verStep = m.find('#contactVerifyStep');
  const btnSend = m.find('#btnSendContactOtp');
  const btnVerify = m.find('#btnContactVerify');
  const btnBack = m.find('#btnContactBack');
  const btnCancel = m.find('#btnCancelContact');
  const boxes = Array.from(m.el.querySelectorAll('.contact-otp-box'));

  function updateTypeView() {
    if (activeType === 'email') {
      tabEmail.classList.add('p');
      tabMobile.classList.remove('p');
      lblCurrent.innerHTML = `Current Email: <strong>${esc((window.APP && APP.user && APP.user.email) || 'Not set')}</strong>`;
      lblNew.textContent = 'New Work Email*';
      txtNew.type = 'email';
      txtNew.placeholder = 'new.email@company.com';
    } else {
      tabMobile.classList.add('p');
      tabEmail.classList.remove('p');
      lblCurrent.innerHTML = `Current Mobile: <strong>${esc((window.APP && APP.user && APP.user.phone) || 'Not set')}</strong>`;
      lblNew.textContent = 'New Mobile Number*';
      txtNew.type = 'tel';
      txtNew.placeholder = '+91 98765 43210';
    }
    txtNew.value = '';
    reqStep.style.display = 'block';
    verStep.style.display = 'none';
  }

  tabEmail.addEventListener('click', () => { activeType = 'email'; updateTypeView(); });
  tabMobile.addEventListener('click', () => { activeType = 'mobile'; updateTypeView(); });
  btnCancel.addEventListener('click', () => m.close());
  btnBack.addEventListener('click', () => { reqStep.style.display = 'block'; verStep.style.display = 'none'; });

  boxes.forEach((box, idx) => {
    box.addEventListener('input', () => {
      const val = box.value.replace(/\D/g, '');
      box.value = val ? val[val.length - 1] : '';
      if (box.value && idx < boxes.length - 1) boxes[idx + 1].focus();
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !box.value && idx > 0) {
        e.preventDefault();
        boxes[idx - 1].focus();
        boxes[idx - 1].value = '';
      }
    });
    box.addEventListener('paste', (e) => {
      e.preventDefault();
      const p = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').slice(0, 6);
      for (let i = 0; i < boxes.length; i++) boxes[i].value = p[i] || '';
      if (boxes[Math.min(p.length, 5)]) boxes[Math.min(p.length, 5)].focus();
    });
  });

  async function triggerSend() {
    targetValue = txtNew.value.trim();
    if (!targetValue) {
      toast(`Please enter a valid new ${activeType}.`, 'error');
      return;
    }
    btnSend.disabled = true;
    try {
      const r = await api('auth/change-contact/', {
        method: 'POST',
        body: JSON.stringify({ type: activeType, step: 'request', new_value: targetValue })
      });
      m.find('#lblContactMasked').textContent = r.masked_target || targetValue;
      reqStep.style.display = 'none';
      verStep.style.display = 'block';
      boxes.forEach(b => b.value = '');
      setTimeout(() => boxes[0] && boxes[0].focus(), 50);
      toast(r.message || 'Verification code sent.', 'info');
    } catch (err) {
      toast(err.message || 'Failed to send verification code.', 'error');
    } finally {
      btnSend.disabled = false;
    }
  }

  btnSend.addEventListener('click', triggerSend);

  btnVerify.addEventListener('click', async () => {
    const code = boxes.map(b => b.value.trim()).join('');
    if (code.length !== 6) {
      toast('Please enter the full 6-digit code.', 'error');
      return;
    }
    btnVerify.disabled = true;
    try {
      const r = await api('auth/change-contact/', {
        method: 'POST',
        body: JSON.stringify({ type: activeType, step: 'verify', new_value: targetValue, otp: code })
      });
      toast(r.message || 'Contact updated successfully.', 'success');
      if (activeType === 'email') {
        if (window.APP && APP.user) APP.user.email = targetValue;
        const uce = $('#userCardEmail'); if (uce) uce.textContent = targetValue;
      } else {
        if (window.APP && APP.user) APP.user.phone = targetValue;
      }
      m.close();
    } catch (err) {
      toast(err.message || 'Verification failed.', 'error');
    } finally {
      btnVerify.disabled = false;
    }
  });
};
