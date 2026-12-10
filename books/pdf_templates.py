import base64
import binascii
import io
import math
import os
import re
from decimal import Decimal, ROUND_HALF_UP
from types import SimpleNamespace
from xml.sax.saxutils import escape

from django.core.exceptions import ValidationError
from pypdf import PdfReader, PdfWriter
from pypdf.errors import EmptyFileError, PdfReadError, PdfStreamError


MODULE_LABELS = {
    'quotes': 'Quote',
    'sales-orders': 'Sales Order',
    'invoices': 'Invoice',
    'recurring-invoices': 'Recurring Invoice',
    'retainer-invoices': 'Retainer Invoice',
    'delivery-challans': 'Delivery Challan',
    'credit-notes': 'Credit Note',
    'purchase-orders': 'Purchase Order',
    'bills': 'Bill',
    'expenses': 'Expense',
    'payments-received': 'Payment Received',
    'payments-made': 'Payment Made',
    'vendor-credits': 'Vendor Credit',
    'customer-statements': 'Customer Statement',
}

DEFAULT_SECTIONS = [
    'company', 'document', 'party', 'items', 'totals',
    'payment', 'custom_fields', 'custom_text', 'notes', 'terms', 'signature',
    'tracking', 'annexure',
]
DEFAULT_COLUMNS = ['description', 'hsn_sac', 'quantity', 'rate', 'discount', 'tax', 'total']
CANVAS_ELEMENT_DEFAULTS = {
    'logo': (0.06, 0.045, 0.16, 0.075),
    'company_name': (0.25, 0.045, 0.69, 0.035),
    'company_details': (0.25, 0.082, 0.69, 0.07),
    'header_text': (0.06, 0.14, 0.86, 0.025),
    'document_title': (0.06, 0.18, 0.50, 0.04),
    'document_number': (0.06, 0.23, 0.40, 0.025),
    'document_date': (0.60, 0.23, 0.34, 0.045),
    'customer_vendor': (0.06, 0.29, 0.40, 0.03),
    'billing_address': (0.06, 0.33, 0.40, 0.08),
    'shipping_address': (0.52, 0.33, 0.40, 0.08),
    'party_contact': (0.06, 0.42, 0.86, 0.025),
    'items_table': (0.06, 0.47, 0.88, 0.20),
    'payment_details': (0.06, 0.69, 0.42, 0.06),
    'sales_order_discount_summary': (0.06, 0.69, 0.42, 0.06),
    'custom_fields': (0.06, 0.76, 0.42, 0.05),
    'custom_text': (0.06, 0.82, 0.42, 0.04),
    'notes': (0.06, 0.86, 0.42, 0.035),
    'terms': (0.06, 0.90, 0.42, 0.04),
    'signature': (0.56, 0.91, 0.38, 0.035),
    'subtotal': (0.56, 0.69, 0.38, 0.022),
    'cgst': (0.56, 0.715, 0.38, 0.022),
    'sgst': (0.56, 0.740, 0.38, 0.022),
    'igst': (0.56, 0.765, 0.38, 0.022),
    'tax_amount': (0.56, 0.790, 0.38, 0.022),
    'tds_amount': (0.56, 0.815, 0.38, 0.022),
    'adjustment': (0.56, 0.840, 0.38, 0.022),
    'total': (0.56, 0.865, 0.38, 0.022),
    'balance_due': (0.56, 0.890, 0.38, 0.022),
    'footer_text': (0.06, 0.955, 0.65, 0.02),
    'page_number': (0.82, 0.955, 0.12, 0.02),
}
CANVAS_ELEMENT_LABELS = {
    'logo': 'Company logo',
    'company_name': 'Company name',
    'company_details': 'Company address and contact',
    'header_text': 'Header text',
    'document_title': 'Document title',
    'document_number': 'Document number',
    'document_date': 'Document date and status',
    'customer_vendor': 'Customer or vendor',
    'billing_address': 'Billing address',
    'shipping_address': 'Shipping address',
    'party_contact': 'Customer/vendor contact',
    'items_table': 'Items table',
    'payment_details': 'Payment details',
    'sales_order_discount_summary': 'Sales Order discount summary',
    'custom_fields': 'Custom fields',
    'custom_text': 'Custom text',
    'notes': 'Notes',
    'terms': 'Terms and conditions',
    'signature': 'Authorized signature',
    'subtotal': 'Subtotal',
    'cgst': 'CGST',
    'sgst': 'SGST',
    'igst': 'IGST',
    'tax_amount': 'Tax',
    'tds_amount': 'TDS',
    'adjustment': 'Adjustment',
    'total': 'Total',
    'balance_due': 'Balance due',
    'footer_text': 'Footer',
    'page_number': 'Page number',
}
COLUMN_LABELS = {
    'item_number': '#',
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
    'tracking': 'Advanced Tracking Details',
    'annexure': 'Annexure',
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
    'header_alignment', 'logo_width_mm', 'logo_height_mm', 'logo_position',
    'logo_alignment', 'logo_offset_x_mm', 'logo_offset_y_mm', 'footer_style',
    'document_title', 'layout_variant', 'watermark_text', 'footer_text',
    'columns', 'column_labels', 'column_widths', 'column_alignments',
    'section_order',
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
    canvas_elements = {
        key: {
            'x': bounds[0],
            'y': bounds[1],
            'width': bounds[2],
            'height': bounds[3],
            'visible': True,
            'alignment': 'right' if key in (
                'subtotal', 'cgst', 'sgst', 'igst', 'tax_amount',
                'tds_amount', 'adjustment', 'total', 'balance_due',
                'page_number',
            ) else 'left',
            'font_size': 9,
            'bold': key in ('document_title', 'total'),
            'color': '#1e293b',
        }
        for key, bounds in CANVAS_ELEMENT_DEFAULTS.items()
    }
    return {
        'layout_mode': 'flow',
        'canvas_elements': canvas_elements,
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
        'page_background_image': '',
        'page_background_image_mode': 'cover',
        'page_border_enabled': False,
        'page_border_color': '#e2e8f0',
        'header_alignment': 'left',
        'header_font_size': 10,
        'header_bold': False,
        'header_page_mode': 'all',
        'show_logo': True,
        'logo_source': 'organization',
        'logo_data': '',
        'logo_width_mm': 35,
        'logo_height_mm': 22,
        'logo_position': 'top-left',
        'logo_alignment': 'left',
        'logo_offset_x_mm': 0,
        'logo_offset_y_mm': 0,
        'logo_placement_mode': 'header',
        'logo_x_mm': 12,
        'logo_y_mm': 12,
        'logo_maintain_aspect_ratio': True,
        'show_company_name': True,
        'show_company_details': True,
        'language': 'en',
        'header_text': '',
        'footer_text': 'Thank you for your business.',
        'footer_style': 'line',
        'footer_font_size': 8,
        'footer_alignment': 'left',
        'footer_page_number': True,
        'footer_page_number_format': 'page',
        'address_format': 'multiline',
        'payment_stub_enabled': False,
        'payment_stub_title': 'Payment Stub',
        'payment_stub_note': 'Please include this stub with your payment.',
        'payment_stub_position': 'separate_page',
        'advanced_tracking_enabled': False,
        'tracking_label': 'Inventory Tracking Details',
        'batch_details_enabled': False,
        'batch_fields': {
            'batch_reference': {'visible': True, 'label': 'Batch Reference #'},
            'manufacturer_batch': {'visible': True, 'label': 'Manufacturer Batch #'},
            'manufactured_date': {'visible': True, 'label': 'Manufactured Date'},
            'expiry_date': {'visible': True, 'label': 'Expiry Date'},
            'quantity': {'visible': True, 'label': 'Batch Qty'},
        },
        'serial_details_enabled': False,
        'serial_label': 'Serial Number',
        'serial_view': 'auto',
        'annexure_enabled': False,
        'annexure_content': '',
        'annexure_pdf_data': '',
        'annexure_pdf_filename': '',
        'document_title': '',
        'layout_variant': 'standard',
        'watermark_text': '',
        'section_order': DEFAULT_SECTIONS[:],
        'visibility': {section: True for section in DEFAULT_SECTIONS},
        'columns': DEFAULT_COLUMNS[:],
        'column_labels': {},
        'column_widths': {
            'item_number': 5,
            'description': 35, 'hsn_sac': 10, 'quantity': 7, 'unit': 6,
            'rate': 12, 'discount': 10, 'tax': 8, 'total': 12,
        },
        'column_alignments': {
            'item_number': 'center',
            'description': 'left', 'hsn_sac': 'center', 'quantity': 'right',
            'unit': 'center', 'rate': 'right', 'discount': 'right',
            'tax': 'right', 'total': 'right',
        },
        'totals_visibility': {
            'subtotal': True, 'cgst': True, 'sgst': True, 'igst': True,
            'discount': True, 'taxable_amount': True, 'total_gst': True,
            'tcs_amount': True, 'gross_total': True, 'net_settlement': True,
            'tds_amount': True, 'total': True, 'balance_due': True,
        },
        'totals_labels': {},
        'custom_text': '',
    }


def validate_configuration(value):
    if not isinstance(value, dict):
        raise ValidationError('Template configuration must be an object.')

    config = default_configuration()
    layout_mode = value.get('layout_mode', config['layout_mode'])
    if layout_mode not in ('flow', 'canvas'):
        raise ValidationError('Choose a supported PDF layout mode.')
    config['layout_mode'] = layout_mode

    canvas_elements = value.get('canvas_elements', {})
    if not isinstance(canvas_elements, dict) or set(canvas_elements) - set(CANVAS_ELEMENT_DEFAULTS):
        raise ValidationError('Canvas layout contains an unsupported element.')
    checked_canvas_elements = {}
    for key, default in config['canvas_elements'].items():
        element = canvas_elements.get(key, {})
        if not isinstance(element, dict):
            raise ValidationError(f'{CANVAS_ELEMENT_LABELS[key]} settings must be an object.')
        checked = default.copy()
        for dimension in ('x', 'y', 'width', 'height'):
            try:
                number = float(element.get(dimension, checked[dimension]))
            except (TypeError, ValueError):
                raise ValidationError(f'{CANVAS_ELEMENT_LABELS[key]} {dimension} must be a number.')
            if not math.isfinite(number) or not 0 <= number <= 1:
                raise ValidationError(f'{CANVAS_ELEMENT_LABELS[key]} {dimension} must be between 0 and 1.')
            checked[dimension] = number
        if checked['x'] + checked['width'] > 1.000001 or checked['y'] + checked['height'] > 1.000001:
            raise ValidationError(f'{CANVAS_ELEMENT_LABELS[key]} must fit within the page.')
        visible = element.get('visible', checked['visible'])
        bold = element.get('bold', checked['bold'])
        if not isinstance(visible, bool) or not isinstance(bold, bool):
            raise ValidationError(f'{CANVAS_ELEMENT_LABELS[key]} visibility and weight must be true or false.')
        checked['visible'] = visible
        checked['bold'] = bold
        alignment = element.get('alignment', checked['alignment'])
        if alignment not in ('left', 'center', 'right'):
            raise ValidationError(f'{CANVAS_ELEMENT_LABELS[key]} alignment must be left, center, or right.')
        checked['alignment'] = alignment
        try:
            font_size = int(element.get('font_size', checked['font_size']))
        except (TypeError, ValueError):
            raise ValidationError(f'{CANVAS_ELEMENT_LABELS[key]} font size must be a whole number.')
        if not 6 <= font_size <= 36:
            raise ValidationError(f'{CANVAS_ELEMENT_LABELS[key]} font size must be between 6 and 36 points.')
        checked['font_size'] = font_size
        color = str(element.get('color', checked['color']))
        if not re.fullmatch(r'#[0-9a-fA-F]{6}', color):
            raise ValidationError(f'{CANVAS_ELEMENT_LABELS[key]} color must be a six-digit hex color.')
        checked['color'] = color
        checked_canvas_elements[key] = checked
    config['canvas_elements'] = checked_canvas_elements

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
    background_image = value.get('page_background_image', config['page_background_image'])
    if not isinstance(background_image, str):
        raise ValidationError('Background image must be image data.')
    config['page_background_image'] = (
        _validate_background_image_data(background_image) if background_image else ''
    )
    background_image_mode = value.get(
        'page_background_image_mode', config['page_background_image_mode'],
    )
    if background_image_mode not in ('cover', 'contain', 'stretch'):
        raise ValidationError('Choose a supported background image fit.')
    config['page_background_image_mode'] = background_image_mode

    alignment = value.get('header_alignment', config['header_alignment'])
    if alignment not in ('left', 'center', 'right'):
        raise ValidationError('Header alignment must be left, center, or right.')
    config['header_alignment'] = alignment
    try:
        config['header_font_size'] = int(value.get('header_font_size', config['header_font_size']))
    except (TypeError, ValueError):
        raise ValidationError('Header font size must be a whole number.')
    if not 8 <= config['header_font_size'] <= 24:
        raise ValidationError('Header font size must be between 8 and 24 points.')
    header_page_mode = value.get('header_page_mode', config['header_page_mode'])
    if header_page_mode not in ('all', 'first', 'except_first'):
        raise ValidationError('Choose a supported header page display mode.')
    config['header_page_mode'] = header_page_mode
    if not isinstance(value.get('header_bold', config['header_bold']), bool):
        raise ValidationError('Header bold setting must be true or false.')
    config['header_bold'] = value.get('header_bold', config['header_bold'])
    logo_position = value.get('logo_position', config['logo_position'])
    if logo_position not in (
        'left', 'right', 'center',
        'top-left', 'top-center', 'top-right',
        'header-left', 'header-center', 'header-right',
    ):
        raise ValidationError('Choose a supported logo position.')
    config['logo_position'] = logo_position
    logo_alignment = value.get('logo_alignment', config['logo_alignment'])
    if logo_alignment not in ('left', 'center', 'right'):
        raise ValidationError('Logo alignment must be left, center, or right.')
    config['logo_alignment'] = logo_alignment
    logo_source = value.get('logo_source', config['logo_source'])
    if logo_source not in ('organization', 'custom', 'none'):
        raise ValidationError('Choose an organization, uploaded, or no logo source.')
    config['logo_source'] = logo_source
    logo_data = value.get('logo_data', '')
    if not isinstance(logo_data, str):
        raise ValidationError('Template logo must be image data.')
    if logo_source == 'custom':
        config['logo_data'] = _validate_logo_data(logo_data)
    else:
        config['logo_data'] = ''
    layout_variant = value.get('layout_variant', config['layout_variant'])
    if layout_variant not in ('standard', 'convosis_invoice'):
        raise ValidationError('Choose a supported PDF layout.')
    config['layout_variant'] = layout_variant
    footer_style = value.get('footer_style', config['footer_style'])
    if footer_style not in ('minimal', 'line', 'band'):
        raise ValidationError('Choose a supported footer style.')
    config['footer_style'] = footer_style
    try:
        config['footer_font_size'] = int(value.get('footer_font_size', config['footer_font_size']))
    except (TypeError, ValueError):
        raise ValidationError('Footer font size must be a whole number.')
    if not 6 <= config['footer_font_size'] <= 14:
        raise ValidationError('Footer font size must be between 6 and 14 points.')
    footer_alignment = value.get('footer_alignment', config['footer_alignment'])
    if footer_alignment not in ('left', 'center', 'right'):
        raise ValidationError('Footer alignment must be left, center, or right.')
    config['footer_alignment'] = footer_alignment
    page_number_format = value.get(
        'footer_page_number_format', config['footer_page_number_format'],
    )
    if page_number_format not in (
        'page', 'number', 'fraction', 'page_of_total', 'document_page_of_total',
    ):
        raise ValidationError('Choose a supported page number format.')
    config['footer_page_number_format'] = page_number_format
    address_format = value.get('address_format', config['address_format'])
    if address_format not in ('multiline', 'single_line', 'compact'):
        raise ValidationError('Choose a supported address format.')
    config['address_format'] = address_format
    payment_stub_enabled = value.get('payment_stub_enabled', config['payment_stub_enabled'])
    if not isinstance(payment_stub_enabled, bool):
        raise ValidationError('Payment stub setting must be true or false.')
    config['payment_stub_enabled'] = payment_stub_enabled
    payment_stub_position = value.get(
        'payment_stub_position', config['payment_stub_position'],
    )
    if payment_stub_position not in ('first_page', 'separate_page'):
        raise ValidationError('Choose a supported payment stub position.')
    config['payment_stub_position'] = payment_stub_position

    for key in (
        'advanced_tracking_enabled', 'batch_details_enabled',
        'serial_details_enabled', 'annexure_enabled',
    ):
        enabled = value.get(key, config[key])
        if not isinstance(enabled, bool):
            raise ValidationError(f'{key.replace("_", " ").title()} must be true or false.')
        config[key] = enabled

    for key, max_length in (
        ('tracking_label', 80), ('serial_label', 60),
        ('annexure_content', 10000), ('annexure_pdf_filename', 200),
    ):
        text = value.get(key, config[key])
        if not isinstance(text, str):
            raise ValidationError(f'{key.replace("_", " ").title()} must be text.')
        config[key] = text.strip()[:max_length]

    batch_fields = value.get('batch_fields', config['batch_fields'])
    if not isinstance(batch_fields, dict) or set(batch_fields) - set(config['batch_fields']):
        raise ValidationError('Batch detail settings contain an unsupported field.')
    checked_batch_fields = {}
    for key, defaults in config['batch_fields'].items():
        field = batch_fields.get(key, {})
        if not isinstance(field, dict):
            raise ValidationError('Batch detail settings must be objects.')
        visible = field.get('visible', defaults['visible'])
        label = field.get('label', defaults['label'])
        if not isinstance(visible, bool):
            raise ValidationError('Batch detail visibility must be true or false.')
        if not isinstance(label, str):
            raise ValidationError('Batch detail labels must be text.')
        checked_batch_fields[key] = {
            'visible': visible, 'label': label.strip()[:60] or defaults['label'],
        }
    config['batch_fields'] = checked_batch_fields

    serial_view = value.get('serial_view', config['serial_view'])
    if serial_view not in ('auto', 'grid', 'table'):
        raise ValidationError('Choose a supported serial number view.')
    config['serial_view'] = serial_view

    annexure_pdf_data = value.get('annexure_pdf_data', config['annexure_pdf_data'])
    annexure_pdf_filename = value.get(
        'annexure_pdf_filename', config['annexure_pdf_filename'],
    )
    if not isinstance(annexure_pdf_data, str):
        raise ValidationError('Annexure document must be PDF data.')
    if not isinstance(annexure_pdf_filename, str):
        raise ValidationError('Annexure document filename must be text.')
    config['annexure_pdf_data'] = (
        _validate_annexure_pdf_data(annexure_pdf_data) if annexure_pdf_data else ''
    )
    config['annexure_pdf_filename'] = re.split(
        r'[\\/]', annexure_pdf_filename.strip(),
    )[-1][:200]
    language = value.get('language', config['language'])
    if language not in ('en', 'hi', 'ml', 'ta', 'kn'):
        raise ValidationError('Choose a supported template language.')
    config['language'] = language
    try:
        logo_width = float(value.get('logo_width_mm', config['logo_width_mm']))
    except (TypeError, ValueError):
        raise ValidationError('Logo width must be a number.')
    if not 10 <= logo_width <= 80:
        raise ValidationError('Logo width must be between 10 and 80 mm.')
    config['logo_width_mm'] = logo_width
    try:
        logo_height = float(value.get('logo_height_mm', config['logo_height_mm']))
    except (TypeError, ValueError):
        raise ValidationError('Logo height must be a number.')
    if not 5 <= logo_height <= 60:
        raise ValidationError('Logo height must be between 5 and 60 mm.')
    config['logo_height_mm'] = logo_height
    placement_mode = value.get('logo_placement_mode', config['logo_placement_mode'])
    if placement_mode not in ('header', 'free'):
        raise ValidationError('Choose header or free logo placement.')
    config['logo_placement_mode'] = placement_mode
    page_dimensions = {
        'A4': (210, 297),
        'A5': (148, 210),
        'Letter': (215.9, 279.4),
        'Legal': (215.9, 355.6),
        'Custom': (
            config['custom_page_size']['width'],
            config['custom_page_size']['height'],
        ),
    }[config['page_size']]
    page_width, page_height = page_dimensions
    if config['orientation'] == 'landscape':
        page_width, page_height = page_height, page_width
    config['logo_maintain_aspect_ratio'] = bool(
        value.get('logo_maintain_aspect_ratio', config['logo_maintain_aspect_ratio'])
    )
    for key, maximum, dimension, message in (
        ('logo_x_mm', page_width - logo_width if placement_mode == 'free' else 500, 'horizontal', 'Logo horizontal position is outside the page.'),
        ('logo_y_mm', page_height - logo_height if placement_mode == 'free' else 500, 'vertical', 'Logo vertical position is outside the page.'),
    ):
        try:
            position = float(value.get(key, config[key]))
        except (TypeError, ValueError):
            raise ValidationError(f'Logo {dimension} position must be a number.')
        if not 0 <= position <= maximum:
            raise ValidationError(message)
        config[key] = position
    for key, minimum, maximum, message in (
        ('logo_offset_x_mm', -100, 100, 'Logo horizontal offset must be between -100 and 100 mm.'),
        ('logo_offset_y_mm', -100, 100, 'Logo vertical offset must be between -100 and 100 mm.'),
    ):
        try:
            offset = float(value.get(key, config[key]))
        except (TypeError, ValueError):
            raise ValidationError(f'{key.replace("_", " ").title()} must be a number.')
        if not minimum <= offset <= maximum:
            raise ValidationError(message)
        config[key] = offset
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
        ('document_title', 120), ('watermark_text', 80),
        ('payment_stub_title', 80), ('payment_stub_note', 240),
    ):
        text = value.get(key, config[key])
        if not isinstance(text, str):
            raise ValidationError(f'{key.replace("_", " ").title()} must be text.')
        config[key] = text.strip()[:max_length]
    return config


