import base64
import binascii
import io
import os
import re
from decimal import Decimal
from xml.sax.saxutils import escape

from django.core.exceptions import ValidationError


MODULE_LABELS = {
    'quotes': 'Quote',
    'sales-orders': 'Sales Order',
    'invoices': 'Invoice',
    'recurring-invoices': 'Recurring Invoice',
    'retainer-invoices': 'Retainer Invoice',
    'delivery-challans': 'Delivery Challan',
    'credit-notes': 'Credit Note',
    'payments-received': 'Payment Received',
    'purchase-orders': 'Purchase Order',
    'bills': 'Bill',
    'expenses': 'Expense',
    'vendor-credits': 'Vendor Credit',
    'payments-made': 'Payment Made',
}

DEFAULT_SECTIONS = [
    'company', 'document', 'party', 'items', 'totals',
    'payment', 'custom_fields', 'custom_text', 'notes', 'terms', 'signature',
]
DEFAULT_COLUMNS = ['description', 'hsn_sac', 'quantity', 'rate', 'discount', 'tax', 'total']
COLUMN_LABELS = {
    'description': 'Description',
    'hsn_sac': 'HSN/SAC',
    'quantity': 'Qty',
    'unit': 'Unit',
    'rate': 'Rate',
    'discount': 'Discount',
    'tax': 'Tax',
    'total': 'Amount',
}
SECTION_LABELS = {
    'company': 'Company Header',
    'document': 'Document Details',
    'party': 'Customer / Vendor',
    'items': 'Items Table',
    'totals': 'Totals',
    'payment': 'Payment Information',
    'custom_fields': 'Custom Fields',
    'custom_text': 'Custom Text',
    'notes': 'Notes',
    'terms': 'Terms & Conditions',
    'signature': 'Signature',
}
PAGE_SIZES = {
    'A4': 'A4',
    'A5': 'A5',
    'Letter': 'LETTER',
    'Legal': 'LEGAL',
    'Custom': 'CUSTOM',
}
FONT_NAMES = ('Helvetica', 'Times-Roman', 'Courier', 'Vera')
FONT_BOLD_NAMES = {
    'Helvetica': 'Helvetica-Bold',
    'Times-Roman': 'Times-Bold',
    'Courier': 'Courier-Bold',
}
THEME_STYLE_KEYS = (
    'primary_color', 'secondary_color', 'accent_color', 'body_color', 'heading_color',
    'header_background', 'header_text_color', 'table_header_background',
    'table_header_text_color', 'table_border_color', 'alternate_row_background',
    'page_background', 'page_border_enabled', 'page_border_color', 'font_family',
    'font_size', 'heading_size', 'table_padding', 'section_spacing_mm',
    'header_alignment', 'logo_width_mm', 'logo_position', 'footer_style',
    'document_title',
)
LANGUAGE_FONT_FILES = {
    'hi': ('NotoSansDevanagari-Regular.ttf', 'NotoSansDevanagari-Bold.ttf'),
    'ml': ('NotoSansMalayalam-Regular.ttf', 'NotoSansMalayalam-Bold.ttf'),
    'ta': ('NotoSansTamil-Regular.ttf', 'NotoSansTamil-Bold.ttf'),
    'kn': ('NotoSansKannada-Regular.ttf', 'NotoSansKannada-Bold.ttf'),
}
LABEL_TRANSLATIONS = {
    'hi': {
        'Quote': 'कोटेशन', 'Sales Order': 'बिक्री आदेश', 'Invoice': 'चालान',
        'Recurring Invoice': 'आवर्ती चालान', 'Purchase Order': 'खरीद आदेश', 'Bill': 'बिल',
        'Date': 'तारीख', 'Due Date': 'देय तिथि', 'Order Number': 'आदेश संख्या',
        'Status': 'स्थिति', 'CUSTOMER': 'ग्राहक', 'VENDOR': 'विक्रेता',
        'Billing Address': 'बिलिंग पता', 'Shipping Address': 'शिपिंग पता',
        'Email': 'ईमेल', 'Phone': 'फोन', 'GSTIN': 'जीएसटीआईएन',
        'Customer / Vendor': 'ग्राहक / विक्रेता', 'Items': 'मदें',
        'Description': 'विवरण', 'HSN/SAC': 'एचएसएन/एसएसी', 'Qty': 'मात्रा',
        'Unit': 'इकाई', 'Rate': 'दर', 'Discount': 'छूट', 'Tax': 'कर',
        'Amount': 'राशि', 'Subtotal': 'उप-योग', 'CGST': 'सीजीएसटी',
        'SGST': 'एसजीएसटी', 'IGST': 'आईजीएसटी', 'TDS': 'टीडीएस',
        'Adjustment': 'समायोजन', 'Total': 'कुल', 'Balance Due': 'शेष राशि',
        'Totals': 'कुल योग', 'Custom Fields': 'कस्टम फ़ील्ड',
        'Payment Information': 'भुगतान जानकारी', 'Additional Information': 'अतिरिक्त जानकारी',
        'Notes': 'टिप्पणियां', 'Terms & Conditions': 'नियम और शर्तें',
        'Authorized Signature': 'अधिकृत हस्ताक्षर', 'No line items': 'कोई मद नहीं',
        'Page': 'पृष्ठ', 'Thank you for your business.': 'आपके व्यवसाय के लिए धन्यवाद।',
    },
    'ml': {
        'Quote': 'ക്വട്ടേഷൻ', 'Sales Order': 'വിൽപ്പന ഓർഡർ', 'Invoice': 'ഇൻവോയ്സ്',
        'Recurring Invoice': 'ആവർത്തന ഇൻവോയ്സ്', 'Purchase Order': 'വാങ്ങൽ ഓർഡർ', 'Bill': 'ബിൽ',
        'Date': 'തീയതി', 'Due Date': 'അവസാന തീയതി', 'Order Number': 'ഓർഡർ നമ്പർ',
        'Status': 'സ്ഥിതി', 'CUSTOMER': 'ഉപഭോക്താവ്', 'VENDOR': 'വിതരണക്കാരൻ',
        'Billing Address': 'ബില്ലിംഗ് വിലാസം', 'Shipping Address': 'ഷിപ്പിംഗ് വിലാസം',
        'Email': 'ഇമെയിൽ', 'Phone': 'ഫോൺ', 'GSTIN': 'ജിഎസ്ടിഐഎൻ',
        'Customer / Vendor': 'ഉപഭോക്താവ് / വിതരണക്കാരൻ', 'Items': 'ഇനങ്ങൾ',
        'Description': 'വിവരണം', 'HSN/SAC': 'എച്ച്എസ്എൻ/എസ്എസി', 'Qty': 'അളവ്',
        'Unit': 'യൂണിറ്റ്', 'Rate': 'നിരക്ക്', 'Discount': 'കിഴിവ്', 'Tax': 'നികുതി',
        'Amount': 'തുക', 'Subtotal': 'ഉപമൊത്തം', 'CGST': 'സിജിഎസ്ടി',
        'SGST': 'എസ്ജിഎസ്ടി', 'IGST': 'ഐജിഎസ്ടി', 'TDS': 'ടിഡിഎസ്',
        'Adjustment': 'ക്രമീകരണം', 'Total': 'ആകെ', 'Balance Due': 'ബാക്കി തുക',
        'Totals': 'ആകെ തുക', 'Custom Fields': 'ഇഷ്ടാനുസൃത ഫീൽഡുകൾ',
        'Payment Information': 'പേയ്മെന്റ് വിവരങ്ങൾ', 'Additional Information': 'കൂടുതൽ വിവരങ്ങൾ',
        'Notes': 'കുറിപ്പുകൾ', 'Terms & Conditions': 'നിബന്ധനകളും വ്യവസ്ഥകളും',
        'Authorized Signature': 'അംഗീകൃത ഒപ്പ്', 'No line items': 'ഇനങ്ങളില്ല',
        'Page': 'പേജ്', 'Thank you for your business.': 'നിങ്ങളുടെ ബിസിനസിന് നന്ദി.',
    },
    'ta': {
        'Quote': 'விலைப்புள்ளி', 'Sales Order': 'விற்பனை ஆணை', 'Invoice': 'விலைப்பட்டியல்',
        'Recurring Invoice': 'தொடர் விலைப்பட்டியல்', 'Purchase Order': 'கொள்முதல் ஆணை', 'Bill': 'பில்',
        'Date': 'தேதி', 'Due Date': 'செலுத்த வேண்டிய தேதி', 'Order Number': 'ஆர்டர் எண்',
        'Status': 'நிலை', 'CUSTOMER': 'வாடிக்கையாளர்', 'VENDOR': 'விற்பனையாளர்',
        'Billing Address': 'பில்லிங் முகவரி', 'Shipping Address': 'அனுப்பும் முகவரி',
        'Email': 'மின்னஞ்சல்', 'Phone': 'தொலைபேசி', 'GSTIN': 'ஜிஎஸ்டிஐஎன்',
        'Customer / Vendor': 'வாடிக்கையாளர் / விற்பனையாளர்', 'Items': 'பொருட்கள்',
        'Description': 'விளக்கம்', 'HSN/SAC': 'எச்எஸ்என்/எஸ்ஏசி', 'Qty': 'அளவு',
        'Unit': 'அலகு', 'Rate': 'விலை', 'Discount': 'தள்ளுபடி', 'Tax': 'வரி',
        'Amount': 'தொகை', 'Subtotal': 'கூட்டுத்தொகை', 'CGST': 'சிஜிஎஸ்டி',
        'SGST': 'எஸ்ஜிஎஸ்டி', 'IGST': 'ஐஜிஎஸ்டி', 'TDS': 'டிடிஎஸ்',
        'Adjustment': 'சரிசெய்தல்', 'Total': 'மொத்தம்', 'Balance Due': 'நிலுவைத் தொகை',
        'Totals': 'மொத்தங்கள்', 'Custom Fields': 'தனிப்பயன் புலங்கள்',
        'Payment Information': 'கட்டணத் தகவல்', 'Additional Information': 'கூடுதல் தகவல்',
        'Notes': 'குறிப்புகள்', 'Terms & Conditions': 'விதிமுறைகள் மற்றும் நிபந்தனைகள்',
        'Authorized Signature': 'அங்கீகரிக்கப்பட்ட கையொப்பம்', 'No line items': 'பொருட்கள் இல்லை',
        'Page': 'பக்கம்', 'Thank you for your business.': 'உங்கள் வணிகத்திற்கு நன்றி.',
    },
    'kn': {
        'Quote': 'ಬೆಲೆ ಉಲ್ಲೇಖ', 'Sales Order': 'ಮಾರಾಟ ಆದೇಶ', 'Invoice': 'ಸರಕುಪಟ್ಟಿ',
        'Recurring Invoice': 'ಪುನರಾವರ್ತಿತ ಸರಕುಪಟ್ಟಿ', 'Purchase Order': 'ಖರೀದಿ ಆದೇಶ', 'Bill': 'ಬಿಲ್',
        'Date': 'ದಿನಾಂಕ', 'Due Date': 'ಪಾವತಿ ದಿನಾಂಕ', 'Order Number': 'ಆದೇಶ ಸಂಖ್ಯೆ',
        'Status': 'ಸ್ಥಿತಿ', 'CUSTOMER': 'ಗ್ರಾಹಕ', 'VENDOR': 'ಮಾರಾಟಗಾರ',
        'Billing Address': 'ಬಿಲ್ಲಿಂಗ್ ವಿಳಾಸ', 'Shipping Address': 'ರವಾನೆ ವಿಳಾಸ',
        'Email': 'ಇಮೇಲ್', 'Phone': 'ದೂರವಾಣಿ', 'GSTIN': 'ಜಿಎಸ್‌ಟಿಐಎನ್',
        'Customer / Vendor': 'ಗ್ರಾಹಕ / ಮಾರಾಟಗಾರ', 'Items': 'ವಸ್ತುಗಳು',
        'Description': 'ವಿವರಣೆ', 'HSN/SAC': 'ಎಚ್‌ಎಸ್‌ಎನ್/ಎಸ್‌ಎಸಿ', 'Qty': 'ಪ್ರಮಾಣ',
        'Unit': 'ಘಟಕ', 'Rate': 'ದರ', 'Discount': 'ರಿಯಾಯಿತಿ', 'Tax': 'ತೆರಿಗೆ',
        'Amount': 'ಮೊತ್ತ', 'Subtotal': 'ಉಪಮೊತ್ತ', 'CGST': 'ಸಿಜಿಎಸ್‌ಟಿ',
        'SGST': 'ಎಸ್‌ಜಿಎಸ್‌ಟಿ', 'IGST': 'ಐಜಿಎಸ್‌ಟಿ', 'TDS': 'ಟಿಡಿಎಸ್',
        'Adjustment': 'ಹೊಂದಾಣಿಕೆ', 'Total': 'ಒಟ್ಟು', 'Balance Due': 'ಬಾಕಿ ಮೊತ್ತ',
        'Totals': 'ಒಟ್ಟು ಮೊತ್ತ', 'Custom Fields': 'ಕಸ್ಟಮ್ ಕ್ಷೇತ್ರಗಳು',
        'Payment Information': 'ಪಾವತಿ ಮಾಹಿತಿ', 'Additional Information': 'ಹೆಚ್ಚುವರಿ ಮಾಹಿತಿ',
        'Notes': 'ಟಿಪ್ಪಣಿಗಳು', 'Terms & Conditions': 'ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳು',
        'Authorized Signature': 'ಅಧಿಕೃತ ಸಹಿ', 'No line items': 'ಯಾವುದೇ ವಸ್ತುಗಳಿಲ್ಲ',
        'Page': 'ಪುಟ', 'Thank you for your business.': 'ನಿಮ್ಮ ವ್ಯವಹಾರಕ್ಕೆ ಧನ್ಯವಾದಗಳು.',
    },
}


