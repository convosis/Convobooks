import json

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings


class ComplianceCredentialError(Exception):
    pass


def _cipher():
    key = getattr(settings, 'COMPLIANCE_CREDENTIAL_ENCRYPTION_KEY', '')
    if not key:
        raise ComplianceCredentialError(
            'GST provider credentials are unavailable until COMPLIANCE_CREDENTIAL_ENCRYPTION_KEY is configured.'
        )
    try:
        return Fernet(key.encode('ascii'))
    except (ValueError, UnicodeEncodeError) as error:
        raise ComplianceCredentialError(
            'COMPLIANCE_CREDENTIAL_ENCRYPTION_KEY must be a valid Fernet key.'
        ) from error


def encrypt_credentials(credentials):
    payload = json.dumps(credentials, separators=(',', ':'), sort_keys=True).encode('utf-8')
    return _cipher().encrypt(payload).decode('ascii')


def decrypt_credentials(ciphertext):
    if not ciphertext:
        return {}
    try:
        payload = _cipher().decrypt(ciphertext.encode('ascii'))
        credentials = json.loads(payload.decode('utf-8'))
    except (InvalidToken, UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ComplianceCredentialError('Stored GST provider credentials could not be decrypted.') from error
    if not isinstance(credentials, dict):
        raise ComplianceCredentialError('Stored GST provider credentials have an invalid format.')
    return credentials


def without_legacy_gst_credentials(general_settings):
    if not isinstance(general_settings, dict):
        return {}
    sanitized = dict(general_settings)
    for service_key in ('eway_bill', 'einvoicing'):
        service_settings = sanitized.get(service_key)
        if not isinstance(service_settings, dict):
            continue
        safe_settings = dict(service_settings)
        for key in (
            'username', 'password', 'client_id', 'client_secret', 'api_key',
            'api_secret', 'token', 'access_token', 'refresh_token',
        ):
            safe_settings.pop(key, None)
        sanitized[service_key] = safe_settings
    return sanitized


def has_legacy_gst_credentials(general_settings):
    if not isinstance(general_settings, dict):
        return False
    credential_keys = {
        'username', 'password', 'client_id', 'client_secret', 'api_key',
        'api_secret', 'token', 'access_token', 'refresh_token',
    }
    return any(
        isinstance(general_settings.get(service_key), dict)
        and any(general_settings[service_key].get(key) for key in credential_keys)
        for service_key in ('eway_bill', 'einvoicing')
    )
