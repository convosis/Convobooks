"""
Organisation Module Gating Framework.
Single source of truth for organization module activation, dependencies, and permission checks.
"""

from typing import Dict, Any, Tuple, Optional

DEFAULT_MODULE_SETTINGS: Dict[str, bool] = {
    'enableQuotes': True,
    'enableSalesOrders': True,
    'enableDeliveryChallans': True,
    'enableRetainerInvoices': True,
    'enableProjectsTimesheets': True,
    'enableTasks': False,
    'enableMilestones': False,
    'enableTimesheets': False,
    'enableBillsOfEntry': False,
    'enablePaymentRetention': False,
    'enableAccountantFixedAssets': False,
    'enableAccountantStatutoryAuditLogs': False,
    'enableAccountantTenantAdministration': False,
    'enableAccountantSecurityCompliance': False,
    'enableGstr1Summary': False,
    'enableGstr3bSummary': False,
    'enableInputTaxCreditSummary': False,
    'enableTaxLiabilitySummary': False,
}

MODULE_KEY_MAP: Dict[str, str] = {
    'quotes': 'enableQuotes',
    'sales-orders': 'enableSalesOrders',
    'sales_orders': 'enableSalesOrders',
    'delivery-challans': 'enableDeliveryChallans',
    'delivery_challans': 'enableDeliveryChallans',
    'retainer-invoices': 'enableRetainerInvoices',
    'retainer_invoices': 'enableRetainerInvoices',
    'projects': 'enableProjectsTimesheets',
    'tasks': 'enableTasks',
    'milestones': 'enableMilestones',
    'timesheets': 'enableTimesheets',
    'bills-of-entry': 'enableBillsOfEntry',
    'bills_of_entry': 'enableBillsOfEntry',
    'payment-retention': 'enablePaymentRetention',
    'payment_retention': 'enablePaymentRetention',
    'fixed-assets': 'enableAccountantFixedAssets',
    'fixed_assets': 'enableAccountantFixedAssets',
    'statutory-audit-logs': 'enableAccountantStatutoryAuditLogs',
    'statutory_audit_logs': 'enableAccountantStatutoryAuditLogs',
    'tenant-administration': 'enableAccountantTenantAdministration',
    'tenant_administration': 'enableAccountantTenantAdministration',
    'security-compliance': 'enableAccountantSecurityCompliance',
    'security_compliance': 'enableAccountantSecurityCompliance',
    'gstr1-summary': 'enableGstr1Summary',
    'gstr1_summary': 'enableGstr1Summary',
    'gstr3b-summary': 'enableGstr3bSummary',
    'gstr3b_summary': 'enableGstr3bSummary',
    'input-tax-credit-summary': 'enableInputTaxCreditSummary',
    'input_tax_credit_summary': 'enableInputTaxCreditSummary',
    'tax-liability-summary': 'enableTaxLiabilitySummary',
    'tax_liability_summary': 'enableTaxLiabilitySummary',
}

MODULE_DISPLAY_NAMES: Dict[str, str] = {
    'quotes': 'Quotes',
    'sales-orders': 'Sales Orders',
    'sales_orders': 'Sales Orders',
    'delivery-challans': 'Delivery Challans',
    'delivery_challans': 'Delivery Challans',
    'retainer-invoices': 'Retainer Invoices',
    'retainer_invoices': 'Retainer Invoices',
    'projects': 'Projects & Time Tracking',
    'tasks': 'Tasks',
    'milestones': 'Milestones',
    'timesheets': 'Timesheets',
    'bills-of-entry': 'Bill of Entry',
    'bills_of_entry': 'Bill of Entry',
    'payment-retention': 'Contractual Retention',
    'payment_retention': 'Contractual Retention',
    'fixed-assets': 'Fixed Assets',
    'fixed_assets': 'Fixed Assets',
    'statutory-audit-logs': 'Statutory Audit Logs',
    'statutory_audit_logs': 'Statutory Audit Logs',
    'tenant-administration': 'Tenant Administration',
    'tenant_administration': 'Tenant Administration',
    'security-compliance': 'Security & Compliance',
    'security_compliance': 'Security & Compliance',
    'gstr1-summary': 'GSTR-1 Summary',
    'gstr1_summary': 'GSTR-1 Summary',
    'gstr3b-summary': 'GSTR-3B Summary',
    'gstr3b_summary': 'GSTR-3B Summary',
    'input-tax-credit-summary': 'Input Tax Credit Summary',
    'input_tax_credit_summary': 'Input Tax Credit Summary',
    'tax-liability-summary': 'Tax Liability Summary',
    'tax_liability_summary': 'Tax Liability Summary',
}