def default_configuration():
    return {
        'page_size': 'A4',
        'custom_page_size': {'width': 210, 'height': 297},
        'orientation': 'portrait',
        'margins': {'top': 14, 'right': 14, 'bottom': 16, 'left': 14},
        'font_family': 'Helvetica',
        'font_size': 9,
        'heading_size': 13,
        'table_padding': 5,
        'section_spacing_mm': 8,
        'primary_color': '#1a56db',
        'secondary_color': '#475569',
        'accent_color': '#0ea5e9',
        'body_color': '#1e293b',
        'heading_color': '#1a56db',
        'header_background': '#ffffff',
        'header_text_color': '#1e293b',
        'table_header_background': '#1a56db',
        'table_header_text_color': '#ffffff',
        'table_border_color': '#cbd5e1',
        'alternate_row_background': '#f8fafc',
        'page_background': '#ffffff',
        'page_border_enabled': False,
        'page_border_color': '#e2e8f0',
        'header_alignment': 'left',
        'show_logo': True,
        'logo_width_mm': 35,
        'logo_height_mm': 22,
        'logo_position': 'left',
        'logo_mode': 'organization',
        'logo_data': '',
        'logo_x_mm': 14,
        'logo_y_mm': 14,
        'logo_alignment': 'left',
        'logo_aspect_ratio': 35 / 22,
        'logo_aspect_ratio_locked': True,
        'logo_placement_mode': 'header',
        'show_company_name': True,
        'show_company_details': True,
        'language': 'en',
        'header_text': '',
        'footer_text': 'Thank you for your business.',
        'footer_style': 'line',
        'footer_page_number': True,
        'document_title': '',
        'section_order': DEFAULT_SECTIONS[:],
        'visibility': {section: True for section in DEFAULT_SECTIONS},
        'columns': DEFAULT_COLUMNS[:],
        'column_labels': {},
        'column_widths': {
            'description': 35, 'hsn_sac': 10, 'quantity': 7, 'unit': 6,
            'rate': 12, 'discount': 10, 'tax': 8, 'total': 12,
        },
        'column_alignments': {
            'description': 'left', 'hsn_sac': 'center', 'quantity': 'right',
            'unit': 'center', 'rate': 'right', 'discount': 'right',
            'tax': 'right', 'total': 'right',
        },
        'totals_visibility': {
            'subtotal': True, 'cgst': True, 'sgst': True, 'igst': True,
            'tax_amount': True, 'tds_amount': True, 'total': True,
            'balance_due': True,
        },
        'totals_labels': {},
        'custom_text': '',
    }


