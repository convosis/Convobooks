import re

from . import services


CUSTOMER_IMPORT_FIELDS = [
    {
        'key': 'name',
        'label': 'Customer Name',
        'csv_header': 'Name',
        'req': False,
        'aliases': ['name', 'customer_name', 'customer', 'client', 'party', 'display_name', 'full_name'],
    },
    {
        'key': 'company',
        'label': 'Company Name',
        'csv_header': 'Company',
        'aliases': ['company', 'company_name', 'business_name', 'organization', 'org'],
    },
    {
        'key': 'email',
        'label': 'Email Address',
        'csv_header': 'Email',
        'aliases': ['email', 'email_address', 'mail', 'contact_email'],
    },
    {
        'key': 'phone',
        'label': 'Phone Number',
        'csv_header': 'Phone',
        'aliases': ['phone', 'phone_number', 'mobile', 'mobile_number', 'contact_number', 'phone_no'],
    },
    {
        'key': 'state',
        'label': 'Billing State',
        'csv_header': 'State',
        'aliases': ['state', 'state_name', 'billing_state', 'region'],
    },
    {
        'key': 'active',
        'label': 'Status (Active/Inactive)',
        'csv_header': 'Status',
        'aliases': ['active', 'status', 'is_active'],
    },
    {
        'key': 'gstin',
        'label': 'GSTIN',
        'csv_header': 'GSTIN',
        'aliases': ['gstin', 'gst_number', 'gst_no', 'gst'],
    },
    {
        'key': 'pan',
        'label': 'PAN',
        'csv_header': 'PAN',
        'aliases': ['pan', 'pan_number', 'pan_no'],
    },
    {
        'key': 'billing_address',
        'label': 'Billing Address',
        'csv_header': 'Billing Address',
        'aliases': ['billing_address', 'address', 'street', 'street_address'],
    },
    {
        'key': 'billing_city',
        'label': 'City',
        'csv_header': 'City',
        'aliases': ['billing_city', 'city', 'town'],
    },
    {
        'key': 'billing_country',
        'label': 'Billing Country',
        'csv_header': 'Billing Country',
        'aliases': ['billing_country', 'country'],
    },
    {
        'key': 'billing_pincode',
        'label': 'Pincode',
        'csv_header': 'Pincode',
        'aliases': ['billing_pincode', 'pincode', 'pin_code', 'postal_code', 'zip', 'zip_code'],
    },
    {
        'key': 'payment_terms',
        'label': 'Payment Terms (Days)',
        'csv_header': 'Payment terms (days)',
        'aliases': ['payment_terms', 'payment_terms_days', 'terms', 'payment_term', 'credit_days'],
    },
    {
        'key': 'opening_balance',
        'label': 'Opening Balance',
        'csv_header': 'Opening Balance',
        'aliases': ['opening_balance', 'balance', 'opening_bal', 'initial_balance'],
    },
    {
        'key': 'first_name',
        'label': 'First Name',
        'csv_header': 'First Name',
        'aliases': ['first_name', 'firstname', 'given_name', 'contact_first_name'],
    },
    {
        'key': 'last_name',
        'label': 'Last Name',
        'csv_header': 'Last Name',
        'aliases': ['last_name', 'lastname', 'surname', 'contact_last_name'],
    },
    {
        'key': 'contact_person',
        'label': 'Contact Person',
        'csv_header': 'Contact Person',
        'aliases': ['contact_person', 'contact', 'primary_contact', 'attention'],
    },
    {
        'key': 'customer_type',
        'label': 'Customer Type',
        'csv_header': 'Customer Type',
        'aliases': ['customer_type', 'type'],
    },
    {
        'key': 'gst_treatment',
        'label': 'GST Treatment',
        'csv_header': 'GST Treatment',
        'aliases': ['gst_treatment', 'tax_treatment', 'gst_category'],
    },
    {
        'key': 'place_of_supply',
        'label': 'Place of Supply',
        'csv_header': 'Place of Supply',
        'aliases': ['place_of_supply', 'pos', 'placeofsupply'],
    },
]

GST_TREATMENTS = [
    ('business_regular', 'Registered Business – Regular'),
    ('business_composition', 'Registered Business – Composition'),
    ('unregistered', 'Unregistered Business'),
    ('consumer', 'Consumer'),
    ('overseas', 'Overseas'),
    ('sez', 'Special Economic Zone'),
    ('deemed_export', 'Deemed Export'),
]

