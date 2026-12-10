"""Shared GSTIN parsing and validation helpers.

These helpers validate the identifier's structure only; they do not verify that
the registration is active on the GST portal.
"""
import re

GSTIN_PATTERN = re.compile(r'^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$')
PAN_PATTERN = re.compile(r'^[A-Z]{5}\d{4}[A-Z]$')


def normalize_gstin(value):
    return str(value or '').strip().upper()


def validate_gstin_checksum(value):
    value = normalize_gstin(value)
    if not GSTIN_PATTERN.fullmatch(value):
        return False
    total = 0
    factor = 2
    for char in reversed(value[:-1]):
        number = int(char) if char.isdigit() else ord(char) - ord('A') + 10
        product = number * factor
        total += product // 36 + product % 36
        factor = 1 if factor == 2 else 2
    check = (36 - total % 36) % 36
    expected = str(check) if check < 10 else chr(ord('A') + check - 10)
    return value[-1] == expected


def parse_gstin(value, state_codes):
    """Return normalized registration components, or None when invalid."""
    gstin = normalize_gstin(value)
    if (not GSTIN_PATTERN.fullmatch(gstin)
            or gstin[:2] not in state_codes
            or not PAN_PATTERN.fullmatch(gstin[2:12])
            or not validate_gstin_checksum(gstin)):
        return None
    return {
        'gstin': gstin,
        'state_code': gstin[:2],
        'state': state_codes[gstin[:2]],
        'pan': gstin[2:12],
        'registration_entity': gstin[12],
    }
