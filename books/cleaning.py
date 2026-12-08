"""Input validation helpers that collect field errors instead of failing on the first one."""
import re
from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Optional

import phonenumbers
from django.core.exceptions import ValidationError
from django.core.validators import validate_email

GSTIN_RE = re.compile(r'^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$')
PAN_RE = re.compile(r'^[A-Z]{5}\d{4}[A-Z]$')
PHONE_RE = re.compile(r'^[0-9+()\-\s]+$')
EXPENSE_REFERENCE_RE = re.compile(r'^[A-Za-z0-9 #/().:_-]{1,80}$')
REQUIRED = 'This field is required.'
PHONE_ERROR = 'Please enter a valid phone number with the correct country code and format.'

_PHONE_COUNTRY_REGIONS = {
    'india': 'IN', 'in': 'IN',
    'united states': 'US', 'united states of america': 'US', 'usa': 'US', 'us': 'US',
    'canada': 'CA', 'ca': 'CA',
    'united kingdom': 'GB', 'great britain': 'GB', 'uk': 'GB', 'gb': 'GB',
    'australia': 'AU', 'au': 'AU',
    'new zealand': 'NZ', 'nz': 'NZ',
    'singapore': 'SG', 'sg': 'SG',
    'united arab emirates': 'AE', 'uae': 'AE', 'ae': 'AE',
}


def phone_region_for_country(country) -> Optional[str]:
    normalized = str(country or 'India').strip().casefold()
    region = _PHONE_COUNTRY_REGIONS.get(normalized)
    if region:
        return region
    candidate = normalized.upper()
    return candidate if candidate in phonenumbers.SUPPORTED_REGIONS else None


def is_valid_phone_number(value, default_region: Optional[str] = 'IN') -> bool:
    text = str(value or '').strip()
    if not text:
        return True
    if not PHONE_RE.fullmatch(text):
        return False
    if text.count('+') > 1 or ('+' in text and not text.startswith('+')):
        return False
    if text.count('(') != text.count(')'):
        return False

    digits = re.sub(r'\D', '', text)
    if not 7 <= len(digits) <= 15:
        return False
    region = None if text.startswith('+') else default_region
    if not text.startswith('+') and not region:
        return False
    try:
        parsed = phonenumbers.parse(text, region)
    except phonenumbers.NumberParseException:
        return False
    return phonenumbers.is_valid_number(parsed)


def is_valid_mobile_phone_number(value) -> bool:
    text = str(value or '').strip()
    if not text.startswith('+') or not is_valid_phone_number(text, None):
        return False
    try:
        parsed = phonenumbers.parse(text, None)
    except phonenumbers.NumberParseException:
        return False
    return phonenumbers.number_type(parsed) in (
        phonenumbers.PhoneNumberType.MOBILE,
        phonenumbers.PhoneNumberType.FIXED_LINE_OR_MOBILE,
    )


class ApiError(Exception):
    def __init__(self, status=400, message='Bad request.', errors=None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.errors = errors or {}

class Cleaner:
    def __init__(self, data):
        self.d = data if isinstance(data, dict) else {}
        self.errors = {}

    def err(self, key, msg):
        self.errors.setdefault(key, msg)

    def done(self, message='Please correct the highlighted fields.'):
        if self.errors:
            raise ApiError(400, message, self.errors)

    def _blank(self, v):
        return v is None or (isinstance(v, str) and not v.strip())

    def text(self, key, required=False, max_len=255, default='', upper=False,
             pattern=None, pattern_msg='Invalid value.', email=False, phone=False,
             phone_region: Optional[str] = 'IN'):
        v = self.d.get(key)
        if self._blank(v):
            if required:
                self.err(key, REQUIRED)
            return default
        if isinstance(v, (dict, list, bool)):
            self.err(key, 'Invalid value.')
            return default
        v = str(v).strip()
        if upper:
            v = v.upper()
        if len(v) > max_len:
            self.err(key, f'Maximum {max_len} characters.')
            return default
        if pattern is not None and not pattern.match(v):
            self.err(key, pattern_msg)
            return default
        if email:
            raw_v = str(self.d.get(key, ''))
            if any(ch.isspace() for ch in raw_v):
                self.err(key, 'Email address cannot contain spaces.')
                return default
            try:
                validate_email(v)
            except ValidationError:
                self.err(key, 'Enter a valid email address.')
                return default
        if phone and not is_valid_phone_number(v, phone_region):
            self.err(key, PHONE_ERROR)
            return default
        return v

    def number(self, key, required=False, lo=None, hi=None, default=Decimal('0'), places=2):
        v = self.d.get(key)
        if self._blank(v):
            if required:
                self.err(key, REQUIRED)
            return default
        if isinstance(v, (bool, dict, list)):
            self.err(key, 'Enter a valid number.')
            return default
        try:
            clean_str = str(v).replace('₹', '').replace('$', '').replace('€', '').replace(',', '').replace('%', '').strip()
            n = Decimal(clean_str)
        except (InvalidOperation, ValueError):
            self.err(key, 'Enter a valid number.')
            return default
        if not n.is_finite():
            self.err(key, 'Enter a valid number.')
            return default
        if lo is not None and n < lo:
            self.err(key, f'Must be at least {lo}.')
            return default
        if hi is not None and n > hi:
            self.err(key, f'Must be at most {hi}.')
            return default
        return n.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)

    def integer(self, key, lo=None, hi=None, default=None, required=False):
        v = self.d.get(key)
        if self._blank(v):
            if required:
                self.err(key, REQUIRED)
            return default
        if isinstance(v, (bool, dict, list)):
            self.err(key, 'Enter a whole number.')
            return default
        try:
            clean_str = str(v).replace('₹', '').replace('$', '').replace('€', '').replace(',', '').strip()
            n = int(float(clean_str))
        except (ValueError, OverflowError):
            self.err(key, 'Enter a whole number.')
            return default
        if (lo is not None and n < lo) or (hi is not None and n > hi):
            self.err(key, f'Must be between {lo} and {hi}.' if None not in (lo, hi) else 'Value out of range.')
            return default
        return n

    def date(self, key, required=False, default=None):
        v = self.d.get(key)
        if self._blank(v):
            if required:
                self.err(key, REQUIRED)
            return default
        v_str = str(v).strip()
        d = None
        for fmt in ('%Y-%m-%d', '%d/%m/%Y', '%d-%m-%Y', '%Y/%m/%d', '%m/%d/%Y'):
            try:
                import datetime
                d = datetime.datetime.strptime(v_str, fmt).date()
                break
            except ValueError:
                pass
        if not d:
            self.err(key, 'Enter a valid date (YYYY-MM-DD or DD/MM/YYYY).')
            return default
        if not 2000 <= d.year <= 2100:
            self.err(key, 'Date out of range.')
            return default
        return d

    def choice(self, key, choices, default=None, required=False):
        v = self.d.get(key)
        if self._blank(v):
            if required:
                self.err(key, REQUIRED)
            return default
        v = str(v).strip()
        for c in choices:
            if str(c).lower() == v.lower():
                return c
        self.err(key, 'Invalid choice.')
        return default

    def boolean(self, key, default=False):
        v = self.d.get(key)
        if self._blank(v):
            return default
        if isinstance(v, bool):
            return v
        if isinstance(v, str):
            return v.strip().lower() in ('1', 'true', 'on', 'yes')
        return bool(v)