_GST_TREATMENT_ALIASES = {
    'business_regular': 'business_regular',
    'businessregular': 'business_regular',
    'regular': 'business_regular',
    'registeredbusinessregular': 'business_regular',
    'registeredregular': 'business_regular',
    'business_composition': 'business_composition',
    'businesscomposition': 'business_composition',
    'composition': 'business_composition',
    'registeredbusinesscomposition': 'business_composition',
    'unregistered': 'unregistered',
    'unregisteredbusiness': 'unregistered',
    'consumer': 'consumer',
    'overseas': 'overseas',
    'foreign': 'overseas',
    'sez': 'sez',
    'specialeconomiczone': 'sez',
    'deemedexport': 'deemed_export',
}

_GSTIN_PATTERN = re.compile(r'^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$')
_PAN_PATTERN = re.compile(r'^[A-Z]{5}\d{4}[A-Z]$')
_GSTIN_EMPTY_VALUES = {
    'URP', 'UNREGISTERED', 'CONSUMER', 'NONE', 'NIL', 'NA', 'N/A', '-',
    'NULL', 'NO', 'NOT AVAILABLE', 'NOT REGISTERED',
}


def _normalized_token(value):
    return re.sub(r'[^a-z0-9]', '', str(value or '').strip().casefold())


def _state_aliases():
    aliases = {}
    for code, name in services.GST_STATE_CODES.items():
        aliases[code] = code
        aliases[_normalized_token(name)] = code
    aliases.update({
        'jk': '01',
        'hp': '02',
        'pb': '03',
        'ch': '04',
        'uk': '05',
        'ut': '05',
        'hr': '06',
        'dl': '07',
        'rj': '08',
        'up': '09',
        'br': '10',
        'sk': '11',
        'ar': '12',
        'nl': '13',
        'mn': '14',
        'mz': '15',
        'tr': '16',
        'ml': '17',
        'as': '18',
        'wb': '19',
        'jh': '20',
        'od': '21',
        'or': '21',
        'cg': '22',
        'mp': '23',
        'gj': '24',
        'mh': '27',
        'ka': '29',
        'ga': '30',
        'ld': '31',
        'kl': '32',
        'tn': '33',
        'py': '34',
        'an': '35',
        'tg': '36',
        'ts': '36',
        'ap': '37',
        'la': '38',
        'andamannicobar': '35',
        'jammuandkashmir': '01',
        'uttaranchal': '05',
        'orissa': '21',
        'dadraandnagarhaveli': '26',
        'damananddiu': '26',
        'dadraandnagarhavelianddamananddiu': '26',
    })
    return aliases


def normalize_indian_state(value):
    raw = str(value or '').strip()
    if not raw:
        return None
    bracket = re.match(r'^\[(\d{2})\]\s*(.*)$', raw)
    if bracket:
        code = bracket.group(1)
        name = services.GST_STATE_CODES.get(code)
        provided_name = _normalized_token(bracket.group(2))
        provided_code = _state_aliases().get(provided_name) if provided_name else code
        return (code, name) if name and provided_code == code else None
    code = _state_aliases().get(_normalized_token(raw))
    if not code:
        return None
    return code, services.GST_STATE_CODES[code]


def gstin_checksum_is_valid(gstin):
    if not _GSTIN_PATTERN.fullmatch(gstin or ''):
        return False
    total = 0
    factor = 2
    for char in reversed(gstin[:14]):
        value = int(char) if char.isdigit() else ord(char) - ord('A') + 10
        product = value * factor
        total += product // 36 + product % 36
        factor = 1 if factor == 2 else 2
    expected = (36 - total % 36) % 36
    check_char = str(expected) if expected < 10 else chr(ord('A') + expected - 10)
    return gstin[-1] == check_char


def normalize_customer_type(value):
    token = _normalized_token(value)
    if token in {'business', 'company', 'organisation', 'organization', 'b2b'}:
        return 'business'
    if token in {'individual', 'person', 'consumer', 'b2c'}:
        return 'individual'
    return None


def normalize_gst_treatment(value):
    token = _normalized_token(value)
    return _GST_TREATMENT_ALIASES.get(token)


def _clean_display_name(value):
    cleaned = ''.join(' ' if char in '@#$%^*+=~`<>{}[]\\' else char for char in str(value or '').strip())
    return re.sub(r'\s+', ' ', cleaned).strip()


