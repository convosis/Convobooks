from email.utils import formataddr, parseaddr

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import validate_email


class UnauthorizedEmailSender(ValueError):
    pass


def normalize_email_address(value):
    if not isinstance(value, str):
        return ''
    address = value.strip()
    if not address or '\r' in address or '\n' in address:
        return ''
    try:
        validate_email(address)
    except ValidationError:
        return ''
    return address


def _configured_address(value, allow_display_name=False):
    if not isinstance(value, str) or '\r' in value or '\n' in value:
        return ''
    candidate = value.strip()
    if allow_display_name:
        _, candidate = parseaddr(candidate)
    return normalize_email_address(candidate)


def _provider_authorized_senders():
    configured_senders = getattr(settings, 'EMAIL_AUTHORIZED_SENDERS', ()) or ()
    candidates = (
        configured_senders.replace(';', ',').split(',')
        if isinstance(configured_senders, str)
        else list(configured_senders)
    )
    if getattr(settings, 'BREVO_API_KEY', '').strip():
        candidates.append(getattr(settings, 'BREVO_SENDER_EMAIL', ''))
    else:
        candidates.append(getattr(settings, 'DEFAULT_FROM_EMAIL', ''))
    return {
        address.lower()
        for candidate in candidates
        if (address := _configured_address(candidate, allow_display_name=True))
    }


def resolve_organization_email_identity(
    organization, from_email=None, reply_to=None,
):
    organization_email = normalize_email_address(getattr(organization, 'email', ''))
    email_settings = getattr(organization, 'email_settings', {}) or {}
    configured_org_sender = normalize_email_address(
        email_settings.get('from_email') if isinstance(email_settings, dict) else ''
    )
    provider_senders = _provider_authorized_senders()
    if getattr(settings, 'BREVO_API_KEY', '').strip():
        system_sender = _configured_address(
            getattr(settings, 'BREVO_SENDER_EMAIL', ''), allow_display_name=True
        )
    else:
        system_sender = _configured_address(
            getattr(settings, 'DEFAULT_FROM_EMAIL', ''), allow_display_name=True
        )
    organization_senders = {
        address.lower()
        for address in (organization_email, configured_org_sender)
        if address
    }
    if isinstance(email_settings, dict):
        extra_org_senders = email_settings.get('authorized_from_emails', [])
        if isinstance(extra_org_senders, list):
            organization_senders.update(
                address.lower()
                for address in map(normalize_email_address, extra_org_senders)
                if address
            )

    if from_email is None:
        sender = next((
            address for address in (organization_email, configured_org_sender, system_sender)
            if address and address.lower() in provider_senders
        ), '')
    else:
        sender = normalize_email_address(from_email)
        if not sender:
            raise ValueError('Enter a valid From email address.')
        if (
            sender.lower() not in provider_senders
            or (
                sender.lower() not in organization_senders
                and sender.lower() != system_sender.lower()
            )
        ):
            raise UnauthorizedEmailSender(
                'This From address is not authorized for the active organization and email provider.'
            )

    if reply_to is None:
        reply_to_address = organization_email
    elif not str(reply_to).strip():
        reply_to_address = ''
    else:
        reply_to_address = normalize_email_address(reply_to)
        if not reply_to_address:
            raise ValueError('Enter a valid Reply-To email address.')

    sender_name = (
        getattr(organization, 'name', '')
        or getattr(organization, 'display_name', '')
        or getattr(settings, 'EMAIL_FROM_NAME', 'Convosis')
    )
    sender_name = str(sender_name).strip()
    if not sender_name or any(ord(character) < 32 or ord(character) == 127 for character in sender_name):
        raise ValueError('A valid organization sender name is required.')

    return {
        'from_email': sender,
        'reply_to': reply_to_address,
        'sender_name': sender_name,
        'organization_email': organization_email,
    }


def resolve_email_sender(from_email=None, sender_name=None):
    candidate = from_email or settings.DEFAULT_FROM_EMAIL
    candidates = (
        candidate,
        getattr(settings, 'BREVO_SENDER_EMAIL', ''),
        getattr(settings, 'DEFAULT_FROM_EMAIL', ''),
    )
    address = ''
    for candidate in candidates:
        address = _configured_address(str(candidate or ''), allow_display_name=True)
        if address:
            break
    if not address:
        raise ValueError('A valid email sender address is not configured.')

    display_name = str(
        sender_name if sender_name is not None
        else getattr(settings, 'EMAIL_FROM_NAME', 'CONVOBOOKSINFO')
    ).strip()
    if (
        not display_name
        or len(display_name) > 200
        or any(ord(character) < 32 or ord(character) == 127 for character in display_name)
    ):
        raise ValueError('A valid email sender display name is not configured.')
    return address, display_name, formataddr((display_name, address))