def _validate_annexure_pdf_data(value):
    match = re.fullmatch(
        r'data:application/pdf;base64,([A-Za-z0-9+/]+={0,2})',
        value,
        re.IGNORECASE,
    )
    if not match:
        raise ValidationError('Upload an annexure document in PDF format.')
    try:
        raw = base64.b64decode(match.group(1), validate=True)
    except (ValueError, binascii.Error):
        raise ValidationError('The annexure document is not valid base64 data.')
    if not raw or len(raw) > 5 * 1024 * 1024:
        raise ValidationError('Annexure PDFs must be 5 MB or smaller.')
    if not raw.startswith(b'%PDF-'):
        raise ValidationError('The annexure document is not a valid PDF.')
    try:
        reader = PdfReader(io.BytesIO(raw), strict=True)
        if reader.is_encrypted or not reader.pages:
            raise ValidationError('The annexure PDF must be unencrypted and contain pages.')
    except (EmptyFileError, PdfReadError, PdfStreamError, OSError, ValueError):
        raise ValidationError('The annexure document is not a valid readable PDF.')
    return value


def _validate_logo_data(value):
    match = re.fullmatch(
        r'data:image/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})',
        value,
        re.IGNORECASE,
    )
    if not match:
        raise ValidationError('Upload a PNG, JPEG, WebP, or GIF logo.')
    try:
        raw = base64.b64decode(match.group(2), validate=True)
    except (ValueError, binascii.Error):
        raise ValidationError('The template logo is not valid base64 image data.')
    if not raw or len(raw) > 2 * 1024 * 1024:
        raise ValidationError('Template logos must be 2 MB or smaller.')
    try:
        from PIL import Image as PILImage
        with PILImage.open(io.BytesIO(raw)) as image:
            expected_format = {
                'png': 'PNG',
                'jpeg': 'JPEG',
                'webp': 'WEBP',
                'gif': 'GIF',
            }[match.group(1).lower()]
            if image.format != expected_format:
                raise ValidationError('The template logo content does not match its image type.')
            if image.width * image.height > 20_000_000:
                raise ValidationError('Template logo dimensions are too large.')
            image.verify()
    except ValidationError:
        raise
    except (OSError, ValueError, SyntaxError) as error:
        raise ValidationError('The template logo is not a valid image.') from error
    return value


def _validate_background_image_data(value):
    match = re.fullmatch(
        r'data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})',
        value,
        re.IGNORECASE,
    )
    if not match:
        raise ValidationError('Upload a PNG, JPEG, or WebP page background image.')
    try:
        raw = base64.b64decode(match.group(2), validate=True)
    except (ValueError, binascii.Error):
        raise ValidationError('The page background image is not valid base64 data.')
    if not raw or len(raw) > 2 * 1024 * 1024:
        raise ValidationError('Page background images must be 2 MB or smaller.')
    try:
        from PIL import Image as PILImage
        with PILImage.open(io.BytesIO(raw)) as image:
            expected_format = {
                'png': 'PNG',
                'jpeg': 'JPEG',
                'webp': 'WEBP',
            }[match.group(1).lower()]
            if image.format != expected_format:
                raise ValidationError('The page background image content does not match its type.')
            if image.width * image.height > 20_000_000:
                raise ValidationError('Page background image dimensions are too large.')
            image.verify()
    except ValidationError:
        raise
    except (OSError, ValueError, SyntaxError) as error:
        raise ValidationError('The page background image is not valid.') from error
    return value


def _background_image_reader(configuration):
    data = configuration.get('page_background_image') or ''
    if not data:
        return None
    try:
        from reportlab.lib.utils import ImageReader
        raw = base64.b64decode(data.split(',', 1)[1], validate=True)
        reader = ImageReader(io.BytesIO(raw))
        reader.getSize()
        return reader
    except (IndexError, OSError, ValueError, binascii.Error) as error:
        raise ValidationError('The configured page background image could not be rendered.') from error


def _draw_background_image(canvas, image, mode, page_width, page_height):
    if image is None:
        return
    image_width, image_height = image.getSize()
    if mode == 'stretch':
        canvas.drawImage(image, 0, 0, width=page_width, height=page_height, mask='auto')
        return
    scale = (
        max(page_width / image_width, page_height / image_height)
        if mode == 'cover'
        else min(page_width / image_width, page_height / image_height)
    )
    width = image_width * scale
    height = image_height * scale
    x = (page_width - width) / 2
    y = (page_height - height) / 2
    canvas.saveState()
    if mode == 'cover':
        clip = canvas.beginPath()
        clip.rect(0, 0, page_width, page_height)
        canvas.clipPath(clip, stroke=0, fill=0)
    canvas.drawImage(image, x, y, width=width, height=height, mask='auto')
    canvas.restoreState()


def _page_number_text(config, page, total, document_label, number):
    number_text = str(page)
    if config['footer_page_number_format'] == 'number':
        return number_text
    if config['footer_page_number_format'] == 'fraction':
        return f'{page}/{total}'
    if config['footer_page_number_format'] == 'page_of_total':
        return f'Page {page} of {total}'
    if config['footer_page_number_format'] == 'document_page_of_total':
        return f'{document_label} {number} - Page {page} of {total}'
    return f'Page {page}'


def _format_pdf_address(value, fallback, mode):
    if isinstance(value, dict):
        fields = (
            'attention', 'address', 'address_line_1', 'address_line_2',
            'line_1', 'line_2', 'street', 'city', 'state', 'pincode',
            'postal_code', 'country',
        )
        parts = [str(value.get(field) or '').strip() for field in fields]
        text = '\n'.join(dict.fromkeys(part for part in parts if part))
        text = text or str(fallback or '').strip()
    else:
        text = str(value or fallback or '').strip()
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if mode == 'multiline':
        return '\n'.join(lines)
    separator = ', ' if mode == 'single_line' else ' · '
    return separator.join(lines)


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