def _setting_bool(value: Any, default: bool) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in ('1', 'true', 'yes', 'on'):
            return True
        if normalized in ('0', 'false', 'no', 'off', ''):
            return False
        return default
    if value is None:
        return default
    return bool(value)


def get_organization_module_preferences(org) -> Dict[str, bool]:
    """
    Returns the raw enterprise preferences dictionary for generalModules for this organisation.
    """
    if not org:
        return dict(DEFAULT_MODULE_SETTINGS)
    gs = getattr(org, 'general_settings', None) or {}
    ep = gs.get('enterprise_preferences', {})
    gm = ep.get('generalModules', {})
    prefs = dict(DEFAULT_MODULE_SETTINGS)
    if isinstance(gm, dict):
        for k in DEFAULT_MODULE_SETTINGS:
            if k in gm:
                prefs[k] = _setting_bool(gm[k], DEFAULT_MODULE_SETTINGS[k])
    return prefs


def get_organization_enabled_modules(org) -> Dict[str, bool]:
    """
    Returns normalized dictionary of module slug -> boolean enabled status.
    Exposed through API endpoints and used for frontend navigation and direct URL routing.
    """
    prefs = get_organization_module_preferences(org)
    return {
        'quotes': bool(prefs.get('enableQuotes', True)),
        'sales_orders': bool(prefs.get('enableSalesOrders', True)),
        'delivery_challans': bool(prefs.get('enableDeliveryChallans', True)),
        'retainer_invoices': bool(prefs.get('enableRetainerInvoices', True)),
        'projects': bool(prefs.get('enableProjectsTimesheets', True)),
        'tasks': bool(prefs.get('enableTasks', False)),
        'milestones': bool(prefs.get('enableMilestones', False)),
        'timesheets': bool(prefs.get('enableTimesheets', False)),
        'bills_of_entry': bool(prefs.get('enableBillsOfEntry', False)),
        'payment_retention': bool(prefs.get('enablePaymentRetention', False)),
        'fixed_assets': bool(prefs.get('enableAccountantFixedAssets', False)),
        'statutory_audit_logs': bool(prefs.get('enableAccountantStatutoryAuditLogs', False)),
        'tenant_administration': bool(prefs.get('enableAccountantTenantAdministration', False)),
        'security_compliance': bool(prefs.get('enableAccountantSecurityCompliance', False)),
        'gstr1_summary': bool(prefs.get('enableGstr1Summary', False)),
        'gstr3b_summary': bool(prefs.get('enableGstr3bSummary', False)),
        'input_tax_credit_summary': bool(prefs.get('enableInputTaxCreditSummary', False)),
        'tax_liability_summary': bool(prefs.get('enableTaxLiabilitySummary', False)),
    }


def is_module_enabled(org, module_key: str) -> bool:
    """
    Checks if a specific module is active for the given organisation.
    """
    if not org:
        return True
    flag_name = MODULE_KEY_MAP.get(str(module_key).lower())
    if not flag_name:
        # Unknown or ungated modules (like Invoices, Customers, Vendors) default to enabled
        return True
    prefs = get_organization_module_preferences(org)
    return bool(prefs.get(flag_name, False))


def validate_module_dependencies(org, proposed_prefs: Dict[str, Any]) -> Tuple[bool, Optional[str]]:
    """
    Validates module dependencies before applying proposed updates.
    Returns (is_valid: bool, error_message: Optional[str]).
    """
    if not isinstance(proposed_prefs, dict):
        return False, "Invalid preferences payload format."

    enable_so = _setting_bool(proposed_prefs.get('enableSalesOrders'), True)
    enable_dc = _setting_bool(proposed_prefs.get('enableDeliveryChallans'), True)

    # Dependency Rule 1: Delivery Challans requires Sales Orders to be enabled
    if enable_dc and not enable_so:
        return False, (
            "Delivery Challans depends on Sales Orders. You cannot disable Sales Orders "
            "while Delivery Challans is active."
        )

    return True, None