def prepare_customer_import_record(record, base_record):
    rec = dict(base_record)
    errors = []
    warnings = []
    suggestions = {}
    requires_confirmation = record.get('import_review_required') is True

    raw_name = _clean_display_name(record.get('name'))
    company = str(record.get('company') or '').strip()
    first_name = str(record.get('first_name') or '').strip()
    last_name = str(record.get('last_name') or '').strip()
    rec['first_name'] = first_name[:100]
    rec['last_name'] = last_name[:100]
    rec['company'] = company
    if not str(record.get('contact_person') or '').strip() and (first_name or last_name):
        contact = ' '.join(part for part in (first_name, last_name) if part)
        contact = ''.join(char if (char.isalnum() or char in " .'-") else ' ' for char in contact)
        rec['contact_person'] = re.sub(r'\s+', ' ', contact).strip()[:120]

    raw_type = str(record.get('customer_type') or '').strip()
    customer_type = normalize_customer_type(raw_type) if raw_type else None
    if raw_type and not customer_type:
        errors.append('Customer Type must be Business or Individual.')
    elif customer_type:
        rec['customer_type'] = customer_type
        suggestions['customer_type'] = {'source': 'file', 'confirmed': True}
    elif company:
        rec['customer_type'] = 'business'
        suggestions['customer_type'] = {'source': 'company name', 'confirmed': False}
    elif first_name or last_name:
        rec['customer_type'] = 'individual'
        suggestions['customer_type'] = {'source': 'personal name', 'confirmed': False}
        requires_confirmation = True
        warnings.append('Customer Type is suggested from personal-name fields; confirm that this is an Individual customer.')
    else:
        rec['customer_type'] = ''
        requires_confirmation = True
        errors.append('Customer Type is required; choose Business or Individual.')
        warnings.append('Customer Type is ambiguous; choose Business or Individual.')

    if raw_name:
        rec['name'] = raw_name
    elif rec.get('customer_type') == 'business' and company:
        rec['name'] = _clean_display_name(company)
        suggestions['name'] = {'source': 'company name', 'confirmed': False}
    elif rec.get('customer_type') == 'individual' and (first_name or last_name):
        rec['name'] = _clean_display_name(' '.join(part for part in (first_name, last_name) if part))
        suggestions['name'] = {'source': 'first and last name', 'confirmed': False}
    else:
        rec['name'] = ''
    if not rec.get('name'):
        errors.append('Customer Name is required; provide Name or reliable company/personal name fields.')

    gstin_source = str(record.get('gstin') or '').strip().upper()
    gstin = '' if gstin_source in _GSTIN_EMPTY_VALUES else re.sub(r'[^A-Z0-9]', '', gstin_source)
    rec['gstin'] = gstin
    gstin_state = None
    if gstin:
        if not _GSTIN_PATTERN.fullmatch(gstin):
            errors.append('GSTIN must be a valid 15-character GSTIN.')
        else:
            gstin_state = services.GST_STATE_CODES.get(gstin[:2])
            if not gstin_state:
                errors.append('GSTIN contains an invalid state code.')
            if not _PAN_PATTERN.fullmatch(gstin[2:12]):
                errors.append('GSTIN contains an invalid embedded PAN.')
            if not gstin_checksum_is_valid(gstin):
                errors.append('GSTIN checksum is invalid.')

    pan_source = str(record.get('pan') or '').strip().upper()
    pan = '' if pan_source in {'NONE', 'NIL', 'NA', 'N/A', '-', 'NULL', 'NO', 'NOT AVAILABLE'} else re.sub(r'[^A-Z0-9]', '', pan_source)
    rec['pan'] = pan
    if pan and not _PAN_PATTERN.fullmatch(pan):
        errors.append('PAN must be a valid 10-character PAN.')
    elif gstin and _GSTIN_PATTERN.fullmatch(gstin) and pan and pan != gstin[2:12]:
        errors.append('PAN does not match the PAN embedded in GSTIN.')
    elif gstin and _GSTIN_PATTERN.fullmatch(gstin) and not pan:
        rec['pan'] = gstin[2:12]

    raw_treatment = str(record.get('gst_treatment') or '').strip()
    treatment = normalize_gst_treatment(raw_treatment) if raw_treatment else None
    if raw_treatment and not treatment:
        errors.append('GST Treatment is not one of the supported customer treatments.')
    elif treatment:
        rec['gst_treatment'] = treatment
        suggestions['gst_treatment'] = {'source': 'file', 'confirmed': True}
        if treatment in {'business_regular', 'business_composition', 'sez', 'deemed_export'} and not gstin:
            errors.append('A valid GSTIN is required for this GST Treatment.')
        if gstin and treatment in {'unregistered', 'consumer', 'overseas'}:
            errors.append('GSTIN conflicts with the selected GST Treatment; verify the customer tax details.')
        if treatment == 'deemed_export':
            requires_confirmation = True
            warnings.append('Deemed Export requires manual confirmation; it cannot be inferred from customer details.')
    elif gstin:
        rec['gst_treatment'] = ''
        requires_confirmation = True
        errors.append('GST Treatment must be selected because GSTIN status cannot be verified.')
        warnings.append('A valid GSTIN does not identify Regular, Composition, or SEZ status; select a GST Treatment.')
    else:
        country = str(record.get('billing_country') or '').strip()
        if country and country.casefold() != 'india':
            rec['gst_treatment'] = 'overseas'
            suggestions['gst_treatment'] = {'source': 'billing country', 'confirmed': False}
        elif rec.get('customer_type') == 'individual':
            rec['gst_treatment'] = 'consumer'
            suggestions['gst_treatment'] = {'source': 'customer type', 'confirmed': False}
        elif rec.get('customer_type') == 'business':
            rec['gst_treatment'] = 'unregistered'
            suggestions['gst_treatment'] = {'source': 'customer type and missing GSTIN', 'confirmed': False}
        else:
            rec['gst_treatment'] = ''
        requires_confirmation = True
        warnings.append('GST Treatment needs manual confirmation because it is not provided or verifiable.')

    raw_billing_state = str(record.get('state') or '').strip()
    billing_state = normalize_indian_state(raw_billing_state) if raw_billing_state else None
    if raw_billing_state and not billing_state:
        errors.append('Billing State must match an Indian state/UT name, abbreviation, or GST state code.')

    raw_pos = str(record.get('place_of_supply') or '').strip()
    place_of_supply = normalize_indian_state(raw_pos) if raw_pos else None
    if raw_pos and not place_of_supply:
        country = str(record.get('billing_country') or '').strip()
        if country and country.casefold() != 'india':
            place_of_supply = ('', raw_pos)
        else:
            errors.append('Place of Supply must match an Indian state/UT name, abbreviation, or GST state code.')

    if place_of_supply:
        rec['place_of_supply'] = f'[{place_of_supply[0]}] {place_of_supply[1]}' if place_of_supply[0] else place_of_supply[1]
        suggestions['place_of_supply'] = {'source': 'file', 'confirmed': True}
    elif gstin_state:
        code = gstin[:2]
        rec['place_of_supply'] = f'[{code}] {gstin_state}'
        suggestions['place_of_supply'] = {'source': 'GSTIN state code', 'confirmed': False}
    elif billing_state:
        code, name = billing_state
        rec['place_of_supply'] = f'[{code}] {name}'
        suggestions['place_of_supply'] = {'source': 'billing state', 'confirmed': False}
    else:
        country = str(record.get('billing_country') or '').strip()
        if country and country.casefold() != 'india':
            rec['place_of_supply'] = country
            suggestions['place_of_supply'] = {'source': 'billing country', 'confirmed': False}
        else:
            rec['place_of_supply'] = ''
            requires_confirmation = True
            errors.append('Place of Supply is required when no reliable state/address information is available.')
            warnings.append('Place of Supply cannot be determined; select a state/UT.')

    selected_pos_state = normalize_indian_state(rec.get('place_of_supply'))
    conflict_states = []
    if gstin_state and selected_pos_state and selected_pos_state[0] and selected_pos_state[0] != gstin[:2]:
        conflict_states.append('Place of Supply differs from GSTIN state')
    if billing_state and selected_pos_state and selected_pos_state[0] and selected_pos_state[0] != billing_state[0]:
        conflict_states.append('Place of Supply differs from billing state')
    if gstin_state and billing_state and gstin[:2] != billing_state[0]:
        conflict_states.append('GSTIN state differs from billing state')
    if conflict_states:
        requires_confirmation = True
        warnings.extend(conflict_states)

    if billing_state:
        rec['state'] = billing_state[1]
    elif selected_pos_state:
        rec['state'] = selected_pos_state[1]
    elif rec.get('place_of_supply') and not rec.get('state'):
        rec['state'] = str(rec['place_of_supply'])
    else:
        rec['state'] = ''

    rec['_import_errors'] = errors
    rec['_import_warnings'] = list(dict.fromkeys(warnings))
    rec['_import_suggestions'] = suggestions
    rec['_import_requires_confirmation'] = requires_confirmation or bool(errors)
    return rec