def validate_configuration(value):
    if not isinstance(value, dict):
        raise ValidationError('Template configuration must be an object.')

    config = default_configuration()
    page_size = value.get('page_size', config['page_size'])
    if page_size not in PAGE_SIZES:
        raise ValidationError('Choose a supported page size.')
    config['page_size'] = page_size
    custom_size = value.get('custom_page_size', config['custom_page_size'])
    if not isinstance(custom_size, dict):
        raise ValidationError('Custom page size must be an object.')
    checked_custom_size = {}
    for dimension in ('width', 'height'):
        try:
            size = float(custom_size.get(dimension, config['custom_page_size'][dimension]))
        except (TypeError, ValueError):
            raise ValidationError(f'Custom page {dimension} must be a number.')
        if not 100 <= size <= 500:
            raise ValidationError(f'Custom page {dimension} must be between 100 and 500 mm.')
        checked_custom_size[dimension] = size
    config['custom_page_size'] = checked_custom_size

    orientation = value.get('orientation', config['orientation'])
    if orientation not in ('portrait', 'landscape'):
        raise ValidationError('Orientation must be portrait or landscape.')
    config['orientation'] = orientation

    font_family = value.get('font_family', config['font_family'])
    if font_family not in FONT_NAMES:
        raise ValidationError('Choose a supported PDF font.')
    config['font_family'] = font_family

    try:
        font_size = int(value.get('font_size', config['font_size']))
    except (TypeError, ValueError):
        raise ValidationError('Font size must be a whole number.')
    if not 7 <= font_size <= 16:
        raise ValidationError('Font size must be between 7 and 16 points.')
    config['font_size'] = font_size
    try:
        heading_size = int(value.get('heading_size', config['heading_size']))
    except (TypeError, ValueError):
        raise ValidationError('Heading size must be a whole number.')
    if not 10 <= heading_size <= 28:
        raise ValidationError('Heading size must be between 10 and 28 points.')
    config['heading_size'] = heading_size
    for key, minimum, maximum, message in (
        ('table_padding', 1, 12, 'Table padding must be between 1 and 12 points.'),
        ('section_spacing_mm', 2, 20, 'Section spacing must be between 2 and 20 mm.'),
    ):
        try:
            number = float(value.get(key, config[key]))
        except (TypeError, ValueError):
            raise ValidationError(f'{key.replace("_", " ").title()} must be a number.')
        if not minimum <= number <= maximum:
            raise ValidationError(message)
        config[key] = number

    color = str(value.get('primary_color', config['primary_color']))
    if not re.fullmatch(r'#[0-9a-fA-F]{6}', color):
        raise ValidationError('Primary color must be a six-digit hex color.')
    config['primary_color'] = color
    for key in (
        'secondary_color', 'accent_color', 'body_color', 'heading_color',
        'header_background', 'header_text_color', 'table_header_background',
        'table_header_text_color', 'table_border_color', 'alternate_row_background',
        'page_background', 'page_border_color',
    ):
        color = str(value.get(key, config[key]))
        if not re.fullmatch(r'#[0-9a-fA-F]{6}', color):
            raise ValidationError(f'{key.replace("_", " ").title()} must be a six-digit hex color.')
        config[key] = color

    alignment = value.get('header_alignment', config['header_alignment'])
    if alignment not in ('left', 'center', 'right'):
        raise ValidationError('Header alignment must be left, center, or right.')
    config['header_alignment'] = alignment
    legacy_logo_position = value.get('logo_position', config['logo_position'])
    if legacy_logo_position not in ('left', 'right'):
        raise ValidationError('Logo position must be left or right.')
    logo_alignment = value.get('logo_alignment', legacy_logo_position)
    if logo_alignment not in ('left', 'center', 'right'):
        raise ValidationError('Logo alignment must be left, center, or right.')
    config['logo_alignment'] = logo_alignment
    config['logo_position'] = 'right' if logo_alignment == 'right' else 'left'
    logo_mode = value.get('logo_mode', config['logo_mode'])
    if logo_mode not in ('organization', 'custom', 'none'):
        raise ValidationError('Choose an organization, custom, or no logo.')
    config['logo_mode'] = logo_mode
    logo_data = value.get('logo_data', config['logo_data'])
    if not isinstance(logo_data, str):
        raise ValidationError('Logo image data must be text.')
    if logo_data:
        match = re.fullmatch(r'data:image/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})', logo_data)
        if not match:
            raise ValidationError('Upload a PNG or JPEG logo image.')
        try:
            raw_logo = base64.b64decode(match.group(2), validate=True)
        except (ValueError, binascii.Error):
            raise ValidationError('The uploaded logo is not valid base64 image data.')
        if not raw_logo or len(raw_logo) > 1024 * 1024:
            raise ValidationError('Logo images must be 1 MB or smaller.')
        try:
            from PIL import Image as PillowImage
        except ImportError:
            raise ValidationError('Logo image validation is unavailable on this server.')
        try:
            with PillowImage.open(io.BytesIO(raw_logo)) as image:
                image_width, image_height = image.size
                expected_format = 'PNG' if match.group(1) == 'png' else 'JPEG'
                if image.format != expected_format:
                    raise ValidationError('Upload a PNG or JPEG logo image.')
                if (
                    image_width < 1 or image_height < 1
                    or image_width > 5000 or image_height > 5000
                    or image_width * image_height > 16_000_000
                ):
                    raise ValidationError('Logo dimensions must be at most 5000 px per side and 16 megapixels.')
                image.verify()
        except ValidationError:
            raise
        except (OSError, ValueError, PillowImage.DecompressionBombError):
            raise ValidationError('The uploaded logo is not a valid image.')
    if logo_mode == 'custom' and not logo_data:
        raise ValidationError('Upload a logo before selecting the custom logo.')
    config['logo_data'] = logo_data

    for key, default, minimum, maximum, label in (
        ('logo_width_mm', config['logo_width_mm'], 1, 80, 'Logo width'),
        ('logo_height_mm', config['logo_height_mm'], 1, 80, 'Logo height'),
    ):
        try:
            size = float(value.get(key, default))
        except (TypeError, ValueError):
            raise ValidationError(f'{label} must be a number.')
        if not minimum <= size <= maximum:
            raise ValidationError(f'{label} must be between {minimum} and {maximum} mm.')
        config[key] = size

    for key in ('logo_x_mm', 'logo_y_mm'):
        try:
            position = float(value.get(key, config[key]))
        except (TypeError, ValueError):
            raise ValidationError(f'{key.replace("_", " ").title()} must be a number.')
        if not 0 <= position <= 500:
            raise ValidationError(f'{key.replace("_", " ").title()} must be between 0 and 500 mm.')
        config[key] = position

    try:
        aspect_ratio = float(value.get('logo_aspect_ratio', config['logo_aspect_ratio']))
    except (TypeError, ValueError):
        raise ValidationError('Logo aspect ratio must be a number.')
    if not 0.1 <= aspect_ratio <= 10:
        raise ValidationError('Logo aspect ratio must be between 0.1 and 10.')
    config['logo_aspect_ratio'] = aspect_ratio

    placement_mode = value.get('logo_placement_mode', config['logo_placement_mode'])
    if placement_mode not in ('header', 'free'):
        raise ValidationError('Logo placement must be header or free.')
    config['logo_placement_mode'] = placement_mode
    for key in ('logo_aspect_ratio_locked',):
        if key in value and not isinstance(value[key], bool):
            raise ValidationError('Maintain aspect ratio must be true or false.')
        config[key] = bool(value.get(key, config[key]))

    page_dimensions_mm = {
        'A4': (210, 297),
        'A5': (148, 210),
        'Letter': (215.9, 279.4),
        'Legal': (215.9, 355.6),
        'Custom': (
            config['custom_page_size']['width'],
            config['custom_page_size']['height'],
        ),
    }[page_size]
    page_width_mm, page_height_mm = page_dimensions_mm
    if orientation == 'landscape' and page_height_mm > page_width_mm:
        page_width_mm, page_height_mm = page_height_mm, page_width_mm
    if (
        config['logo_x_mm'] + config['logo_width_mm'] > page_width_mm
        or config['logo_y_mm'] + config['logo_height_mm'] > page_height_mm
    ):
        raise ValidationError('Logo position and size must fit within the selected page.')

    footer_style = value.get('footer_style', config['footer_style'])
    if footer_style not in ('minimal', 'line', 'band'):
        raise ValidationError('Choose a supported footer style.')
    config['footer_style'] = footer_style
    language = value.get('language', config['language'])
    if language not in ('en', 'hi', 'ml', 'ta', 'kn'):
        raise ValidationError('Choose a supported template language.')
    config['language'] = language
    for key in ('page_border_enabled', 'show_logo', 'show_company_name', 'show_company_details', 'footer_page_number'):
        config[key] = bool(value.get(key, config[key]))

    margins = value.get('margins', config['margins'])
    if not isinstance(margins, dict):
        raise ValidationError('Page margins must be an object.')
    checked_margins = {}
    for edge in ('top', 'right', 'bottom', 'left'):
        try:
            margin = float(margins.get(edge, config['margins'][edge]))
        except (TypeError, ValueError):
            raise ValidationError(f'{edge.title()} margin must be a number.')
        if not 5 <= margin <= 40:
            raise ValidationError(f'{edge.title()} margin must be between 5 and 40 mm.')
        checked_margins[edge] = margin
    config['margins'] = checked_margins

    order = value.get('section_order', DEFAULT_SECTIONS)
    if not isinstance(order, list) or set(order) - set(DEFAULT_SECTIONS):
        raise ValidationError('Section order contains an unsupported section.')
    config['section_order'] = list(dict.fromkeys(order + DEFAULT_SECTIONS))

    visibility = value.get('visibility', {})
    if not isinstance(visibility, dict):
        raise ValidationError('Section visibility must be an object.')
    config['visibility'] = {
        section: bool(visibility.get(section, True))
        for section in DEFAULT_SECTIONS
    }

    totals_visibility = value.get('totals_visibility', {})
    if not isinstance(totals_visibility, dict):
        raise ValidationError('Totals visibility must be an object.')
    config['totals_visibility'] = {
        key: bool(totals_visibility.get(key, default))
        for key, default in config['totals_visibility'].items()
    }
    totals_labels = value.get('totals_labels', {})
    if not isinstance(totals_labels, dict):
        raise ValidationError('Totals labels must be an object.')
    config['totals_labels'] = {
        key: str(label).strip()[:40]
        for key, label in totals_labels.items()
        if key in config['totals_visibility'] and str(label).strip()
    }

    columns = value.get('columns', DEFAULT_COLUMNS)
    if not isinstance(columns, list) or not columns or set(columns) - set(COLUMN_LABELS):
        raise ValidationError('Choose one or more supported item columns.')
    config['columns'] = list(dict.fromkeys(columns))

    column_widths = value.get('column_widths', {})
    if not isinstance(column_widths, dict) or set(column_widths) - set(COLUMN_LABELS):
        raise ValidationError('Column widths contain an unsupported item column.')
    checked_widths = {}
    for key, default_width in config['column_widths'].items():
        try:
            width = float(column_widths.get(key, default_width))
        except (TypeError, ValueError):
            raise ValidationError(f'{COLUMN_LABELS[key]} column width must be a number.')
        if not 5 <= width <= 80:
            raise ValidationError(f'{COLUMN_LABELS[key]} column width must be between 5 and 80.')
        checked_widths[key] = width
    config['column_widths'] = checked_widths

    column_alignments = value.get('column_alignments', {})
    if not isinstance(column_alignments, dict) or set(column_alignments) - set(COLUMN_LABELS):
        raise ValidationError('Column alignments contain an unsupported item column.')
    checked_alignments = {}
    for key, default_alignment in config['column_alignments'].items():
        alignment = column_alignments.get(key, default_alignment)
        if alignment not in ('left', 'center', 'right'):
            raise ValidationError(f'{COLUMN_LABELS[key]} alignment must be left, center, or right.')
        checked_alignments[key] = alignment
    config['column_alignments'] = checked_alignments

    labels = value.get('column_labels', {})
    if not isinstance(labels, dict):
        raise ValidationError('Column labels must be an object.')
    config['column_labels'] = {
        key: str(label).strip()[:40]
        for key, label in labels.items()
        if key in COLUMN_LABELS and str(label).strip()
    }

    for key, max_length in (
        ('header_text', 240), ('footer_text', 500), ('custom_text', 2000),
        ('document_title', 120),
    ):
        text = value.get(key, config[key])
        if not isinstance(text, str):
            raise ValidationError(f'{key.replace("_", " ").title()} must be text.')
        config[key] = text.strip()[:max_length]
    return config