def _pdf_line_value(line, key, default=''):
    return line.get(key, default) if isinstance(line, dict) else getattr(line, key, default)


def _sales_order_pdf_totals(doc, lines):
    """Build presentation-only discount totals from persisted line values.

    GST, taxable subtotal, component taxes, TDS/TCS and document totals remain
    sourced from the saved Sales Order; this helper does not recalculate tax.
    """
    cent = Decimal('0.01')
    gross_subtotal = Decimal('0.00')
    discount_total = Decimal('0.00')
    for line in lines:
        if _pdf_line_value(line, 'row_type', 'item') == 'header':
            continue
        quantity = Decimal(str(_pdf_line_value(line, 'quantity', 0) or 0))
        rate = Decimal(str(_pdf_line_value(line, 'rate', 0) or 0))
        gross = (quantity * rate).quantize(cent, rounding=ROUND_HALF_UP)
        gross_subtotal += gross
        discount_type = str(_pdf_line_value(line, 'discount_type', '') or '').lower()
        fixed_discount = Decimal(str(_pdf_line_value(line, 'discount_amount', 0) or 0))
        if discount_type == 'amount' or fixed_discount > 0:
            discount = fixed_discount
        else:
            percentage = Decimal(str(_pdf_line_value(line, 'discount_percent', 0) or 0))
            discount = (quantity * rate * percentage / Decimal('100')).quantize(
                cent, rounding=ROUND_HALF_UP,
            )
        discount_total += min(gross, max(Decimal('0.00'), discount))

    cgst = Decimal(str(getattr(doc, 'cgst', 0) or 0))
    sgst = Decimal(str(getattr(doc, 'sgst', 0) or 0))
    igst = Decimal(str(getattr(doc, 'igst', 0) or 0))
    taxable = Decimal(str(getattr(doc, 'subtotal', 0) or 0))
    tcs = Decimal(str(getattr(doc, 'tcs_amount', 0) or 0))
    adjustment = Decimal(str(getattr(doc, 'adjustment', 0) or 0))
    tds = Decimal(str(getattr(doc, 'tds_amount', 0) or 0))
    calculated_grand_total = taxable + cgst + sgst + igst + tcs + adjustment
    saved_gross_total = getattr(doc, 'gross_total', None)
    gross_total = Decimal(str(saved_gross_total)) if saved_gross_total is not None else calculated_grand_total
    if gross_total == 0 and calculated_grand_total != 0:
        gross_total = calculated_grand_total
    return {
        'subtotal': gross_subtotal,
        'discount': discount_total,
        'taxable': taxable,
        'cgst': cgst,
        'sgst': sgst,
        'igst': igst,
        'total_gst': cgst + sgst + igst,
        'tcs_amount': tcs,
        'adjustment': adjustment,
        'gross_total': gross_total,
        'tds_amount': tds,
        'net_settlement': Decimal(str(getattr(doc, 'net_settlement', None) or getattr(doc, 'total', 0) or 0)),
    }


def _pdf_gst_rate(value):
    rate = Decimal(str(value or 0)).normalize()
    return f'{format(rate, "f")}%'


def _pdf_supplier_gstin(doc, organization):
    business_location = getattr(doc, 'business_location', None)
    return (
        getattr(business_location, 'gstin', '')
        or getattr(organization, 'gstin', '')
        or ''
    )


