from email.utils import formataddr, parseaddr

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import validate_email


def resolve_email_sender(from_email=None):
    candidate = from_email or settings.DEFAULT_FROM_EMAIL
    candidates = (
        candidate,
        getattr(settings, 'BREVO_SENDER_EMAIL', ''),
        getattr(settings, 'DEFAULT_FROM_EMAIL', ''),
    )
    address = ''
    for candidate in candidates:
        _, parsed_address = parseaddr(str(candidate or ''))
        if not parsed_address:
            continue
        try:
            validate_email(parsed_address)
        except ValidationError:
            continue
        address = parsed_address
        break
    if not address:
        raise ValueError('A valid email sender address is not configured.')

    display_name = str(getattr(settings, 'EMAIL_FROM_NAME', 'CONVOBOOKSINFO')).strip()
    if not display_name or '\r' in display_name or '\n' in display_name:
        raise ValueError('A valid email sender display name is not configured.')
    return address, display_name, formataddr((display_name, address))
