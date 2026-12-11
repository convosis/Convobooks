"""Authoritative GST collection eligibility decisions.

This module deliberately separates registration eligibility from recipient
classification and from RCM/ITC decisions.  GSTIN parsing proves structure and
checksum only; portal verification is represented separately on the
registration record.
"""
from datetime import date, datetime

from .gstin import parse_gstin


def _state_codes():
    from .services import GST_STATE_CODES
    return GST_STATE_CODES


def _valid_gstin(value):
    return bool(parse_gstin(value, _state_codes()))


def _active_on(registration, event_date):
    event_date = event_date or date.today()
    if isinstance(event_date, datetime):
        event_date = event_date.date()
    elif isinstance(event_date, str):
        try:
            event_date = date.fromisoformat(event_date[:10])
        except ValueError:
            event_date = date.today()
    if not registration.active:
        return False
    status = getattr(registration, 'status', 'active')
    if status != 'active':
        return False
    if registration.effective_from and event_date < registration.effective_from:
        return False
    if registration.effective_to and event_date > registration.effective_to:
        return False
    return True


def registration_for(organization, business_location=None, event_date=None):
    """Return the applicable registration, scoped to the organization."""
    if not organization:
        return None
    from .models import GSTRegistration

    qs = GSTRegistration.objects.filter(organization=organization)
    if business_location is not None:
        branch_reg = qs.filter(business_location=business_location).first()
        if branch_reg:
            return branch_reg
    return qs.filter(business_location__isnull=True).first()


def supplier_collection_eligibility(organization, business_location=None,
                                    event_date=None):
    """Resolve whether the supplying establishment may collect GST.

    Explicit GSTRegistration rows are authoritative.  The legacy fallback is
    retained for organizations created before GST registrations were introduced;
    it is intentionally marked ``legacy_unverified`` and should be migrated to
    an explicit registration before filing.
    """
    registration = registration_for(organization, business_location, event_date)
    if registration:
        valid = _valid_gstin(registration.gstin)
        eligible = valid and _active_on(registration, event_date) and (
            registration.registration_type == 'regular'
        ) and getattr(registration, 'verification_status', 'unverified') != 'invalid'
        reason = 'eligible' if eligible else 'registration_not_eligible'
        return {
            'eligible': eligible,
            'reason': reason,
            'registration': registration,
            'gstin_valid': valid,
            'verification_status': getattr(registration, 'verification_status', 'unverified'),
            'message': '' if eligible else 'GST cannot be collected because the applicable GST registration is missing, invalid, inactive, cancelled, suspended, or composition-based.',
        }

    # Compatibility for pre-registration organizations.  A legacy GSTIN is
    # still structurally validated; no portal verification is implied.
    legacy_gstin = getattr(organization, 'gstin', '') or ''
    legacy_valid = _valid_gstin(legacy_gstin) if legacy_gstin else False
    return {
        'eligible': bool(legacy_gstin == '' or legacy_valid),
        'reason': 'legacy_unverified' if legacy_gstin else 'legacy_compatibility',
        'registration': None,
        'gstin_valid': legacy_valid,
        'verification_status': 'unverified',
        'message': '' if not legacy_gstin or legacy_valid else 'Organization GSTIN is invalid; configure a valid GST registration before collecting GST.',
    }


def party_input_tax_treatment(party):
    """Return supplier-side purchase tax/ITC facts without deciding RCM."""
    treatment = (getattr(party, 'gst_treatment', '') or '').strip().lower()
    gstin = (getattr(party, 'gstin', '') or '').strip().upper()
    valid = _valid_gstin(gstin) if gstin else False
    charged_by_supplier = valid and treatment == 'business_regular'
    return {
        'gstin_valid': valid,
        'supplier_charges_gst': charged_by_supplier,
        'itc_eligible': charged_by_supplier and treatment == 'business_regular',
        'reverse_charge_independent': True,
    }