def apply_theme_configuration(template_configuration, theme_configuration):
    template = validate_configuration(template_configuration or {})
    theme = validate_configuration({**default_configuration(), **(theme_configuration or {})})
    for key in THEME_STYLE_KEYS:
        if key in (theme_configuration or {}):
            template[key] = theme[key]
    return validate_configuration(template)


def _pdf_font(name, language='en'):
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont

    if language in LANGUAGE_FONT_FILES:
        font_candidates = [('/usr/share/fonts/truetype/noto', LANGUAGE_FONT_FILES[language])]
        windows_fonts = os.path.join(os.environ.get('WINDIR', 'C:\\Windows'), 'Fonts')
        windows_language_fonts = {
            'hi': ('Nirmala.ttf', 'NirmalaB.ttf'),
            'ml': ('kartika.ttf', 'kartikab.ttf'),
            'ta': ('latha.ttf', 'lathab.ttf'),
            'kn': ('tunga.ttf', 'tungab.ttf'),
        }
        font_candidates.append((windows_fonts, windows_language_fonts[language]))
        font_paths = next((
            (os.path.join(directory, regular_file), os.path.join(directory, bold_file))
            for directory, (regular_file, bold_file) in font_candidates
            if os.path.isfile(os.path.join(directory, regular_file))
            and os.path.isfile(os.path.join(directory, bold_file))
        ), None)
        if not font_paths:
            raise ValidationError(
                f'The {language} PDF font is unavailable. Install the Noto language fonts on the server.'
            )
        regular_path, bold_path = font_paths
        regular_name = f'ConvosisNoto{language.upper()}'
        bold_name = f'{regular_name}-Bold'
        registered_fonts = set(pdfmetrics.getRegisteredFontNames())
        if regular_name not in registered_fonts:
            pdfmetrics.registerFont(TTFont(regular_name, regular_path, shapable=True))
        if bold_name not in registered_fonts:
            pdfmetrics.registerFont(TTFont(bold_name, bold_path, shapable=True))
        if not pdfmetrics.getFont(regular_name).shapable:
            raise ValidationError('The selected script requires HarfBuzz shaping; install uharfbuzz on the server.')
        return regular_name, bold_name

    if name != 'Vera':
        return name, FONT_BOLD_NAMES[name]

    import reportlab

    regular_path = os.path.join(reportlab.__path__[0], 'fonts', 'Vera.ttf')
    bold_path = os.path.join(reportlab.__path__[0], 'fonts', 'VeraBd.ttf')
    if not os.path.isfile(regular_path) or not os.path.isfile(bold_path):
        raise ValidationError('The selected Vera font is unavailable in this environment.')
    if 'ConvosisVera' not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont('ConvosisVera', regular_path))
        pdfmetrics.registerFont(TTFont('ConvosisVera-Bold', bold_path))
    return 'ConvosisVera', 'ConvosisVera-Bold'