def _under_hundred(value):
    ones = (
        'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight',
        'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen',
        'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
    )
    tens = (
        '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy',
        'Eighty', 'Ninety',
    )
    if value < 20:
        return ones[value]
    return tens[value // 10] + (f' {ones[value % 10]}' if value % 10 else '')


def _under_thousand(value):
    if value < 100:
        return _under_hundred(value)
    remainder = value % 100
    phrase = f'{_under_hundred(value // 100)} Hundred'
    return f'{phrase} and {_under_hundred(remainder)}' if remainder else phrase


def _indian_number_words(value):
    if value == 0:
        return 'Zero'
    scale_names = ('', 'Thousand', 'Lakh', 'Crore', 'Arab', 'Kharab')
    groups = [value % 1000]
    value //= 1000
    while value:
        groups.append(value % 100)
        value //= 100
    if len(groups) > len(scale_names):
        raise ValidationError('The amount is too large to spell out.')
    parts = [
        f'{_under_thousand(group)} {scale_names[index]}'.strip()
        for index, group in enumerate(groups)
        if group
    ]
    return ' '.join(reversed(parts))


def _amount_in_words(value, currency):
    amount = Decimal(str(value or 0)).quantize(Decimal('0.01'))
    integer, fraction = f'{abs(amount):.2f}'.split('.')
    integer_words = _indian_number_words(int(integer.replace(',', '')))
    currency_name = 'Indian Rupees' if currency == 'INR' else currency
    words = f'{currency_name} {integer_words}'
    if int(fraction):
        words += f' and Paise {_under_hundred(int(fraction))}'
    if amount < 0:
        words = f'Minus {words}'
    return f'{words} Only'


def _plain(value):
    return escape(str(value if value is not None else '')).replace('\r\n', '\n').replace('\n', '<br/>')


def _payment_receipt_allocations(doc):
    relation = getattr(doc, 'allocations', None)
    if hasattr(relation, 'select_related'):
        allocation_rows = relation.select_related('invoice').all()
    elif hasattr(relation, 'all'):
        allocation_rows = relation.all()
    elif isinstance(relation, (list, tuple)):
        allocation_rows = relation
    else:
        allocation_rows = []

    rows = []
    for allocation in allocation_rows:
        if isinstance(allocation, dict):
            invoice = allocation.get('invoice') or {}
            rows.append({
                'invoice_number': allocation.get('invoice_number') or allocation.get('number') or getattr(invoice, 'number', ''),
                'invoice_date': allocation.get('invoice_date') or allocation.get('date') or getattr(invoice, 'date', ''),
                'invoice_amount': allocation.get('invoice_amount', getattr(invoice, 'total', 0)),
                'payment_amount': allocation.get('payment_amount', allocation.get('amount', 0)),
            })
            continue
        invoice = getattr(allocation, 'invoice', None)
        rows.append({
            'invoice_number': getattr(invoice, 'number', ''),
            'invoice_date': getattr(invoice, 'date', ''),
            'invoice_amount': getattr(invoice, 'total', 0),
            'payment_amount': getattr(allocation, 'amount', 0),
        })

    draft_allocations = getattr(doc, 'draft_allocations', None) or []
    if not rows and draft_allocations:
        from .models import Invoice

        invoice_ids = {
            item.get('invoice')
            for item in draft_allocations
            if isinstance(item, dict) and item.get('invoice')
        }
        invoices = Invoice.objects.filter(
            pk__in=invoice_ids,
            organization_id=getattr(doc, 'organization_id', None),
            customer_id=getattr(doc, 'customer_id', None),
        )
        invoices_by_id = {invoice.pk: invoice for invoice in invoices}
        for item in draft_allocations:
            if not isinstance(item, dict):
                continue
            invoice = invoices_by_id.get(item.get('invoice'))
            if invoice:
                rows.append({
                    'invoice_number': invoice.number,
                    'invoice_date': invoice.date,
                    'invoice_amount': invoice.total,
                    'payment_amount': item.get('amount', 0),
                })
    return rows


def _payment_receipt_summary(doc, allocations):
    amount = Decimal(str(getattr(doc, 'amount', 0) or 0))
    tax = Decimal(str(getattr(doc, 'tax_amount', 0) or 0))
    tds = Decimal(str(getattr(doc, 'tds_amount', 0) or 0))
    refunded = Decimal(str(getattr(doc, 'refunded_amount', 0) or 0))
    customer_advance = getattr(doc, 'payment_type', '') == 'customer_advance'
    cash_received = amount + (tax if customer_advance else Decimal('0.00'))
    gross = amount + (tax if customer_advance else tds)
    applied = sum(
        (Decimal(str(row.get('payment_amount', 0) or 0)) for row in allocations),
        Decimal('0.00'),
    )
    return {
        'received': cash_received,
        'applied': applied,
        'refunded': refunded,
        'excess': max(Decimal('0.00'), gross - applied),
        'unused': max(Decimal('0.00'), gross - applied - refunded),
    }


def _render_canvas_document_pdf(doc, kind, organization, config):
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
    from reportlab.lib.pagesizes import A4, A5, LEGAL, LETTER, landscape, portrait
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.lib.utils import ImageReader
    from reportlab.pdfgen.canvas import Canvas
    from reportlab.platypus import Paragraph, Table, TableStyle

    if config['page_size'] == 'Custom':
        page_size = (
            config['custom_page_size']['width'] * mm,
            config['custom_page_size']['height'] * mm,
        )
    else:
        page_size = {'A4': A4, 'A5': A5, 'Letter': LETTER, 'Legal': LEGAL}[config['page_size']]
    page_size = landscape(page_size) if config['orientation'] == 'landscape' else portrait(page_size)
    page_width, page_height = page_size
    elements = config['canvas_elements']
    business_location = getattr(doc, 'business_location', None)
    supplier_gstin = _pdf_supplier_gstin(doc, organization)
    logo_mode = config.get('logo_mode') or (
        'custom' if config.get('logo_source') == 'custom' else 'organization'
    )
    if logo_mode == 'custom':
        logo_data = config['logo_data']
    elif logo_mode == 'organization':
        branch_logo = getattr(business_location, 'logo_data', '') if business_location else ''
        logo_data = '' if branch_logo == '__no_logo__' else (
            branch_logo or getattr(organization, 'logo_data', '')
        )
    else:
        logo_data = ''
    logo_reader = None
    if config['show_logo'] and elements['logo']['visible'] and logo_data.startswith('data:image/') and ',' in logo_data:
        try:
            logo_bytes = base64.b64decode(logo_data.split(',', 1)[1], validate=True)
            logo_reader = ImageReader(io.BytesIO(logo_bytes))
            logo_reader.getSize()
        except (ValueError, OSError, binascii.Error):
            raise ValidationError('The configured company logo is not a valid image.')

    regular_font, bold_font = _pdf_font(config['font_family'], config['language'])
    currency = (getattr(organization, 'base_currency', '') or 'INR').upper()
    shaping = config['language'] != 'en'
    styles = getSampleStyleSheet()
    output = io.BytesIO()
    pdf = Canvas(output, pagesize=page_size, pageCompression=1)
    number = getattr(doc, 'number', '') or getattr(doc, 'profile_name', str(doc.pk))
    title = config['document_title'].replace(
        '{document}', _label(config['language'], MODULE_LABELS[kind]),
    ).replace('{number}', str(number))
    if kind == 'payments-received' and not title:
        title = 'PAYMENT RECEIPT'
    pdf.setTitle(title or f'{MODULE_LABELS[kind]} {number}')
    pdf.setAuthor(organization.name or organization.display_name or 'ConvosisBooks')
    background = colors.HexColor(config['page_background'])
    border = colors.HexColor(config['page_border_color'])
    background_image = _background_image_reader(config)
    alignments = {'left': TA_LEFT, 'center': TA_CENTER, 'right': TA_RIGHT}

    def page_chrome():
        pdf.saveState()
        pdf.setFillColor(background)
        pdf.rect(0, 0, page_width, page_height, stroke=0, fill=1)
        _draw_background_image(
            pdf, background_image, config['page_background_image_mode'],
            page_width, page_height,
        )
        if config['page_border_enabled']:
            pdf.setStrokeColor(border)
            pdf.setLineWidth(0.7)
            pdf.rect(5 * mm, 5 * mm, page_width - 10 * mm, page_height - 10 * mm, stroke=1, fill=0)
        if config['footer_style'] == 'line':
            pdf.setStrokeColor(colors.HexColor(config['secondary_color']))
            pdf.setLineWidth(0.5)
            pdf.line(config['margins']['left'] * mm, 13 * mm, page_width - config['margins']['right'] * mm, 13 * mm)
        elif config['footer_style'] == 'band':
            pdf.setFillColor(colors.HexColor(config['header_background']))
            pdf.rect(0, 0, page_width, 15 * mm, stroke=0, fill=1)
        pdf.restoreState()

    def paragraph_style(key, font_size=None, bold=None, alignment=None):
        element = elements[key]
        return ParagraphStyle(
            f'Canvas{key}',
            parent=styles['BodyText'],
            fontName=bold_font if (element['bold'] if bold is None else bold) else regular_font,
            fontSize=font_size or element['font_size'],
            leading=(font_size or element['font_size']) + 2,
            textColor=colors.HexColor(element['color']),
            alignment=alignments[alignment or element['alignment']],
            spaceAfter=0,
            shaping=shaping,
        )

    def draw_text(key, value, font_size=None, bold=None, alignment=None):
        element = elements[key]
        if not element['visible'] or value is None or value == '':
            return
        x = element['x'] * page_width
        y_top = element['y'] * page_height
        width = element['width'] * page_width
        height = element['height'] * page_height
        paragraph = Paragraph(
            _plain(value), paragraph_style(key, font_size, bold, alignment),
        )
        _wrapped_width, wrapped_height = paragraph.wrap(width, height)
        pdf.saveState()
        clip = pdf.beginPath()
        clip.rect(x, page_height - y_top - height, width, height)
        pdf.clipPath(clip, stroke=0, fill=0)
        paragraph.drawOn(pdf, x, page_height - y_top - min(height, wrapped_height))
        pdf.restoreState()

    def draw_logo():
        element = elements['logo']
        if not logo_reader or not element['visible']:
            return
        pdf.drawImage(
            logo_reader,
            element['x'] * page_width,
            page_height - (element['y'] + element['height']) * page_height,
            width=element['width'] * page_width,
            height=element['height'] * page_height,
            preserveAspectRatio=config['logo_aspect_ratio_locked'],
            anchor='c',
            mask='auto',
        )

    def draw_header_and_footer():
        draw_logo()
        if config['show_company_name']:
            draw_text('company_name', organization.name or organization.display_name or 'ConvosisBooks')
        if config['show_company_details']:
            company_details = [
                organization.address,
                ' '.join(filter(None, [organization.city, organization.state, organization.pincode])),
                organization.country,
                f'GSTIN: {supplier_gstin}' if supplier_gstin else '',
                organization.phone,
                organization.email,
                organization.website,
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
                ])
            draw_text('company_details', '\n'.join(item for item in company_details if item))
        page_number = pdf.getPageNumber()
        show_header = (
            config['header_page_mode'] == 'all'
            or (config['header_page_mode'] == 'first' and page_number == 1)
            or (config['header_page_mode'] == 'except_first' and page_number > 1)
        )
        if show_header:
            draw_text(
                'header_text', config['header_text'],
                font_size=config['header_font_size'],
                bold=config['header_bold'],
                alignment=config['header_alignment'],
            )
        if config['footer_text']:
            draw_text(
                'footer_text', config['footer_text'],
                font_size=config['footer_font_size'],
                alignment=config['footer_alignment'],
            )
        if config['footer_page_number']:
            draw_text(
                'page_number',
                _page_number_text(config, page_number, 1, MODULE_LABELS[kind], number),
                alignment=config['footer_alignment'],
            )

    party = getattr(doc, 'customer', None) or getattr(doc, 'vendor', None)
    is_customer = getattr(doc, 'customer_id', None) is not None
    party_name = getattr(party, 'name', '') if party else ''
    billing_address = getattr(doc, 'billing_address_data', {}) or {}
    shipping_address = getattr(doc, 'shipping_address_data', {}) or {}

    billing_address = _format_pdf_address(
        billing_address, getattr(party, 'billing_address', ''), config['address_format'],
    )
    shipping_address = _format_pdf_address(
        shipping_address, getattr(party, 'shipping_address', ''), config['address_format'],
    )
    date_details = []
    for attr, label in (('date', 'Date'), ('due_date', 'Due Date'), ('order_number', 'Order Number'), ('status', 'Status')):
        value = getattr(doc, attr, None)
        if value:
            date_details.append(f'{_label(config["language"], label)}: {value}')
    if kind == 'sales-orders' and getattr(doc, 'place_of_supply', ''):
        date_details.append(f'{_label(config["language"], "Place of Supply")}: {doc.place_of_supply}')
    if kind == 'payments-received':
        for attr, label in (('mode', 'Payment Mode'), ('reference', 'Reference #')):
            value = getattr(doc, attr, '')
            if value:
                date_details.append(f'{_label(config["language"], label)}: {value}')
    contact_details = [
        f'{label}: {getattr(party, attr, "")}'
        for attr, label in (('email', 'Email'), ('phone', 'Phone'), ('gstin', 'GSTIN'))
        if party and getattr(party, attr, '')
    ]
    canvas_line_data = getattr(doc, 'lines_data', None)
    if not isinstance(canvas_line_data, list):
        relation = getattr(doc, 'lines', None)
        canvas_line_data = list(relation.all()) if relation is not None and hasattr(relation, 'all') else []

    def draw_items_table():
        element = elements['items_table']
        if not element['visible']:
            return False
        if kind == 'payments-received':
            allocations = _payment_receipt_allocations(doc)
            currency = (getattr(organization, 'base_currency', '') or 'INR').upper()
            rows = [[
                Paragraph('Invoice Number', paragraph_style('items_table')),
                Paragraph('Invoice Date', paragraph_style('items_table')),
                Paragraph('Invoice Amount', paragraph_style('items_table')),
                Paragraph('Payment Received', paragraph_style('items_table')),
            ]]
            for allocation in allocations:
                invoice_date = allocation.get('invoice_date')
                if hasattr(invoice_date, 'strftime'):
                    invoice_date = invoice_date.strftime('%d/%m/%Y')
                rows.append([
                    Paragraph(_plain(allocation.get('invoice_number') or '—'), paragraph_style('items_table')),
                    Paragraph(_plain(invoice_date or '—'), paragraph_style('items_table')),
                    Paragraph(_plain(_money(allocation.get('invoice_amount'), currency)), paragraph_style('items_table')),
                    Paragraph(_plain(_money(allocation.get('payment_amount'), currency)), paragraph_style('items_table')),
                ])
            if not allocations:
                rows.append([Paragraph('No invoice allocations', paragraph_style('items_table')), '', '', ''])
            width = element['width'] * page_width
            x = element['x'] * page_width
            table = Table(rows, colWidths=[width * 0.30, width * 0.20, width * 0.25, width * 0.25], repeatRows=1)
            table.setStyle(TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor(config['table_header_background'])),
                ('TEXTCOLOR', (0, 0), (-1, 0), colors.HexColor(config['table_header_text_color'])),
                ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor(config['alternate_row_background'])]),
                ('GRID', (0, 0), (-1, -1), 0.35, colors.HexColor(config['table_border_color'])),
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('LEFTPADDING', (0, 0), (-1, -1), config['table_padding']),
                ('RIGHTPADDING', (0, 0), (-1, -1), config['table_padding']),
                ('TOPPADDING', (0, 0), (-1, -1), config['table_padding']),
                ('BOTTOMPADDING', (0, 0), (-1, -1), config['table_padding']),
            ]))
            top = element['y'] * page_height
            available = max(30 * mm, page_height - top - config['margins']['bottom'] * mm)
            parts = table.split(width, available)
            if len(parts) <= 1:
                table.wrapOn(pdf, width, available)
                table.drawOn(pdf, x, page_height - top - table._height)
                return False
            for index, part in enumerate(parts):
                part.wrapOn(pdf, width, available)
                part.drawOn(pdf, x, page_height - top - part._height)
                if index < len(parts) - 1:
                    pdf.showPage()
                    page_chrome()
                    draw_header_and_footer()
                    top = config['margins']['top'] * mm
                    available = page_height - top - config['margins']['bottom'] * mm
            return True
        line_data = getattr(doc, 'lines_data', None)
        if not isinstance(line_data, list):
            relation = getattr(doc, 'lines', None)
            line_data = list(relation.all()) if relation is not None and hasattr(relation, 'all') else []
        selected_columns = list(config['columns'])
        if kind == 'sales-orders' and 'tax' not in selected_columns:
            insert_at = selected_columns.index('rate') + 1 if 'rate' in selected_columns else len(selected_columns)
            selected_columns.insert(insert_at, 'tax')
        selected_widths = dict(config['column_widths'])
        if kind == 'sales-orders':
            selected_widths['tax'] = max(selected_widths['tax'], 15)
        total_width = sum(selected_widths[key] for key in selected_columns)
        width = element['width'] * page_width
        x = element['x'] * page_width
        body_styles = {
            key: ParagraphStyle(
                f'CanvasItem{key}',
                parent=paragraph_style('items_table'),
                alignment=alignments[config['column_alignments'][key]],
            )
            for key in selected_columns
        }
        headings = [
            Paragraph(
                _plain(config['column_labels'].get(key, _label(config['language'], COLUMN_LABELS[key]))),
                ParagraphStyle(
                    f'CanvasItemHeading{key}',
                    parent=body_styles[key],
                    fontName=bold_font,
                    textColor=colors.HexColor(config['table_header_text_color']),
                ),
            )
            for key in selected_columns
        ]
        rows = [headings]
        section_rows = []
        currency = (getattr(organization, 'base_currency', '') or 'INR').upper()
        for line in line_data:
            def line_value(key):
                if isinstance(line, dict):
                    return line.get(key, '')
                if key == 'unit':
                    return getattr(getattr(line, 'item', None), 'unit', '')
                return getattr(line, key, '')

            if line_value('row_type') == 'header':
                section_style = ParagraphStyle(
                    'PdfTemplateSectionHeading',
                    parent=body_styles[selected_columns[0]],
                    alignment=TA_LEFT,
                    fontName=bold_font,
                    textColor=colors.HexColor(config['table_header_text_color']),
                )
                rows.append([
                    Paragraph(_plain(line_value('description')), section_style),
                    *([''] * (len(selected_columns) - 1)),
                ])
                section_rows.append(len(rows) - 1)
                continue

            values = {
                'description': line_value('description'),
                'hsn_sac': line_value('hsn_sac'),
                'quantity': line_value('quantity'),
                'unit': line_value('unit'),
                'rate': _money(line_value('rate'), currency),
                'discount': _money(line_value('discount_amount'), currency) if line_value('discount_amount') else f'{line_value("discount_percent") or 0}%',
                'tax': (
                    f'{_pdf_gst_rate(line_value("gst_rate"))}\n{_money(line_value("tax_amount"), currency)}'
                    if kind == 'sales-orders' else _money(line_value('tax_amount'), currency)
                ),
                'total': _money(line_value('line_total') or line_value('amount'), currency),
            }
            rows.append([Paragraph(_plain(values[key]), body_styles[key]) for key in selected_columns])
        if len(rows) == 1:
            rows.append([Paragraph(_plain(_label(config['language'], 'No line items')), body_styles[key]) for key in selected_columns])
        table = Table(
            rows,
            colWidths=[width * selected_widths[key] / total_width for key in selected_columns],
            repeatRows=1,
            splitByRow=1,
        )
        table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor(config['table_header_background'])),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.HexColor(config['table_header_text_color'])),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor(config['alternate_row_background'])]),
            ('GRID', (0, 0), (-1, -1), 0.35, colors.HexColor(config['table_border_color'])),
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('LEFTPADDING', (0, 0), (-1, -1), config['table_padding']),
            ('RIGHTPADDING', (0, 0), (-1, -1), config['table_padding']),
            ('TOPPADDING', (0, 0), (-1, -1), config['table_padding']),
            ('BOTTOMPADDING', (0, 0), (-1, -1), config['table_padding']),
        ]))
        for row_index in section_rows:
            table.setStyle(TableStyle([
                ('SPAN', (0, row_index), (-1, row_index)),
                ('BACKGROUND', (0, row_index), (-1, row_index), colors.HexColor(config['table_header_background'])),
                ('TEXTCOLOR', (0, row_index), (-1, row_index), colors.HexColor(config['table_header_text_color'])),
            ]))
        top = element['y'] * page_height
        available = max(30 * mm, page_height - top - config['margins']['bottom'] * mm)
        parts = table.split(width, available)
        if len(parts) <= 1:
            table.wrapOn(pdf, width, available)
            table.drawOn(pdf, x, page_height - top - table._height)
            return False
        for index, part in enumerate(parts):
            part.wrapOn(pdf, width, available)
            part.drawOn(pdf, x, page_height - top - part._height)
            if index < len(parts) - 1:
                pdf.showPage()
                page_chrome()
                draw_header_and_footer()
                top = config['margins']['top'] * mm
                available = page_height - top - config['margins']['bottom'] * mm
        return True

    page_chrome()
    draw_header_and_footer()
    draw_text('document_title', title or _label(config['language'], MODULE_LABELS[kind]))
    draw_text('document_number', f'Number: {number}')
    draw_text('document_date', '\n'.join(date_details))
    draw_text('customer_vendor', f"{_label(config['language'], 'CUSTOMER' if is_customer else 'VENDOR')}: {party_name}")
    draw_text('billing_address', f"{_label(config['language'], 'Billing Address')}\n{billing_address}" if billing_address else '')
    draw_text('shipping_address', f"{_label(config['language'], 'Shipping Address')}\n{shipping_address}" if shipping_address else '')
    draw_text('party_contact', '\n'.join(contact_details))
    sales_order_totals = _sales_order_pdf_totals(doc, canvas_line_data) if kind == 'sales-orders' else None
    if sales_order_totals and config['visibility']['totals']:
        discount_summary = []
        if config['totals_visibility'].get('subtotal', True):
            discount_summary.append(f"Subtotal: {_money(sales_order_totals['subtotal'], currency)}")
        if config['totals_visibility'].get('discount', True):
            discount_summary.append(f"Discount: (-) {_money(sales_order_totals['discount'], currency)}")
        if sales_order_totals['tcs_amount'] and config['totals_visibility'].get('tcs_amount', True):
            discount_summary.append(f"TCS: {_money(sales_order_totals['tcs_amount'], currency)}")
        draw_text('sales_order_discount_summary', '\n'.join(discount_summary))

    split_table = draw_items_table()
    if split_table:
        pdf.showPage()
        page_chrome()
        draw_header_and_footer()

    currency = (getattr(organization, 'base_currency', '') or 'INR').upper()
    total_values = {
        'subtotal': ('subtotal', 'Subtotal'),
        'cgst': ('cgst', 'CGST'),
        'sgst': ('sgst', 'SGST'),
        'igst': ('igst', 'IGST'),
        'tax_amount': ('tax_amount', 'Tax'),
        'tds_amount': ('tds_amount', 'TDS'),
        'adjustment': ('adjustment', 'Adjustment'),
        'total': ('total', 'Total'),
        'balance_due': ('balance_due', 'Balance Due'),
    }
    if kind == 'payments-received':
        summary = _payment_receipt_summary(doc, _payment_receipt_allocations(doc))
        canvas_rows = [
            ('total', 'Amount Received', summary['received']),
            ('subtotal', 'Amount used for Payments', summary['applied']),
            ('tax_amount', 'Amount Refunded', summary['refunded']),
            ('adjustment', 'Amount in Excess', summary['excess']),
            ('balance_due', 'Unused Amount', summary['unused']),
        ]
        for key, label, value in canvas_rows:
            if config['totals_visibility'].get(key, True):
                draw_text(
                    key,
                    f"{config['totals_labels'].get(key, _label(config['language'], label))}: {_money(value, currency)}",
                )
    elif sales_order_totals:
        canvas_summary = [
            ('subtotal', 'taxable_amount', 'Taxable Amount', sales_order_totals['taxable']),
            ('cgst', 'cgst', 'CGST', sales_order_totals['cgst']),
            ('sgst', 'sgst', 'SGST / UTGST', sales_order_totals['sgst']),
            ('igst', 'igst', 'IGST', sales_order_totals['igst']),
            ('tax_amount', 'total_gst', 'Total GST', sales_order_totals['total_gst']),
            ('tds_amount', 'tds_amount', 'TDS Withheld', -sales_order_totals['tds_amount']),
            ('adjustment', 'adjustment', 'Adjustment', sales_order_totals['adjustment']),
            ('total', 'gross_total', 'Grand Total', sales_order_totals['gross_total']),
            ('balance_due', 'net_settlement', 'Net Settlement', sales_order_totals['net_settlement']),
        ]
        for element_key, config_key, label, value in canvas_summary:
            if (
                (config_key in ('taxable_amount', 'gross_total', 'total_gst', 'net_settlement') or Decimal(str(value or 0)) != 0)
                and config['totals_visibility'].get(config_key, True)
            ):
                shown_value = f'(-) {_money(abs(value), currency)}' if config_key == 'tds_amount' and value < 0 else _money(value, currency)
                draw_text(element_key, f"{config['totals_labels'].get(config_key, _label(config['language'], label))}: {shown_value}")
    else:
        for key, (attribute, label) in total_values.items():
            value = getattr(doc, attribute, None)
            if key == 'total' and value is None:
                value = getattr(doc, 'amount', None)
            if key == 'balance_due' and value is None:
                value = getattr(doc, 'total', 0)
            if (
                value is None
                or (key == 'balance_due' and kind not in ('invoices', 'bills'))
                or (key not in ('subtotal', 'total', 'balance_due') and Decimal(str(value or 0)) == 0)
                or not config['totals_visibility'].get(key, True)
            ):
                continue
            draw_text(key, f"{config['totals_labels'].get(key, _label(config['language'], label))}: {_money(value, currency)}")

    payment_details = ''
    organization_settings = getattr(organization, 'general_settings', {}) or {}
    if kind == 'payments-received':
        mode = doc.get_mode_display() if hasattr(doc, 'get_mode_display') else getattr(doc, 'mode', '')
        payment_details = '\n'.join(filter(None, [
            f"Payment Mode: {mode}",
            f"Reference #: {getattr(doc, 'reference', '')}",
            f"Bank Charges: {_money(getattr(doc, 'bank_charges', 0), currency)}",
            f"TDS Deducted: {_money(getattr(doc, 'tds_amount', 0), currency)}",
        ]))
    elif isinstance(organization_settings, dict):
        payment_details = organization_settings.get('bank_details', '')
    draw_text('payment_details', payment_details)
    custom_fields = getattr(doc, 'custom_fields_data', {}) or {}
    if isinstance(custom_fields, dict):
        draw_text('custom_fields', '\n'.join(f'{key}: {value}' for key, value in custom_fields.items()))
    draw_text('custom_text', config['custom_text'])
    notes = getattr(doc, 'notes', '')
    if kind == 'payments-received' and getattr(doc, 'payment_type', '') == 'customer_advance':
        notes = getattr(doc, 'description_of_supply', '')
    draw_text('notes', notes)
    draw_text('terms', getattr(doc, 'terms', ''))

    signature = getattr(doc, 'signature_data', '') or getattr(organization, 'signature_data', '')
    signature_element = elements['signature']
    if signature and signature_element['visible']:
        if signature.startswith('data:image/') and ',' in signature:
            try:
                signature_bytes = base64.b64decode(signature.split(',', 1)[1], validate=True)
                signature_reader = ImageReader(io.BytesIO(signature_bytes))
                signature_reader.getSize()
                pdf.drawImage(
                    signature_reader,
                    signature_element['x'] * page_width,
                    page_height - (signature_element['y'] + signature_element['height']) * page_height,
                    width=signature_element['width'] * page_width,
                    height=signature_element['height'] * page_height,
                    preserveAspectRatio=True,
                    anchor='c',
                    mask='auto',
                )
            except (ValueError, OSError, binascii.Error):
                raise ValidationError('The configured signature is not a valid image.')
        draw_text('signature', '\n'.join(filter(None, [
            getattr(doc, 'signature_title', '') or organization.signature_title or 'Authorized Signature',
            getattr(doc, 'signed_by', ''),
        ])))

    if config['payment_stub_enabled'] and kind in ('invoices', 'bills'):
        pdf.showPage()
        page_chrome()
        amount_due = getattr(doc, 'balance_due', None)
        if amount_due is None:
            amount_due = getattr(doc, 'total', 0)
        pdf.setFillColor(colors.HexColor(config['heading_color']))
        pdf.setFont(bold_font, config['heading_size'])
        pdf.drawString(
            config['margins']['left'] * mm,
            page_height - 35 * mm,
            config['payment_stub_title'],
        )
        pdf.setFillColor(colors.HexColor(config['body_color']))
        pdf.setFont(regular_font, config['font_size'])
        stub_rows = [
            (MODULE_LABELS[kind], str(number)),
            ('Customer / Vendor', party_name),
            ('Due Date', str(getattr(doc, 'due_date', '') or '')),
            ('Amount Due', _money(amount_due, currency)),
        ]
        y = page_height - 50 * mm
        for label, value in stub_rows:
            pdf.drawString(config['margins']['left'] * mm, y, f'{label}: {value}')
            y -= 8 * mm
        if config['payment_stub_note']:
            pdf.setFillColor(colors.HexColor(config['secondary_color']))
            pdf.setFont(regular_font, max(7, config['font_size'] - 1))
            pdf.drawString(
                config['margins']['left'] * mm, y - 4 * mm,
                config['payment_stub_note'][:160],
            )

    pdf.save()
    return output.getvalue()