def _label(language, text):
    return LABEL_TRANSLATIONS.get(language, {}).get(text, text)


def _money(value, currency):
    amount = Decimal(str(value or 0))
    negative = amount < 0
    integer, fraction = f'{abs(amount):.2f}'.split('.')
    if len(integer) > 3:
        prefix, final = integer[:-3], integer[-3:]
        groups = []
        while prefix:
            groups.insert(0, prefix[-2:])
            prefix = prefix[:-2]
        integer = ','.join(groups + [final])
    return f'{"-" if negative else ""}{currency} {integer}.{fraction}'


def _plain(value):
    return escape(str(value if value is not None else '')).replace('\r\n', '\n').replace('\n', '<br/>')


def render_document_pdf(doc, kind, organization, template):
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
    from reportlab.lib.pagesizes import A4, A5, LEGAL, LETTER, landscape, portrait
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.lib.utils import ImageReader
    from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    config = validate_configuration(template.configuration or {})
    if config['page_size'] == 'Custom':
        page_size = (
            config['custom_page_size']['width'] * mm,
            config['custom_page_size']['height'] * mm,
        )
    else:
        page_size = {'A4': A4, 'A5': A5, 'Letter': LETTER, 'Legal': LEGAL}[config['page_size']]
    page_size = landscape(page_size) if config['orientation'] == 'landscape' else portrait(page_size)
    business_location = getattr(doc, 'business_location', None)
    if config['logo_mode'] == 'custom':
        logo_data = config['logo_data']
    elif config['logo_mode'] == 'organization':
        branch_logo = getattr(business_location, 'logo_data', '') if business_location else ''
        logo_data = '' if branch_logo == '__no_logo__' else (
            branch_logo or getattr(organization, 'logo_data', '')
        )
    else:
        logo_data = ''
    logo_reader = None
    if config['show_logo'] and logo_data.startswith('data:image/') and ',' in logo_data:
        try:
            raw_logo = base64.b64decode(logo_data.split(',', 1)[1], validate=True)
            if len(raw_logo) > 5 * 1024 * 1024:
                raise ValidationError('Company logo is too large to include in a PDF.')
            logo_reader = ImageReader(io.BytesIO(raw_logo))
            logo_reader.getSize()
        except ValidationError:
            raise
        except (ValueError, OSError, binascii.Error):
            raise ValidationError('The configured company logo is not a valid image.')
    language = config['language']
    regular_font, bold_font = _pdf_font(config['font_family'], language)
    script_shaping = language != 'en'
    primary = colors.HexColor(config['primary_color'])
    secondary = colors.HexColor(config['secondary_color'])
    accent = colors.HexColor(config['accent_color'])
    body_color = colors.HexColor(config['body_color'])
    heading_color = colors.HexColor(config['heading_color'])
    header_background = colors.HexColor(config['header_background'])
    header_text_color = colors.HexColor(config['header_text_color'])
    table_header_background = colors.HexColor(config['table_header_background'])
    table_header_text_color = colors.HexColor(config['table_header_text_color'])
    table_border_color = colors.HexColor(config['table_border_color'])
    alternate_row_background = colors.HexColor(config['alternate_row_background'])
    page_background = colors.HexColor(config['page_background'])
    page_border_color = colors.HexColor(config['page_border_color'])
    currency = (getattr(organization, 'base_currency', '') or 'INR').upper()
    label = _label(language, MODULE_LABELS[kind])
    section_spacing = config['section_spacing_mm'] * mm
    number = getattr(doc, 'number', '') or getattr(doc, 'profile_name', str(doc.pk))
    document_title = config['document_title'].replace('{document}', label).replace('{number}', str(number))
    display_title = document_title or label
    title = document_title or f'{label} {number}'
    margins = config['margins']
    output = io.BytesIO()
    document = SimpleDocTemplate(
        output,
        pagesize=page_size,
        rightMargin=margins['right'] * mm,
        leftMargin=margins['left'] * mm,
        topMargin=margins['top'] * mm,
        bottomMargin=margins['bottom'] * mm,
        title=title,
        author=organization.name or organization.display_name or 'ConvosisBooks',
    )
    styles = getSampleStyleSheet()
    body_style = ParagraphStyle(
        'PdfTemplateBody', parent=styles['BodyText'], fontName=regular_font,
        fontSize=config['font_size'], leading=config['font_size'] + 3,
        textColor=body_color, spaceAfter=2, shaping=script_shaping,
    )
    small_style = ParagraphStyle(
        'PdfTemplateSmall', parent=body_style, fontSize=max(7, config['font_size'] - 1),
        leading=max(9, config['font_size'] + 1), textColor=colors.HexColor('#475569'),
    )
    heading_style = ParagraphStyle(
        'PdfTemplateHeading', parent=styles['Heading2'], fontName=bold_font,
        fontSize=config['heading_size'], leading=config['heading_size'] + 3,
        textColor=heading_color, spaceBefore=8, spaceAfter=5, shaping=script_shaping,
    )
    table_heading_style = ParagraphStyle(
        'PdfTemplateTableHeading', parent=small_style, fontName=bold_font,
        textColor=table_header_text_color,
    )
    company_heading_style = ParagraphStyle(
        'PdfTemplateCompanyHeading', parent=heading_style,
        textColor=header_text_color,
    )
    company_details_style = ParagraphStyle(
        'PdfTemplateCompanyDetails', parent=small_style,
        textColor=header_text_color,
    )
    right_style = ParagraphStyle('PdfTemplateRight', parent=body_style, alignment=TA_RIGHT)
    sections = {
        'company': [],
        'document': [],
        'party': [],
        'items': [],
        'totals': [],
        'payment': [],
        'custom_fields': [],
        'custom_text': [],
        'notes': [],
        'terms': [],
        'signature': [],
    }
    story = []

    def paragraph(value, style=body_style):
        return Paragraph(_plain(value) or '&nbsp;', style)

    def section_heading(text):
        return Paragraph(_plain(_label(language, text)), heading_style)

    if config['visibility']['company']:
        logo = None
        if logo_reader and config['logo_placement_mode'] == 'header':
            logo = Image(
                io.BytesIO(raw_logo),
                width=config['logo_width_mm'] * mm,
                height=config['logo_height_mm'] * mm,
                kind='proportional' if config['logo_aspect_ratio_locked'] else 'direct',
            )
        company_details = [
            organization.address, ' '.join(filter(None, [organization.city, organization.state, organization.pincode])),
            organization.country, organization.gstin, organization.phone, organization.email, organization.website,
        ]
        if business_location:
            company_details.extend([
                getattr(business_location, 'name', ''),
                getattr(business_location, 'address', ''),
                ' '.join(filter(None, [
                    getattr(business_location, 'city', ''),
                    getattr(business_location, 'state', ''),
                    getattr(business_location, 'pincode', ''),
                ])),
                f"GSTIN: {business_location.gstin}" if getattr(business_location, 'gstin', '') else '',
            ])
        company_lines = []
        if config['show_company_name']:
            company_lines.append(paragraph(organization.name or organization.display_name or 'ConvosisBooks', company_heading_style))
        if config['show_company_details']:
            company_lines.extend(paragraph(line, company_details_style) for line in company_details if line)
        logo_column = min(config['logo_width_mm'] + 7, document.width * 0.35) if logo else 0
        logo_cell = logo
        if logo:
            logo_cell = Table([[logo]], colWidths=[logo_column])
            logo_cell.setStyle(TableStyle([
                ('ALIGN', (0, 0), (-1, -1), config['logo_alignment'].upper()),
                ('LEFTPADDING', (0, 0), (-1, -1), 0),
                ('RIGHTPADDING', (0, 0), (-1, -1), 0),
                ('TOPPADDING', (0, 0), (-1, -1), 0),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
            ]))
        if logo and config['logo_alignment'] == 'center':
            header_cells = [[logo_cell], [company_lines]]
            header_widths = [document.width]
        elif config['logo_alignment'] == 'right':
            header_cells = [[company_lines, logo_cell or '']]
            header_widths = [document.width - logo_column, logo_column]
        else:
            header_cells = [[logo_cell or '', company_lines]]
            header_widths = [logo_column, document.width - logo_column]
        header_table = Table(header_cells, colWidths=header_widths)
        header_table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, -1), header_background),
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('ALIGN', (0, 0), (-1, -1), (
                'CENTER' if config['logo_alignment'] == 'center'
                else config['header_alignment'].upper()
            )),
            ('LEFTPADDING', (0, 0), (-1, -1), 0),
            ('RIGHTPADDING', (0, 0), (-1, -1), 6),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
        ]))
        sections['company'].append(header_table)
        if config['header_text']:
            sections['company'].append(paragraph(config['header_text'], company_details_style))

    if config['visibility']['document']:
        document_rows = [
            [paragraph(display_title.upper(), heading_style), paragraph(number, body_style)],
            [paragraph(_label(language, 'Date'), small_style), paragraph(getattr(doc, 'date', '') or getattr(doc, 'start_date', ''), body_style)],
        ]
        for attr, row_label in (
            ('due_date', 'Due Date'), ('order_number', 'Order Number'),
            ('status', 'Status'), ('frequency', 'Frequency'),
            ('payment_type', 'Payment Type'), ('mode', 'Payment Mode'),
            ('reference', 'Reference'), ('reference_number', 'Reference'),
            ('challan_type', 'Challan Type'), ('vehicle_number', 'Vehicle Number'),
            ('purpose', 'Purpose'), ('reason', 'Reason'),
            ('paid_through', 'Paid Through'),
        ):
            value = getattr(doc, attr, '')
            if value:
                value = str(value).replace('_', ' ').title() if attr in (
                    'status', 'frequency', 'payment_type', 'mode', 'challan_type',
                ) else value
                document_rows.append([paragraph(_label(language, row_label), small_style), paragraph(value, body_style)])
        expense_account = getattr(doc, 'expense_account', None)
        if expense_account:
            document_rows.append([
                paragraph(_label(language, 'Expense Account'), small_style),
                paragraph(getattr(expense_account, 'name', expense_account), body_style),
            ])
        details = Table(document_rows, colWidths=[35 * mm, document.width - 35 * mm])
        details.setStyle(TableStyle([
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('LINEBELOW', (0, 0), (-1, 0), 0.6, primary),
            ('LEFTPADDING', (0, 0), (-1, -1), 4),
            ('RIGHTPADDING', (0, 0), (-1, -1), 4),
            ('TOPPADDING', (0, 0), (-1, -1), 4),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
        ]))
        sections['document'].extend([details, Spacer(1, section_spacing)])

    if config['visibility']['party']:
        party = getattr(doc, 'customer', None) or getattr(doc, 'vendor', None)
        party_name = getattr(party, 'name', '') if party else ''
        def address_text(value, fallback=''):
            if isinstance(value, dict):
                fields = (
                    'attention', 'address', 'address_line_1', 'address_line_2',
                    'line_1', 'line_2', 'street', 'city', 'state', 'pincode',
                    'postal_code', 'country',
                )
                parts = [str(value.get(field) or '').strip() for field in fields]
                address = '\n'.join(dict.fromkeys(part for part in parts if part))
                return address or str(fallback or '').strip()
            return str(value or fallback or '').strip()

        billing_address = address_text(
            getattr(doc, 'billing_address_data', {}) or {},
            getattr(party, 'billing_address', ''),
        )
        shipping_address = address_text(
            getattr(doc, 'shipping_address_data', {}) or {},
            getattr(party, 'shipping_address', ''),
        )
        party_rows = [[paragraph(_label(language, 'CUSTOMER' if getattr(doc, 'customer_id', None) else 'VENDOR'), small_style), paragraph(party_name, body_style)]]
        if billing_address:
            party_rows.append([paragraph(_label(language, 'Billing Address'), small_style), paragraph(billing_address, body_style)])
        if shipping_address:
            party_rows.append([paragraph(_label(language, 'Shipping Address'), small_style), paragraph(shipping_address, body_style)])
        for attr, heading in (('email', 'Email'), ('phone', 'Phone'), ('gstin', 'GSTIN')):
            value = getattr(party, attr, '')
            if value:
                party_rows.append([paragraph(_label(language, heading), small_style), paragraph(value, body_style)])
        party_table = Table(party_rows, colWidths=[35 * mm, document.width - 35 * mm])
        party_table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), alternate_row_background),
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('BOX', (0, 0), (-1, -1), 0.35, table_border_color),
            ('INNERGRID', (0, 0), (-1, -1), 0.25, table_border_color),
            ('LEFTPADDING', (0, 0), (-1, -1), 6),
            ('RIGHTPADDING', (0, 0), (-1, -1), 6),
            ('TOPPADDING', (0, 0), (-1, -1), 5),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
        ]))
        sections['party'].extend([section_heading('Customer / Vendor'), party_table, Spacer(1, section_spacing)])

    line_data = getattr(doc, 'lines_data', None)
    if not isinstance(line_data, list):
        relation = getattr(doc, 'lines', None)
        line_data = list(relation.all()) if relation is not None and hasattr(relation, 'all') else []

    if config['visibility']['items']:
        selected_columns = config['columns']
        column_width_total = sum(config['column_widths'][key] for key in selected_columns)
        alignment_values = {'left': TA_LEFT, 'center': TA_CENTER, 'right': TA_RIGHT}
        column_body_styles = {
            key: ParagraphStyle(
                f'PdfTemplateColumnBody{key}',
                parent=body_style,
                alignment=alignment_values[config['column_alignments'][key]],
            )
            for key in selected_columns
        }
        column_heading_styles = {
            key: ParagraphStyle(
                f'PdfTemplateColumnHeading{key}',
                parent=table_heading_style,
                alignment=alignment_values[config['column_alignments'][key]],
            )
            for key in selected_columns
        }
        headings = [
            paragraph(config['column_labels'].get(key, _label(language, COLUMN_LABELS[key])), column_heading_styles[key])
            for key in selected_columns
        ]
        table_rows = [headings]
        for line in line_data:
            def line_value(key):
                if isinstance(line, dict):
                    return line.get(key, '')
                if key == 'unit':
                    return getattr(getattr(line, 'item', None), 'unit', '')
                return getattr(line, key, '')

            values = {
                'description': line_value('description'),
                'hsn_sac': line_value('hsn_sac'),
                'quantity': line_value('quantity'),
                'unit': line_value('unit'),
                'rate': _money(line_value('rate'), currency),
                'discount': _money(line_value('discount_amount'), currency) if line_value('discount_amount') else f'{line_value("discount_percent") or 0}%',
                'tax': _money(line_value('tax_amount'), currency),
                'total': _money(line_value('line_total') or line_value('amount'), currency),
            }
            table_rows.append([paragraph(values[key], column_body_styles[key]) for key in selected_columns])
        if len(table_rows) == 1:
            table_rows.append([paragraph(_label(language, 'No line items'), column_body_styles[key]) for key in selected_columns])
        item_table = Table(
            table_rows,
            colWidths=[document.width * config['column_widths'][key] / column_width_total for key in selected_columns],
            repeatRows=1,
            hAlign='LEFT',
        )
        item_table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), table_header_background),
            ('TEXTCOLOR', (0, 0), (-1, 0), table_header_text_color),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, alternate_row_background]),
            ('GRID', (0, 0), (-1, -1), 0.35, table_border_color),
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('LEFTPADDING', (0, 0), (-1, -1), config['table_padding']),
            ('RIGHTPADDING', (0, 0), (-1, -1), config['table_padding']),
            ('TOPPADDING', (0, 0), (-1, -1), config['table_padding']),
            ('BOTTOMPADDING', (0, 0), (-1, -1), config['table_padding']),
        ]))
        sections['items'].extend([section_heading('Items'), item_table, Spacer(1, section_spacing)])

    if config['visibility']['totals']:
        total_rows = []
        for attr, row_label in (
            ('subtotal', 'Subtotal'), ('cgst', 'CGST'), ('sgst', 'SGST'),
            ('igst', 'IGST'), ('tax_amount', 'Tax'), ('tds_amount', 'TDS'),
            ('adjustment', 'Adjustment'), ('total', 'Total'),
        ):
            value = getattr(doc, attr, None)
            if attr == 'total' and value is None:
                value = getattr(doc, 'amount', None)
            if config['totals_visibility'].get(attr, True) and value is not None and (attr in ('subtotal', 'total') or Decimal(str(value or 0)) != 0):
                total_rows.append([
                    paragraph(config['totals_labels'].get(attr, _label(language, row_label))),
                    paragraph(_money(value, currency), right_style),
                ])
        if not total_rows:
            total_rows = [[paragraph(_label(language, 'Total')), paragraph(_money(getattr(doc, 'total', 0), currency), right_style)]]
        balance = getattr(doc, 'balance_due', None)
        if balance is None:
            balance = getattr(doc, 'total', 0)
        if kind in ('invoices', 'bills') and config['totals_visibility']['balance_due']:
            total_rows.append([
                paragraph(config['totals_labels'].get('balance_due', _label(language, 'Balance Due'))),
                paragraph(_money(balance, currency), right_style),
            ])
        totals = Table(total_rows, colWidths=[document.width * 0.55, document.width * 0.45], hAlign='RIGHT')
        totals.setStyle(TableStyle([
            ('ALIGN', (1, 0), (1, -1), 'RIGHT'),
            ('LINEABOVE', (0, -1), (-1, -1), 0.6, accent),
            ('FONTNAME', (0, -1), (-1, -1), bold_font),
            ('LEFTPADDING', (0, 0), (-1, -1), 6),
            ('RIGHTPADDING', (0, 0), (-1, -1), 6),
            ('TOPPADDING', (0, 0), (-1, -1), 4),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
        ]))
        sections['totals'].extend([section_heading('Totals'), totals, Spacer(1, section_spacing)])

    custom_fields = getattr(doc, 'custom_fields_data', {}) or {}
    if config['visibility']['custom_fields'] and isinstance(custom_fields, dict) and custom_fields:
        rows = [[paragraph(str(key)), paragraph(str(value))] for key, value in custom_fields.items()]
        sections['custom_fields'].extend([section_heading('Custom Fields'), Table(rows, colWidths=[45 * mm, document.width - 45 * mm]), Spacer(1, 6)])

    if config['visibility']['payment']:
        organization_settings = getattr(organization, 'general_settings', {}) or {}
        bank_details = organization_settings.get('bank_details', '') if isinstance(organization_settings, dict) else ''
        if bank_details:
            sections['payment'].extend([section_heading('Payment Information'), paragraph(bank_details), Spacer(1, 6)])

    if config['visibility']['custom_text'] and config['custom_text']:
        sections['custom_text'].extend([section_heading('Additional Information'), paragraph(config['custom_text']), Spacer(1, 6)])

    for key, attr, heading in (('notes', 'notes', 'Notes'), ('terms', 'terms', 'Terms & Conditions')):
        value = getattr(doc, attr, '')
        if config['visibility'][key] and value:
            sections[key].extend([section_heading(heading), paragraph(value), Spacer(1, 6)])

    signature = getattr(doc, 'signature_data', '') or getattr(organization, 'signature_data', '')
    if config['visibility']['signature'] and signature:
        if signature.startswith('data:image/') and ',' in signature:
            try:
                raw_signature = base64.b64decode(signature.split(',', 1)[1], validate=True)
                if len(raw_signature) > 5 * 1024 * 1024:
                    raise ValidationError('Signature image is too large to include in a PDF.')
                sections['signature'].append(Image(io.BytesIO(raw_signature), width=40 * mm, height=20 * mm, kind='proportional'))
            except (ValueError, binascii.Error):
                raise ValidationError('The configured signature is not a valid image.')
        sections['signature'].extend([
            section_heading(getattr(doc, 'signature_title', '') or organization.signature_title or 'Authorized Signature'),
            paragraph(getattr(doc, 'signed_by', '') or ''),
        ])

    for section in config['section_order']:
        if config['visibility'].get(section, True):
            story.extend(sections.get(section, []))

    footer_text = config['footer_text']

    def draw_footer(canvas, _doc):
        canvas.saveState()
        canvas.setFillColor(page_background)
        canvas.rect(0, 0, page_size[0], page_size[1], stroke=0, fill=1)
        if config['page_border_enabled']:
            canvas.setStrokeColor(page_border_color)
            canvas.setLineWidth(0.7)
            canvas.rect(5 * mm, 5 * mm, page_size[0] - 10 * mm, page_size[1] - 10 * mm, stroke=1, fill=0)
        if config['footer_style'] == 'band':
            canvas.setFillColor(header_background)
            canvas.rect(0, 0, page_size[0], 15 * mm, stroke=0, fill=1)
            canvas.setFillColor(header_text_color)
        else:
            if config['footer_style'] == 'line':
                canvas.setStrokeColor(secondary)
                canvas.setLineWidth(0.5)
                canvas.line(_doc.leftMargin, 13 * mm, page_size[0] - _doc.rightMargin, 13 * mm)
            canvas.setFillColor(colors.HexColor('#64748b'))
        if (
            logo_reader
            and config['logo_placement_mode'] == 'free'
            and config['show_logo']
        ):
            canvas.drawImage(
                logo_reader,
                config['logo_x_mm'] * mm,
                page_size[1] - (config['logo_y_mm'] + config['logo_height_mm']) * mm,
                width=config['logo_width_mm'] * mm,
                height=config['logo_height_mm'] * mm,
                preserveAspectRatio=config['logo_aspect_ratio_locked'],
                anchor='c',
                mask='auto',
            )
        canvas.setFont(regular_font, 8)
        if footer_text:
            canvas.drawString(
                _doc.leftMargin,
                8 * mm,
                _label(language, footer_text)[:120],
                shaping=script_shaping,
            )
        if config['footer_page_number']:
            canvas.drawRightString(
                page_size[0] - _doc.rightMargin,
                8 * mm,
                f'{_label(language, "Page")} {canvas.getPageNumber()}',
                shaping=script_shaping,
            )
        canvas.restoreState()

    document.build(story, onFirstPage=draw_footer, onLaterPages=draw_footer)
    return output.getvalue()