def render_document_pdf(doc, kind, organization, template):
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
    from reportlab.lib.pagesizes import A4, A5, LEGAL, LETTER, landscape, portrait
    from reportlab.pdfgen.canvas import Canvas
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    class NumberedCanvas(Canvas):
        def __init__(self, *args, page_number_renderer=None, **kwargs):
            super().__init__(*args, **kwargs)
            self.page_number_renderer = page_number_renderer
            self.saved_page_states = []

        def showPage(self):
            self.saved_page_states.append(dict(self.__dict__))
            self._startPage()

        def save(self):
            total_pages = len(self.saved_page_states)
            for state in self.saved_page_states:
                self.__dict__.update(state)
                if self.page_number_renderer:
                    self.page_number_renderer(self, self._pageNumber, total_pages)
                Canvas.showPage(self)
            Canvas.save(self)

    def canvas_factory(*args, **kwargs):
        return NumberedCanvas(
            *args, page_number_renderer=draw_total_page_number, **kwargs,
        )

    config = validate_configuration(template.configuration or {})
    convosis_layout = config['layout_variant'] == 'convosis_invoice'
    if config['layout_mode'] == 'canvas':
        rendered_pdf = _render_canvas_document_pdf(doc, kind, organization, config)
        rendered_pdf = _append_canvas_appendices(
            rendered_pdf, doc, kind, organization, config,
        )
        return _append_uploaded_annexure_pdf(rendered_pdf, config)
    if config['page_size'] == 'Custom':
        page_size = (
            config['custom_page_size']['width'] * mm,
            config['custom_page_size']['height'] * mm,
        )
    else:
        page_size = {'A4': A4, 'A5': A5, 'Letter': LETTER, 'Legal': LEGAL}[config['page_size']]
    page_size = landscape(page_size) if config['orientation'] == 'landscape' else portrait(page_size)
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
    background_image = _background_image_reader(config)
    currency = (getattr(organization, 'base_currency', '') or 'INR').upper()
    label = _label(language, MODULE_LABELS[kind])
    section_spacing = config['section_spacing_mm'] * mm
    number = getattr(doc, 'number', '') or getattr(doc, 'profile_name', str(doc.pk))
    document_title = config['document_title'].replace('{document}', label).replace('{number}', str(number))
    if convosis_layout:
        document_title = 'TAX INVOICE' if kind == 'invoices' else label.upper()
    display_title = document_title or ('PAYMENT RECEIPT' if kind == 'payments-received' else label)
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
    convosis_title_style = ParagraphStyle(
        'PdfTemplateConvosisTitle', parent=heading_style,
        fontSize=19, leading=22, textColor=primary, alignment=TA_RIGHT,
        spaceBefore=0, spaceAfter=2,
    )
    convosis_label_style = ParagraphStyle(
        'PdfTemplateConvosisLabel', parent=small_style, fontSize=7.5,
        leading=10, textColor=secondary, spaceAfter=0,
    )
    convosis_value_style = ParagraphStyle(
        'PdfTemplateConvosisValue', parent=small_style, fontSize=7.5,
        leading=10, textColor=body_color, spaceAfter=0,
    )
    right_style = ParagraphStyle('PdfTemplateRight', parent=body_style, alignment=TA_RIGHT)
    bold_style = ParagraphStyle(
        'PdfTemplateBold', parent=body_style, fontName=bold_font,
    )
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
        'tracking': [],
        'annexure': [],
    }
    story = []

    def paragraph(value, style=body_style):
        return Paragraph(_plain(value) or '&nbsp;', style)

    def section_heading(text):
        return Paragraph(_plain(_label(language, text)), heading_style)

    def format_date(value):
        return value.strftime('%d/%m/%Y') if hasattr(value, 'strftime') else str(value or '')

    def convosis_metadata():
        party = getattr(doc, 'customer', None) or getattr(doc, 'vendor', None)
        branch = (
            getattr(doc, 'branch', '')
            or getattr(getattr(doc, 'business_location', None), 'name', '')
            or getattr(doc, 'location', '')
        )
        reference = (
            getattr(doc, 'reference_number', '')
            or getattr(doc, 'vendor_ref', '')
            or getattr(doc, 'source_reference', '')
        )
        for relation_name in (
            'source_quote', 'source_sales_order', 'source_delivery_challan',
            'source_purchase_order', 'invoice',
        ):
            relation = getattr(doc, relation_name, None)
            if relation:
                reference = getattr(relation, 'number', '') or reference
                break
        customer_type = str(getattr(doc, 'customer_type', '') or '').strip()
        customer_type_label = {
            'b2b': 'B2B (Registered)',
            'business': 'B2B (Registered)',
            'registered': 'B2B (Registered)',
            'b2c': 'B2C (Unregistered)',
            'individual': 'B2C (Unregistered)',
        }.get(customer_type.lower(), customer_type)
        pricing = str(getattr(doc, 'tax_pricing_type', '') or '').strip().lower()
        pricing_label = {
            'tax_exclusive': 'Tax Exclusive',
            'tax_inclusive': 'Tax Inclusive',
        }.get(pricing, pricing.replace('_', ' ').title())
        terms = getattr(doc, 'terms', '') or getattr(organization, 'terms_default', '')
        rows = [
            ('Invoice #' if kind == 'invoices' else f'{label} #', number),
            (f'{label} Date', format_date(getattr(doc, 'date', '') or getattr(doc, 'start_date', ''))),
            ('Terms', terms),
            ('Due Date', format_date(getattr(doc, 'due_date', ''))),
            ('Place of Supply', getattr(doc, 'place_of_supply', '')),
            ('Branch / Location', branch),
            ('Order Number', getattr(doc, 'order_number', '')),
            ('Source / Ref', reference),
            ('Tax Pricing', pricing_label),
            ('Customer Type', customer_type_label),
        ]
        return [(key, value) for key, value in rows if value]

    convosis_header_rendered = False
    logo_reader = None
    logo_draw_width = 0
    logo_draw_height = 0
    if config['visibility']['company']:
        logo_data = (
            config['logo_data'] if config['logo_source'] == 'custom'
            else getattr(organization, 'logo_data', '') if config['logo_source'] == 'organization'
            else ''
        )
        logo = None
        if config['show_logo'] and logo_data.startswith('data:image/') and ',' in logo_data:
            try:
                mime_type = logo_data.split(';', 1)[0].lower()
                if mime_type not in ('data:image/png', 'data:image/jpeg', 'data:image/webp', 'data:image/gif'):
                    raise ValidationError('PDF logos must be PNG, JPEG, WebP, or GIF images.')
                encoded = logo_data.split(',', 1)[1]
                raw = base64.b64decode(encoded, validate=True)
                if len(raw) > 5 * 1024 * 1024:
                    raise ValidationError('Company logo is too large to include in a PDF.')
                from reportlab.lib.utils import ImageReader
                logo_reader = ImageReader(io.BytesIO(raw))
                image_width, image_height = logo_reader.getSize()
                max_width = config['logo_width_mm'] * mm
                max_height = config['logo_height_mm'] * mm
                scale = min(max_width / image_width, max_height / image_height)
                if config['logo_placement_mode'] == 'free':
                    if config['logo_maintain_aspect_ratio']:
                        logo_draw_width = image_width * scale
                        logo_draw_height = image_height * scale
                    else:
                        logo_draw_width = max_width
                        logo_draw_height = max_height
                else:
                    if not config['logo_maintain_aspect_ratio']:
                        logo_draw_width = max_width
                        logo_draw_height = max_height
                    logo = Image(
                        io.BytesIO(raw),
                        width=logo_draw_width or image_width * scale,
                        height=logo_draw_height or image_height * scale,
                    )
            except (OSError, ValueError, binascii.Error, ZeroDivisionError):
                raise ValidationError('The configured company logo is not a valid image.')
        supplier_gstin = _pdf_supplier_gstin(doc, organization)
        if convosis_layout:
            company_identifier = getattr(organization, 'company_id', '') or getattr(organization, 'organization_id', '')
            company_details = [
                f'Company ID : {company_identifier}' if company_identifier else '',
                organization.address,
                ' '.join(filter(None, [organization.city, organization.state, organization.pincode])),
                organization.country,
                f'GSTIN {supplier_gstin}' if supplier_gstin else '',
                organization.phone,
                organization.email,
                organization.website,
            ]
        else:
            company_details = [
                organization.address, ' '.join(filter(None, [organization.city, organization.state, organization.pincode])),
                organization.country, supplier_gstin, organization.phone, organization.email, organization.website,
            ]
        company_lines = []
        if config['show_company_name']:
            company_lines.append(paragraph(organization.name or organization.display_name or 'ConvosisBooks', company_heading_style))
        if config['show_company_details']:
            company_lines.extend(paragraph(line, company_details_style) for line in company_details if line)
        if convosis_layout:
            time_value = getattr(doc, 'created_at', None)
            time_text = time_value.strftime('%d/%m/%y, %I:%M %p').lstrip('0') if time_value else ''
            series_text = getattr(doc, 'transaction_series', '') or ''
            logo_position = config['logo_position']
            logo_alignment = config['logo_alignment']
            if logo_position in ('right', 'top-right', 'header-right'):
                left_company = Table(
                    [[company_lines, logo or '']],
                    colWidths=[
                        document.width * 0.54 - (min(config['logo_width_mm'] + 3, document.width * 0.28) if logo else 0),
                        min(config['logo_width_mm'] + 3, document.width * 0.28) if logo else 0,
                    ],
                )
            elif logo_position in ('center', 'top-center', 'header-center') or logo_alignment == 'center':
                left_company = Table(
                    [['', logo or '', ''], ['', company_lines, '']],
                    colWidths=[
                        document.width * 0.12,
                        document.width * 0.30,
                        document.width * 0.12,
                    ],
                )
            else:
                left_company = Table(
                    [[logo or '', company_lines]],
                colWidths=[
                    min(config['logo_width_mm'] + 3, document.width * 0.28) if logo else 0,
                    document.width * 0.54 - (min(config['logo_width_mm'] + 3, document.width * 0.28) if logo else 0),
                ],
                )
            left_company.setStyle(TableStyle([
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('LEFTPADDING', (0, 0), (-1, -1), max(0, config['logo_offset_x_mm']) * mm),
                ('RIGHTPADDING', (0, 0), (-1, -1), max(0, -config['logo_offset_x_mm']) * mm),
                ('TOPPADDING', (0, 0), (-1, -1), max(0, config['logo_offset_y_mm']) * mm),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
            ]))
            detail_rows = [
                [paragraph(key, convosis_label_style), paragraph(value, convosis_value_style)]
                for key, value in convosis_metadata()
            ]
            detail_table = Table(
                detail_rows,
                colWidths=[document.width * 0.12, document.width * 0.34],
            )
            detail_table.setStyle(TableStyle([
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('LEFTPADDING', (0, 0), (-1, -1), 1),
                ('RIGHTPADDING', (0, 0), (-1, -1), 1),
                ('TOPPADDING', (0, 0), (-1, -1), 1),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 1),
            ]))
            right_document = [
                paragraph(document_title, convosis_title_style),
                detail_table,
            ]
            top_line = Table(
                [[paragraph(time_text, convosis_label_style), paragraph(series_text, convosis_label_style)]],
                colWidths=[document.width * 0.5, document.width * 0.5],
            )
            top_line.setStyle(TableStyle([
                ('ALIGN', (1, 0), (1, 0), 'RIGHT'),
                ('LINEBELOW', (0, 0), (-1, -1), 0.35, table_border_color),
                ('LEFTPADDING', (0, 0), (-1, -1), 0),
                ('RIGHTPADDING', (0, 0), (-1, -1), 0),
                ('TOPPADDING', (0, 0), (-1, -1), 1),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
            ]))
            header_cells = []
            if time_text or series_text:
                header_cells.append([top_line, ''])
            if config['visibility']['document']:
                header_cells.append([left_company, right_document])
            else:
                header_cells.append([left_company, ''])
            header_table = Table(
                header_cells,
                colWidths=[document.width * 0.54, document.width * 0.46],
            )
            header_table.setStyle(TableStyle([
                ('SPAN', (0, 0), (-1, 0)) if len(header_cells) > 1 else ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('LEFTPADDING', (0, 0), (-1, -1), 0),
                ('RIGHTPADDING', (0, 0), (-1, -1), 0),
                ('TOPPADDING', (0, 0), (-1, -1), 0),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 2),
            ]))
            sections['company'].extend([header_table, Spacer(1, section_spacing)])
            convosis_header_rendered = bool(config['visibility']['document'])
        else:
            logo_column = min(config['logo_width_mm'] + 7, document.width * 0.35) if logo else 0
            position = config['logo_position']
            alignment = config['logo_alignment']
            if position in ('right', 'top-right', 'header-right') or alignment == 'right':
                header_cells = [[company_lines, logo or '']]
                header_widths = [document.width - logo_column, logo_column]
            elif position in ('center', 'top-center', 'header-center') or alignment == 'center':
                header_cells = [['', logo or '', company_lines]]
                header_widths = [
                    document.width * 0.20,
                    logo_column,
                    document.width - document.width * 0.20 - logo_column,
                ]
            else:
                header_cells = [[logo or '', company_lines]]
                header_widths = [logo_column, document.width - logo_column]
            header_table = Table(header_cells, colWidths=header_widths)
            header_table.setStyle(TableStyle([
                ('BACKGROUND', (0, 0), (-1, -1), header_background),
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('ALIGN', (0, 0), (-1, -1), config['header_alignment'].upper()),
                ('LEFTPADDING', (0, 0), (-1, -1), max(0, config['logo_offset_x_mm']) * mm),
                ('RIGHTPADDING', (0, 0), (-1, -1), 6),
                ('TOPPADDING', (0, 0), (-1, -1), max(0, config['logo_offset_y_mm']) * mm),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
            ]))
            sections['company'].append(header_table)

    if convosis_layout and config['visibility']['document'] and not config['visibility']['company']:
        detail_rows = [
            [paragraph(key, convosis_label_style), paragraph(value, convosis_value_style)]
            for key, value in convosis_metadata()
        ]
        detail_table = Table(
            detail_rows,
            colWidths=[document.width * 0.28, document.width * 0.72],
        )
        document_header = Table(
            [[paragraph(document_title, convosis_title_style)], [detail_table]],
            colWidths=[document.width],
        )
        document_header.setStyle(TableStyle([
            ('ALIGN', (0, 0), (-1, -1), 'RIGHT'),
            ('LEFTPADDING', (0, 0), (-1, -1), 0),
            ('RIGHTPADDING', (0, 0), (-1, -1), 0),
            ('TOPPADDING', (0, 0), (-1, -1), 0),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 2),
        ]))
        sections['document'].extend([document_header, Spacer(1, section_spacing)])

    if config['visibility']['document'] and not convosis_header_rendered and not convosis_layout:
        document_rows = [
            [paragraph(display_title.upper(), heading_style), paragraph(number, body_style)],
            [paragraph(_label(language, 'Date'), small_style), paragraph(getattr(doc, 'date', '') or getattr(doc, 'start_date', ''), body_style)],
        ]
        if kind == 'sales-orders' and getattr(doc, 'place_of_supply', ''):
            document_rows.append([
                paragraph(_label(language, 'Place of Supply'), small_style),
                paragraph(getattr(doc, 'place_of_supply', ''), body_style),
            ])
        for attr, row_label in (('due_date', 'Due Date'), ('order_number', 'Order Number'), ('status', 'Status')):
            value = getattr(doc, attr, '')
            if value:
                document_rows.append([paragraph(_label(language, row_label), small_style), paragraph(value, body_style)])
        if kind == 'payments-received':
            for attr, row_label in (('mode', 'Payment Mode'), ('reference', 'Reference #')):
                value = getattr(doc, attr, '')
                if value:
                    document_rows.append([paragraph(_label(language, row_label), small_style), paragraph(value, body_style)])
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
        billing_address = _format_pdf_address(
            getattr(doc, 'billing_address_data', {}) or {},
            getattr(party, 'billing_address', ''),
            config['address_format'],
        )
        shipping_address = _format_pdf_address(
            getattr(doc, 'shipping_address_data', {}) or {},
            getattr(party, 'shipping_address', ''),
            config['address_format'],
        )
        if convosis_layout:
            party_heading = 'BILL TO'
            party_lines = [
                paragraph(party_name, company_heading_style),
                paragraph(billing_address, convosis_value_style),
                paragraph(getattr(party, 'state', '') or getattr(doc, 'place_of_supply', ''), convosis_value_style),
            ]
            if kind == 'sales-orders' and getattr(party, 'gstin', ''):
                party_lines.append(paragraph(f'GSTIN: {party.gstin}', convosis_value_style))
            party_table = Table(
                [[paragraph(party_heading, convosis_label_style), party_lines]],
                colWidths=[document.width * 0.18, document.width * 0.82],
            )
            party_table.setStyle(TableStyle([
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('LINEBELOW', (0, 0), (-1, -1), 0.35, table_border_color),
                ('LEFTPADDING', (0, 0), (-1, -1), 0),
                ('RIGHTPADDING', (0, 0), (-1, -1), 4),
                ('TOPPADDING', (0, 0), (-1, -1), 4),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
            ]))
            sections['party'].extend([party_table, Spacer(1, section_spacing)])
        else:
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

    if config['visibility']['items'] and kind == 'payments-received':
        allocations = _payment_receipt_allocations(doc)
        allocation_rows = [[
            paragraph('Invoice Number', table_heading_style),
            paragraph('Invoice Date', table_heading_style),
            paragraph('Invoice Amount', table_heading_style),
            paragraph('Payment Received', table_heading_style),
        ]]
        for allocation in allocations:
            allocation_date = allocation.get('invoice_date')
            allocation_rows.append([
                paragraph(allocation.get('invoice_number') or '—'),
                paragraph(format_date(allocation_date) or '—', right_style),
                paragraph(_money(allocation.get('invoice_amount'), currency), right_style),
                paragraph(_money(allocation.get('payment_amount'), currency), right_style),
            ])
        if not allocations:
            allocation_rows.append([paragraph('No invoice allocations'), '', '', ''])
        item_table = Table(
            allocation_rows,
            colWidths=[
                document.width * 0.30, document.width * 0.20,
                document.width * 0.25, document.width * 0.25,
            ],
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
        sections['items'].extend([section_heading('Payment Allocation'), item_table, Spacer(1, section_spacing)])
    elif config['visibility']['items']:
        selected_columns = list(config['columns'])
        if kind == 'sales-orders' and 'tax' not in selected_columns:
            insert_at = selected_columns.index('rate') + 1 if 'rate' in selected_columns else len(selected_columns)
            selected_columns.insert(insert_at, 'tax')
        selected_widths = dict(config['column_widths'])
        if kind == 'sales-orders':
            selected_widths['tax'] = max(selected_widths['tax'], 15)
        column_width_total = sum(selected_widths[key] for key in selected_columns)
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
        section_rows = []
        for line in line_data:
            def line_value(key):
                if isinstance(line, dict):
                    return line.get(key, '')
                if key == 'unit':
                    return getattr(getattr(line, 'item', None), 'unit', '')
                return getattr(line, key, '')

            if line_value('row_type') == 'header':
                section_style = ParagraphStyle(
                    'PdfDocumentSectionHeading',
                    parent=body_style,
                    alignment=TA_LEFT,
                    fontName=bold_font,
                    textColor=table_header_text_color,
                )
                table_rows.append([
                    paragraph(line_value('description'), section_style),
                    *([''] * (len(selected_columns) - 1)),
                ])
                section_rows.append(len(table_rows) - 1)
                continue

            values = {
                'item_number': str(len(table_rows)),
                'description': line_value('description'),
                'hsn_sac': line_value('hsn_sac'),
                'quantity': line_value('quantity'),
                'unit': line_value('unit'),
                'rate': _money(line_value('rate'), currency),
                'discount': _money(line_value('discount_amount'), currency) if line_value('discount_amount') else f'{line_value("discount_percent") or 0}%',
                'tax': (
                    f'{_pdf_gst_rate(line_value("gst_rate"))}\n{_money(line_value("tax_amount"), currency)}'
                    if kind == 'sales-orders' else _money(line_value('tax_amount'), currency)
                ),
                'total': _money(line_value('line_total') or line_value('amount'), currency),
            }
            table_rows.append([paragraph(values[key], column_body_styles[key]) for key in selected_columns])
        if len(table_rows) == 1:
            table_rows.append([paragraph(_label(language, 'No line items'), column_body_styles[key]) for key in selected_columns])
        item_table = Table(
            table_rows,
            colWidths=[document.width * selected_widths[key] / column_width_total for key in selected_columns],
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
        for row_index in section_rows:
            item_table.setStyle(TableStyle([
                ('SPAN', (0, row_index), (-1, row_index)),
                ('BACKGROUND', (0, row_index), (-1, row_index), table_header_background),
                ('TEXTCOLOR', (0, row_index), (-1, row_index), table_header_text_color),
            ]))
        sections['items'].extend([section_heading('Items'), item_table, Spacer(1, section_spacing)])

    if config['visibility']['totals'] and kind == 'payments-received':
        summary = _payment_receipt_summary(doc, _payment_receipt_allocations(doc))
        total_rows = [
            [paragraph(_label(language, 'Amount Received')), paragraph(_money(summary['received'], currency), right_style)],
            [paragraph(_label(language, 'Amount used for Payments')), paragraph(_money(summary['applied'], currency), right_style)],
            [paragraph(_label(language, 'Amount Refunded')), paragraph(_money(summary['refunded'], currency), right_style)],
            [paragraph(_label(language, 'Amount in Excess')), paragraph(_money(summary['excess'], currency), right_style)],
            [paragraph(_label(language, 'Unused Amount')), paragraph(_money(summary['unused'], currency), right_style)],
        ]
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
        sections['totals'].extend([totals, Spacer(1, section_spacing)])
    elif config['visibility']['totals']:
        total_rows = []
        if kind == 'sales-orders':
            summary = _sales_order_pdf_totals(doc, line_data)
            summary_rows = [
                ('subtotal', 'Subtotal', summary['subtotal'], True),
                ('discount', 'Discount', -summary['discount'], True),
                ('taxable_amount', 'Taxable Amount', summary['taxable'], True),
                ('cgst', 'CGST', summary['cgst'], False),
                ('sgst', 'SGST / UTGST', summary['sgst'], False),
                ('igst', 'IGST', summary['igst'], False),
                ('total_gst', 'Total GST', summary['total_gst'], True),
                ('tcs_amount', 'TCS', summary['tcs_amount'], False),
                ('adjustment', 'Adjustment', summary['adjustment'], False),
                ('gross_total', 'Grand Total', summary['gross_total'], True),
                ('tds_amount', 'TDS Withheld', -summary['tds_amount'], False),
                ('net_settlement', 'Net Settlement', summary['net_settlement'], True),
            ]
            for key, default_label, value, show_zero in summary_rows:
                if config['totals_visibility'].get(key, True) and (show_zero or value != 0):
                    value_text = f'(-) {_money(abs(value), currency)}' if key == 'tds_amount' and value < 0 else _money(value, currency)
                    label_text = config['totals_labels'].get(key, _label(language, default_label))
                    total_rows.append([paragraph(label_text), paragraph(value_text, right_style)])
        else:
            generic_rows = (
                ('subtotal', 'Subtotal'), ('cgst', 'CGST'), ('sgst', 'SGST'),
                ('igst', 'IGST'), ('tds_amount', 'TDS'), ('adjustment', 'Adjustment'), ('total', 'Total'),
            )
            for attr, row_label in generic_rows:
                value = getattr(doc, attr, None)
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
        if kind in ('invoices', 'bills') and convosis_layout:
            paid_amount = getattr(doc, 'paid_amount', 0) or Decimal('0.00')
            total_rows.append([
                paragraph('Payment Made / Credits', convosis_label_style),
                paragraph(f'(-) {_money(paid_amount, currency)}', right_style),
            ])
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
        totals_section = [totals]
        if convosis_layout:
            amount = getattr(doc, 'total', getattr(doc, 'amount', 0))
            paid = getattr(doc, 'paid_amount', 0)
            if kind in ('invoices', 'bills'):
                paid = paid or Decimal('0.00')
            convosis_totals = Table([
                [
                    Table([
                        [paragraph('<b>TOTAL IN WORDS</b>', convosis_label_style)],
                        [paragraph(_amount_in_words(amount, currency), small_style)],
                        [paragraph('<b>Terms &amp; Conditions</b>', convosis_label_style)],
                        [paragraph(getattr(doc, 'terms', '') or getattr(organization, 'terms_default', '') or 'Due on Receipt', small_style)],
                    ], colWidths=[document.width * 0.50]),
                    totals,
                ],
            ], colWidths=[document.width * 0.55, document.width * 0.45])
            convosis_totals.setStyle(TableStyle([
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('LEFTPADDING', (0, 0), (-1, -1), 0),
                ('RIGHTPADDING', (0, 0), (-1, -1), 6),
                ('TOPPADDING', (0, 0), (-1, -1), 4),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
            ]))
            totals_section = [convosis_totals]
        sections['totals'].extend(totals_section + [Spacer(1, section_spacing)])

    custom_fields = getattr(doc, 'custom_fields_data', {}) or {}
    if config['visibility']['custom_fields'] and isinstance(custom_fields, dict) and custom_fields:
        rows = [[paragraph(str(key)), paragraph(str(value))] for key, value in custom_fields.items()]
        sections['custom_fields'].extend([section_heading('Custom Fields'), Table(rows, colWidths=[45 * mm, document.width - 45 * mm]), Spacer(1, 6)])

    if config['visibility']['payment'] and kind != 'sales-orders':
        organization_settings = getattr(organization, 'general_settings', {}) or {}
        bank_details = organization_settings.get('bank_details', '') if isinstance(organization_settings, dict) else ''
        if kind == 'payments-received':
            mode = doc.get_mode_display() if hasattr(doc, 'get_mode_display') else getattr(doc, 'mode', '')
            payment_rows = [
                ('Payment Date', format_date(getattr(doc, 'date', ''))),
                ('Payment Mode', mode),
                ('Reference #', getattr(doc, 'reference', '')),
                ('Bank Charges', _money(getattr(doc, 'bank_charges', 0), currency)),
                ('TDS Deducted', _money(getattr(doc, 'tds_amount', 0), currency)),
            ]
            payment_table = Table(
                [[paragraph(_label(language, key), small_style), paragraph(value, body_style)]
                 for key, value in payment_rows if value],
                colWidths=[35 * mm, document.width - 35 * mm],
            )
            payment_table.setStyle(TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), alternate_row_background),
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('BOX', (0, 0), (-1, -1), 0.35, table_border_color),
                ('INNERGRID', (0, 0), (-1, -1), 0.25, table_border_color),
                ('LEFTPADDING', (0, 0), (-1, -1), 6),
                ('RIGHTPADDING', (0, 0), (-1, -1), 6),
                ('TOPPADDING', (0, 0), (-1, -1), 5),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
            ]))
            sections['payment'].extend([section_heading('Payment Information'), payment_table, Spacer(1, 6)])
        elif bank_details:
            sections['payment'].extend([section_heading('Payment Information'), paragraph(bank_details), Spacer(1, 6)])

    if config['visibility']['custom_text'] and config['custom_text']:
        sections['custom_text'].extend([section_heading('Additional Information'), paragraph(config['custom_text']), Spacer(1, 6)])

    for key, attr, heading in (('notes', 'notes', 'Notes'), ('terms', 'terms', 'Terms & Conditions')):
        value = getattr(doc, attr, '')
        if kind == 'payments-received' and attr == 'notes' and getattr(doc, 'payment_type', '') == 'customer_advance':
            value = getattr(doc, 'description_of_supply', '') or value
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
        signature_title = getattr(doc, 'signature_title', '') or organization.signature_title or 'AUTHORIZED SIGNATURE'
        if convosis_layout:
            signed_at = getattr(doc, 'signed_at', None)
            signature_lines = []
            if signature:
                pass
            if getattr(doc, 'signed_by', ''):
                signature_lines.append(paragraph(getattr(doc, 'signed_by', ''), convosis_value_style))
            if signed_at:
                signature_lines.append(paragraph(f'Digitally signed on {signed_at.strftime("%d/%m/%Y %H:%M")}' if hasattr(signed_at, 'strftime') else f'Digitally signed on {signed_at}', convosis_label_style))
            signature_table = Table([
                [signature_lines or paragraph('', convosis_value_style)],
                [paragraph(signature_title, convosis_label_style)],
                [paragraph(getattr(doc, 'signed_by', '') or organization.name or '', convosis_value_style)],
            ], colWidths=[document.width * 0.38], hAlign='RIGHT')
            signature_table.setStyle(TableStyle([
                ('ALIGN', (0, 0), (-1, -1), 'RIGHT'),
                ('LINEABOVE', (0, 0), (-1, 0), 0.5, primary),
                ('LEFTPADDING', (0, 0), (-1, -1), 0),
                ('RIGHTPADDING', (0, 0), (-1, -1), 0),
                ('TOPPADDING', (0, 0), (-1, -1), 4),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 2),
            ]))
            sections['signature'].extend([signature_table, Spacer(1, section_spacing)])
        else:
            sections['signature'].extend([
                section_heading(signature_title),
                paragraph(getattr(doc, 'signed_by', '') or ''),
            ])

    for section in config['section_order']:
        if config['visibility'].get(section, True):
            story.extend(sections.get(section, []))

    if config['payment_stub_enabled'] and kind in ('invoices', 'bills'):
        if config['payment_stub_position'] == 'separate_page':
            story.append(PageBreak())
        amount_due = getattr(doc, 'balance_due', None)
        if amount_due is None:
            amount_due = getattr(doc, 'total', 0)
        party = getattr(doc, 'customer', None) or getattr(doc, 'vendor', None)
        party_name = getattr(party, 'name', '') if party else ''
        stub_rows = [
            [paragraph('Document', small_style), paragraph(label, body_style)],
            [paragraph('Number', small_style), paragraph(number, body_style)],
            [paragraph('Customer / Vendor', small_style), paragraph(party_name, body_style)],
            [paragraph('Due Date', small_style), paragraph(format_date(getattr(doc, 'due_date', '')), body_style)],
            [paragraph('Amount Due', small_style), paragraph(_money(amount_due, currency), body_style)],
        ]
        stub_table = Table(stub_rows, colWidths=[40 * mm, document.width - 40 * mm])
        stub_table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (0, -1), colors.HexColor(config['alternate_row_background'])),
            ('BOX', (0, 0), (-1, -1), 0.6, table_border_color),
            ('INNERGRID', (0, 0), (-1, -1), 0.35, table_border_color),
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('LEFTPADDING', (0, 0), (-1, -1), 7),
            ('RIGHTPADDING', (0, 0), (-1, -1), 7),
            ('TOPPADDING', (0, 0), (-1, -1), 6),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
        ]))
        story.extend([
            section_heading(config['payment_stub_title']),
            stub_table,
            Spacer(1, section_spacing),
            paragraph(config['payment_stub_note'], small_style),
        ])

    if kind == 'invoices' and config['advanced_tracking_enabled']:
        tracked_lines = []
        for line in line_data:
            details = (
                line.get('tracking_details', {}) if isinstance(line, dict)
                else getattr(line, 'tracking_details', {})
            ) or {}
            if isinstance(details, dict) and (
                details.get('batches') or details.get('serial_numbers')
            ):
                tracked_lines.append((line, details))

        tracking_content = []
        batch_fields = [
            (key, field['label'])
            for key, field in config['batch_fields'].items()
            if field['visible']
        ]
        if config['batch_details_enabled'] and batch_fields:
            for line, details in tracked_lines:
                batches = details.get('batches') or []
                if not batches:
                    continue
                description = (
                    line.get('description', '') if isinstance(line, dict)
                    else getattr(line, 'description', '')
                )
                tracking_content.append(paragraph(description, bold_style))
                rows = [[paragraph(label, table_heading_style) for _key, label in batch_fields]]
                for batch in batches:
                    rows.append([
                        paragraph(
                            format_date(batch.get(key)) if key in (
                                'manufactured_date', 'expiry_date',
                            ) else batch.get(key, ''),
                            right_style if key == 'quantity' else body_style,
                        )
                        for key, _label in batch_fields
                    ])
                table = Table(
                    rows,
                    colWidths=[document.width / len(batch_fields)] * len(batch_fields),
                    repeatRows=1,
                    hAlign='LEFT',
                )
                table.setStyle(TableStyle([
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
                tracking_content.extend([table, Spacer(1, section_spacing)])

        if config['serial_details_enabled']:
            for line, details in tracked_lines:
                serial_numbers = details.get('serial_numbers') or []
                if not serial_numbers:
                    continue
                serial_view = config['serial_view']
                description = (
                    line.get('description', '') if isinstance(line, dict)
                    else getattr(line, 'description', '')
                )
                tracking_content.append(paragraph(description, bold_style))
                if serial_view == 'auto':
                    serial_view = 'grid' if len(serial_numbers) > 1 else 'table'
                if serial_view == 'table':
                    rows = [[paragraph(config['serial_label'], table_heading_style)]]
                    rows.extend([paragraph(serial, body_style)] for serial in serial_numbers)
                    serial_table = Table(
                        rows, colWidths=[document.width], repeatRows=1, hAlign='LEFT',
                    )
                else:
                    column_count = min(4, len(serial_numbers))
                    serial_rows = [
                        [paragraph(serial, body_style) for serial in serial_numbers[index:index + column_count]]
                        for index in range(0, len(serial_numbers), column_count)
                    ]
                    serial_table = Table(
                        serial_rows,
                        colWidths=[document.width / column_count] * column_count,
                        hAlign='LEFT',
                    )
                serial_table.setStyle(TableStyle([
                    ('BACKGROUND', (0, 0), (-1, 0), table_header_background) if serial_view == 'table'
                    else ('BACKGROUND', (0, 0), (-1, -1), colors.white),
                    ('TEXTCOLOR', (0, 0), (-1, 0), table_header_text_color) if serial_view == 'table'
                    else ('TEXTCOLOR', (0, 0), (-1, -1), body_color),
                    ('GRID', (0, 0), (-1, -1), 0.35, table_border_color),
                    ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                    ('LEFTPADDING', (0, 0), (-1, -1), config['table_padding']),
                    ('RIGHTPADDING', (0, 0), (-1, -1), config['table_padding']),
                    ('TOPPADDING', (0, 0), (-1, -1), config['table_padding']),
                    ('BOTTOMPADDING', (0, 0), (-1, -1), config['table_padding']),
                ]))
                tracking_content.extend([serial_table, Spacer(1, section_spacing)])
        if tracking_content and config['visibility'].get('tracking', True):
            story.extend([
                PageBreak(),
                section_heading(config['tracking_label']),
                *tracking_content,
            ])

    if (
        config['annexure_enabled']
        and config['visibility'].get('annexure', True)
        and config['annexure_content']
    ):
        annexure_text = _annexure_text(doc, kind, organization, config)
        annexure_paragraphs = [
            paragraph(line) for line in annexure_text.splitlines()
        ]
        story.extend([
            PageBreak(),
            section_heading('Annexure'),
            *annexure_paragraphs,
            Spacer(1, section_spacing),
        ])

    footer_text = (
        config['footer_text']
        .replace('{website}', organization.website or '')
        .replace('{organization}', organization.name or organization.display_name or '')
        .replace('{document}', label)
        .replace('{number}', str(number))
    )
    header_text = (
        config['header_text']
        .replace('{website}', organization.website or '')
        .replace('{organization}', organization.name or organization.display_name or '')
        .replace('{document}', label)
        .replace('{number}', str(number))
    )

    def draw_footer(canvas, _doc):
        canvas.saveState()
        canvas.setFillColor(page_background)
        canvas.rect(0, 0, page_size[0], page_size[1], stroke=0, fill=1)
        _draw_background_image(
            canvas, background_image, config['page_background_image_mode'],
            page_size[0], page_size[1],
        )
        if convosis_layout and config['watermark_text']:
            canvas.saveState()
            canvas.setFillColor(colors.Color(0.55, 0.65, 0.78, alpha=0.12))
            canvas.setFont(bold_font, 44)
            canvas.translate(page_size[0] * 0.50, page_size[1] * 0.52)
            canvas.rotate(38)
            canvas.drawCentredString(0, 0, str(config['watermark_text']).upper())
            canvas.restoreState()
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
        canvas.setFont(
            bold_font if config['header_bold'] else regular_font,
            config['header_font_size'],
        )
        page_number = canvas.getPageNumber()
        show_header = (
            config['header_page_mode'] == 'all'
            or (config['header_page_mode'] == 'first' and page_number == 1)
            or (config['header_page_mode'] == 'except_first' and page_number > 1)
        )
        if header_text and show_header:
            x = {
                'left': _doc.leftMargin,
                'center': page_size[0] / 2,
                'right': page_size[0] - _doc.rightMargin,
            }[config['header_alignment']]
            draw = {
                'left': canvas.drawString,
                'center': canvas.drawCentredString,
                'right': canvas.drawRightString,
            }[config['header_alignment']]
            draw(x, page_size[1] - 8 * mm, header_text[:240], shaping=script_shaping)
        canvas.setFont(regular_font, config['footer_font_size'])
        if footer_text:
            x = {
                'left': _doc.leftMargin,
                'center': page_size[0] / 2,
                'right': page_size[0] - _doc.rightMargin,
            }[config['footer_alignment']]
            draw = {
                'left': canvas.drawString,
                'center': canvas.drawCentredString,
                'right': canvas.drawRightString,
            }[config['footer_alignment']]
            draw(x, 8 * mm, _label(language, footer_text)[:120], shaping=script_shaping)
        canvas.restoreState()

    def draw_total_page_number(canvas, page_number, total_pages):
        if not config['footer_page_number']:
            return
        canvas.saveState()
        canvas.setFillColor(
            header_text_color if config['footer_style'] == 'band'
            else colors.HexColor('#64748b')
        )
        canvas.setFont(regular_font, config['footer_font_size'])
        canvas.drawRightString(
            page_size[0] - document.rightMargin,
            4 * mm,
            _label(language, _page_number_text(
                config, page_number, total_pages, label, number,
            )),
            shaping=script_shaping,
        )
        canvas.restoreState()

    if config['logo_placement_mode'] == 'free' and logo_reader:
        def draw_free_logo():
            canvas = document.canv
            canvas.saveState()
            canvas.drawImage(
                logo_reader,
                config['logo_x_mm'] * mm,
                page_size[1] - (config['logo_y_mm'] * mm) - logo_draw_height,
                width=logo_draw_width,
                height=logo_draw_height,
                preserveAspectRatio=False,
                mask='auto',
            )
            canvas.restoreState()

        document.afterPage = draw_free_logo

    document.build(
        story,
        onFirstPage=draw_footer,
        onLaterPages=draw_footer,
        canvasmaker=canvas_factory,
    )
    rendered_pdf = output.getvalue()
    return _append_uploaded_annexure_pdf(rendered_pdf, config)


def _annexure_text(doc, kind, organization, configuration):
    party = getattr(doc, 'customer', None) or getattr(doc, 'vendor', None)
    values = {
        '{organization}': organization.name or organization.display_name or '',
        '{website}': organization.website or '',
        '{document}': MODULE_LABELS.get(kind, kind.replace('-', ' ').title()),
        '{number}': str(getattr(doc, 'number', '') or ''),
        '{date}': (
            doc.date.strftime('%d/%m/%Y') if hasattr(getattr(doc, 'date', None), 'strftime')
            else str(getattr(doc, 'date', '') or '')
        ),
        '{due_date}': (
            doc.due_date.strftime('%d/%m/%Y') if hasattr(getattr(doc, 'due_date', None), 'strftime')
            else str(getattr(doc, 'due_date', '') or '')
        ),
        '{customer}': getattr(party, 'name', '') if party else '',
        '{customer_name}': getattr(party, 'name', '') if party else '',
        '{email}': getattr(party, 'email', '') if party else '',
        '{phone}': getattr(party, 'phone', '') if party else '',
    }
    text = configuration['annexure_content']
    for placeholder, replacement in values.items():
        text = text.replace(placeholder, replacement)
    return text


def _append_canvas_appendices(rendered_pdf, doc, kind, organization, config):
    from reportlab.lib import colors
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    line_relation = getattr(doc, 'lines', None)
    lines = list(line_relation.all()) if line_relation is not None and hasattr(line_relation, 'all') else []
    tracked_lines = []
    if (
        kind == 'invoices'
        and config['advanced_tracking_enabled']
        and config['visibility'].get('tracking', True)
    ):
        for line in lines:
            details = getattr(line, 'tracking_details', {}) or {}
            if isinstance(details, dict) and (
                (config['batch_details_enabled'] and details.get('batches'))
                or (config['serial_details_enabled'] and details.get('serial_numbers'))
            ):
                tracked_lines.append((line, details))

    annexure_content = (
        _annexure_text(doc, kind, organization, config)
        if (
            config['annexure_enabled']
            and config['visibility'].get('annexure', True)
        )
        else ''
    )
    if not tracked_lines and not annexure_content:
        return rendered_pdf

    base_reader = PdfReader(io.BytesIO(rendered_pdf))
    first_page = base_reader.pages[0]
    page_size = (
        float(first_page.mediabox.width),
        float(first_page.mediabox.height),
    )
    page_width, page_height = page_size
    margins = config['margins']
    output = io.BytesIO()
    appendix_doc = SimpleDocTemplate(
        output,
        pagesize=page_size,
        leftMargin=margins['left'] * mm,
        rightMargin=margins['right'] * mm,
        topMargin=margins['top'] * mm,
        bottomMargin=margins['bottom'] * mm,
    )
    heading_style = ParagraphStyle(
        'PdfCanvasAppendixHeading',
        fontName='Helvetica-Bold',
        fontSize=config['heading_size'],
        leading=config['heading_size'] + 3,
        textColor=colors.HexColor(config['heading_color']),
        spaceAfter=8,
    )
    body_style = ParagraphStyle(
        'PdfCanvasAppendixBody',
        fontName='Helvetica',
        fontSize=config['font_size'],
        leading=config['font_size'] + 3,
        textColor=colors.HexColor(config['body_color']),
    )
    table_header_style = ParagraphStyle(
        'PdfCanvasAppendixTableHeader',
        parent=body_style,
        fontName='Helvetica-Bold',
        textColor=colors.HexColor(config['table_header_text_color']),
    )

    def paragraph(value, style=body_style):
        return Paragraph(_plain(value) or '&nbsp;', style)

    def appendix_table(rows, repeat_rows=0, header=True):
        table = Table(rows, repeatRows=repeat_rows, hAlign='LEFT')
        style = [
            ('GRID', (0, 0), (-1, -1), 0.35, colors.HexColor(config['table_border_color'])),
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('LEFTPADDING', (0, 0), (-1, -1), config['table_padding']),
            ('RIGHTPADDING', (0, 0), (-1, -1), config['table_padding']),
            ('TOPPADDING', (0, 0), (-1, -1), config['table_padding']),
            ('BOTTOMPADDING', (0, 0), (-1, -1), config['table_padding']),
        ]
        if header:
            style.extend([
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor(config['table_header_background'])),
                ('TEXTCOLOR', (0, 0), (-1, 0), colors.HexColor(config['table_header_text_color'])),
                ('ROWBACKGROUNDS', (0, 1), (-1, -1), [
                    colors.white, colors.HexColor(config['alternate_row_background']),
                ]),
            ])
        else:
            style.extend([
                ('TEXTCOLOR', (0, 0), (-1, -1), colors.HexColor(config['body_color'])),
                ('ROWBACKGROUNDS', (0, 0), (-1, -1), [
                    colors.white, colors.HexColor(config['alternate_row_background']),
                ]),
            ])
        table.setStyle(TableStyle(style))
        return table

    story = []
    if tracked_lines:
        story.append(paragraph(config['tracking_label'], heading_style))
        batch_fields = [
            (key, field['label'])
            for key, field in config['batch_fields'].items()
            if field['visible']
        ]
        if config['batch_details_enabled'] and batch_fields:
            for line, details in tracked_lines:
                batches = details.get('batches') or []
                if not batches:
                    continue
                story.append(paragraph(getattr(line, 'description', ''), heading_style))
                rows = [[paragraph(label, table_header_style) for _key, label in batch_fields]]
                rows.extend([
                    [paragraph(batch.get(key, '')) for key, _label in batch_fields]
                    for batch in batches
                ])
                story.extend([
                    appendix_table(rows, repeat_rows=1),
                    Spacer(1, config['section_spacing_mm'] * mm),
                ])
        if config['serial_details_enabled']:
            for line, details in tracked_lines:
                serial_numbers = details.get('serial_numbers') or []
                if not serial_numbers:
                    continue
                story.append(paragraph(getattr(line, 'description', ''), heading_style))
                serial_view = config['serial_view']
                if serial_view == 'auto':
                    serial_view = 'grid' if len(serial_numbers) > 1 else 'table'
                if serial_view == 'table':
                    rows = [[paragraph(config['serial_label'], table_header_style)]]
                    rows.extend([[paragraph(serial)] for serial in serial_numbers])
                else:
                    columns = min(4, len(serial_numbers))
                    rows = [
                        [paragraph(serial) for serial in serial_numbers[index:index + columns]]
                        for index in range(0, len(serial_numbers), columns)
                    ]
                story.extend([
                    appendix_table(
                        rows,
                        repeat_rows=1 if serial_view == 'table' else 0,
                        header=serial_view == 'table',
                    ),
                    Spacer(1, config['section_spacing_mm'] * mm),
                ])

    if annexure_content:
        if story:
            story.append(PageBreak())
        story.append(paragraph('Annexure', heading_style))
        story.extend(paragraph(line) for line in annexure_content.splitlines())

    def draw_appendix_page(canvas, _doc):
        canvas.saveState()
        canvas.setFillColor(colors.HexColor(config['page_background']))
        canvas.rect(0, 0, page_width, page_height, stroke=0, fill=1)
        if config['page_border_enabled']:
            canvas.setStrokeColor(colors.HexColor(config['page_border_color']))
            canvas.rect(
                config['margins']['left'] * mm,
                config['margins']['bottom'] * mm,
                page_width - (config['margins']['left'] + config['margins']['right']) * mm,
                page_height - (config['margins']['top'] + config['margins']['bottom']) * mm,
                stroke=1, fill=0,
            )
        canvas.restoreState()

    appendix_doc.build(story, onFirstPage=draw_appendix_page, onLaterPages=draw_appendix_page)
    writer = PdfWriter()
    for page in base_reader.pages:
        writer.add_page(page)
    for page in PdfReader(io.BytesIO(output.getvalue())).pages:
        writer.add_page(page)
    merged_pdf = io.BytesIO()
    writer.write(merged_pdf)
    return merged_pdf.getvalue()


def _append_uploaded_annexure_pdf(rendered_pdf, config):
    if not (
        config['annexure_enabled']
        and config['visibility'].get('annexure', True)
        and config['annexure_pdf_data']
    ):
        return rendered_pdf
    annexure_bytes = base64.b64decode(
        config['annexure_pdf_data'].split(',', 1)[1], validate=True,
    )
    writer = PdfWriter()
    for page in PdfReader(io.BytesIO(rendered_pdf)).pages:
        writer.add_page(page)
    for page in PdfReader(io.BytesIO(annexure_bytes)).pages:
        writer.add_page(page)
    merged_pdf = io.BytesIO()
    writer.write(merged_pdf)
    return merged_pdf.getvalue()


def render_customer_statement_pdf(statement, organization, template):
    customer_data = statement.get('customer') or {}
    customer = SimpleNamespace(
        name=customer_data.get('name', ''),
        email=customer_data.get('email', ''),
        phone=customer_data.get('phone', ''),
        gstin=customer_data.get('gstin', ''),
        billing_address=customer_data.get('billing_address', ''),
        shipping_address=customer_data.get('shipping_address', ''),
    )
    lines_data = []
    for row in statement.get('results', []):
        description = ' · '.join(
            str(row[key]) for key in ('date', 'type', 'number', 'reference')
            if row.get(key)
        )
        lines_data.append({
            'description': description,
            'rate': row.get('debit', 0),
            'tax_amount': row.get('credit', 0),
            'line_total': row.get('balance', 0),
        })

    start = statement.get('start', '')
    end = statement.get('end', '')
    configuration = validate_configuration(template.configuration or {})
    configuration['columns'] = ['description', 'rate', 'tax', 'total']
    configuration['column_widths'].update({
        'description': 55,
        'rate': 15,
        'tax': 15,
        'total': 15,
    })
    configuration['column_labels'].update({
        'description': 'Date / Type / Number / Reference',
        'rate': 'Debit',
        'tax': 'Credit',
        'total': 'Balance',
    })
    configuration['totals_labels'].update({
        'subtotal': 'Opening balance',
        'total': 'Closing balance',
    })

    document = SimpleNamespace(
        pk=customer_data.get('id') or 0,
        number=f'{start} to {end}',
        date=end,
        customer=customer,
        customer_id=customer_data.get('id') or 0,
        vendor=None,
        vendor_id=None,
        lines_data=lines_data,
        subtotal=statement.get('opening_balance', 0),
        total=statement.get('closing_balance', 0),
        notes='',
        terms='',
        custom_fields_data={
            'Statement period': f'{start} to {end}',
            'Outstanding invoices': statement.get('outstanding_total', 0),
        },
        billing_address_data={},
        shipping_address_data={},
        signature_data='',
        signature_title='Authorized Signature',
        signed_by='',
    )
    return render_document_pdf(
        document,
        'customer-statements',
        organization,
        SimpleNamespace(configuration=configuration),
    )
