from decimal import Decimal
import re
import uuid

from django.conf import settings
from django.db import models, transaction
from django.db.models import ProtectedError, Q
from django.utils import timezone
from .gstin import validate_gstin_checksum
from .validators import validate_hsn_sac

MONEY = {'max_digits': 14, 'decimal_places': 2}
QTY = {'max_digits': 14, 'decimal_places': 3}

def gstin_check_digit_is_valid(value):
    return validate_gstin_checksum(value)

class Organization(models.Model):
    """Company profile (multi-tenant)."""
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    organization_id = models.CharField(max_length=30, unique=True, null=True, blank=True, db_index=True, help_text='Permanent unique Organization ID (e.g. 118995452401000001)')
    code = models.CharField(max_length=20, blank=True, default='', help_text='Organization short code for document numbering (e.g. ABC)')
    name = models.CharField(max_length=200, blank=True, default='')
    display_name = models.CharField(max_length=200, blank=True, default='')
    org_type = models.CharField(max_length=10, choices=[('MAIN', 'Main Organization'), ('SUB', 'Sub-Organization')], default='MAIN')
    parent = models.ForeignKey('self', null=True, blank=True, on_delete=models.CASCADE, related_name='sub_organizations')
    status = models.CharField(max_length=20, choices=[('active', 'Active'), ('inactive', 'Inactive')], default='active')
    company_id = models.CharField(max_length=100, blank=True, default='', help_text='CIN / Registration number')
    gstin = models.CharField(max_length=15, blank=True, default='')
    state = models.CharField(max_length=60, default='Kerala', help_text='Home state; drives CGST/SGST vs IGST.')
    address = models.TextField(blank=True, default='')
    city = models.CharField(max_length=100, blank=True, default='')
    pincode = models.CharField(max_length=20, blank=True, default='')
    country = models.CharField(max_length=100, blank=True, default='')
    phone = models.CharField(max_length=50, blank=True, default='')
    email = models.EmailField(blank=True, default='')
    website = models.CharField(max_length=200, blank=True, default='')
    legal_name = models.CharField(max_length=200, blank=True, default='')
    business_type = models.CharField(max_length=100, blank=True, default='')
    pan = models.CharField(max_length=20, blank=True, default='')
    allow_negative_stock = models.BooleanField(default=False, help_text='Allow negative inventory on posting')
    financial_year = models.CharField(max_length=50, blank=True, default='Apr - Mar')
    base_currency = models.CharField(max_length=10, blank=True, default='INR')
    time_zone = models.CharField(max_length=80, blank=True, default='(GMT+5:30) India Standard Time (Asia/Kolkata)')
    date_format = models.CharField(max_length=30, blank=True, default='dd/MM/yyyy')
    logo_data = models.TextField(blank=True, default='')
    favicon_data = models.TextField(blank=True, default='')
    primary_color = models.CharField(max_length=30, blank=True, default='#1877f2')
    secondary_color = models.CharField(max_length=30, blank=True, default='#0ea5e9')
    app_name = models.CharField(max_length=100, blank=True, default='ConvosisBooks')
    login_branding = models.TextField(blank=True, default='')
    ai_settings = models.JSONField(default=dict, blank=True)
    general_settings = models.JSONField(default=dict, blank=True)
    portal_settings = models.JSONField(default=dict, blank=True)
    reminder_settings = models.JSONField(default=dict, blank=True)
    email_settings = models.JSONField(default=dict, blank=True)
    sms_settings = models.JSONField(default=dict, blank=True)
    pdf_templates = models.JSONField(default=dict, blank=True)
    number_series = models.JSONField(default=dict, blank=True)
    digital_signature = models.JSONField(default=dict, blank=True)
    tax_settings = models.JSONField(default=dict, blank=True)
    direct_tax_settings = models.JSONField(default=dict, blank=True)
    template_theme = models.CharField(max_length=50, blank=True, default='convosis')
    template_color = models.CharField(max_length=30, blank=True, default='#1877f2')
    signature_title = models.CharField(max_length=100, blank=True, default='Authorized Signature')
    signature_data = models.TextField(blank=True, default='')
    notes_default = models.TextField(blank=True, default='Thanks for your business.')
    terms_default = models.TextField(blank=True, default='Due on Receipt')
    opening_cash = models.DecimalField(default=Decimal('0.00'), **MONEY)
    quote_prefix = models.CharField(max_length=20, blank=True, default='QT')
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='owned_organizations')
    created_at = models.DateTimeField(auto_now_add=True, null=True, blank=True)
    is_active = models.BooleanField(default=True)

    def save(self, *args, **kwargs):
        if not self.organization_id:
            self.organization_id = generate_unique_organization_id()
        super().save(*args, **kwargs)

    def get_code(self):
        if self.code and self.code.strip():
            return re.sub(r'[^A-Za-z0-9]', '', self.code.strip()).upper()
        if self.pk == 1:
            return 'ABC'
        words = re.findall(r'[A-Za-z0-9]+', self.name or '')
        if len(words) >= 2:
            c = ''.join(w[0] for w in words[:4]).upper()
        elif words:
            c = words[0][:4].upper()
        else:
            c = f'ORG{self.pk}'
        return c or 'ABC'

    @classmethod
    def get(cls, user=None):
        if user and getattr(user, 'is_authenticated', False):
            profile = getattr(user, 'profile', None)
            if profile and profile.organization:
                return profile.organization
            if getattr(user, 'is_superuser', False):
                return cls.objects.first()
            return None
        return cls.objects.first()

    def __str__(self):
        return self.name

class Sequence(models.Model):
    key = models.CharField(max_length=100, primary_key=True)
    value = models.PositiveIntegerField(default=0)

ORG_ID_PREFIX = '118995452401'
USER_ID_PREFIX = '148995452501'

def generate_unique_organization_id():
    """Generates an atomic, collision-free permanent Organization ID (e.g. 118995452401000001)."""
    from django.db import transaction
    with transaction.atomic():
        seq, _ = Sequence.objects.select_for_update().get_or_create(key='organization_id')
        if seq.value == 0:
            existing = Organization.objects.filter(organization_id__startswith=ORG_ID_PREFIX).values_list('organization_id', flat=True)
            max_num = 0
            for oid in existing:
                try:
                    num_part = int(str(oid)[len(ORG_ID_PREFIX):])
                    if num_part > max_num:
                        max_num = num_part
                except Exception:
                    pass
            old_existing = Organization.objects.filter(organization_id__startswith='ORG-').values_list('organization_id', flat=True)
            for oid in old_existing:
                try:
                    num_part = int(str(oid).replace('ORG-', ''))
                    if num_part > max_num:
                        max_num = num_part
                except Exception:
                    pass
            max_pk = Organization.objects.filter(id__lt=100000000000).aggregate(models.Max('id'))['id__max'] or 0
            seq.value = max(max_num, max_pk)
        seq.value += 1
        seq.save(update_fields=['value'])
        candidate = f"{ORG_ID_PREFIX}{seq.value:06d}"
        while Organization.objects.filter(organization_id=candidate).exists():
            seq.value += 1
            seq.save(update_fields=['value'])
            candidate = f"{ORG_ID_PREFIX}{seq.value:06d}"
        return candidate

def generate_unique_user_id():
    """Generates an atomic, collision-free permanent User ID (e.g. 148995452501000001)."""
    from django.db import transaction
    from django.contrib.auth import get_user_model
    with transaction.atomic():
        seq, _ = Sequence.objects.select_for_update().get_or_create(key='user_id_code')
        if seq.value == 0:
            existing = UserProfile.objects.filter(user_id_code__startswith=USER_ID_PREFIX).values_list('user_id_code', flat=True)
            max_num = 0
            for uid in existing:
                try:
                    num_part = int(str(uid)[len(USER_ID_PREFIX):])
                    if num_part > max_num:
                        max_num = num_part
                except Exception:
                    pass
            old_existing = UserProfile.objects.filter(user_id_code__startswith='USR-').values_list('user_id_code', flat=True)
            for uid in old_existing:
                try:
                    num_part = int(str(uid).replace('USR-', ''))
                    if num_part > max_num:
                        max_num = num_part
                except Exception:
                    pass
            User = get_user_model()
            max_user_pk = User.objects.filter(id__lt=100000000000).aggregate(models.Max('id'))['id__max'] or 0
            max_prof_pk = UserProfile.objects.aggregate(models.Max('id'))['id__max'] or 0
            seq.value = max(max_num, max_user_pk, max_prof_pk)
        seq.value += 1
        seq.save(update_fields=['value'])
        candidate = f"{USER_ID_PREFIX}{seq.value:06d}"
        while UserProfile.objects.filter(user_id_code=candidate).exists():
            seq.value += 1
            seq.save(update_fields=['value'])
            candidate = f"{USER_ID_PREFIX}{seq.value:06d}"
        return candidate

class Party(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='%(class)ss')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    code = models.CharField(max_length=60, blank=True, default='', db_index=True)
    name = models.CharField(max_length=200)
    company = models.CharField(max_length=200, blank=True)
    contact_person = models.CharField(max_length=120, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=30, blank=True)
    mobile = models.CharField(max_length=30, blank=True)
    billing_address = models.TextField(blank=True)
    billing_attention = models.CharField(max_length=150, blank=True)
    billing_city = models.CharField(max_length=100, blank=True)
    billing_pincode = models.CharField(max_length=20, blank=True)
    billing_country = models.CharField(max_length=100, default='India', blank=True)
    billing_phone = models.CharField(max_length=30, blank=True)
    state = models.CharField(max_length=60, blank=True)
    gstin = models.CharField(max_length=15, blank=True)
    pan = models.CharField(max_length=10, blank=True)
    gst_treatment = models.CharField(max_length=40, default='business_regular', blank=True)
    tax_preference = models.CharField(max_length=30, default='taxable', blank=True)
    exemption_reason = models.CharField(max_length=200, blank=True)
    currency = models.CharField(max_length=10, default='INR', blank=True)
    opening_balance = models.DecimalField(default=Decimal('0.00'), **MONEY)
    opening_balance_type = models.CharField(max_length=10, default='debit', choices=[('debit', 'Debit'), ('credit', 'Credit')])
    payment_terms = models.PositiveSmallIntegerField(default=30, help_text='Days')
    payment_terms_label = models.CharField(max_length=50, default='Net 30', blank=True)
    contact_persons_data = models.JSONField(default=list, blank=True)
    custom_fields_data = models.JSONField(default=dict, blank=True)
    reporting_tags = models.CharField(max_length=255, blank=True)
    remarks = models.TextField(blank=True)
    documents_data = models.JSONField(default=list, blank=True)
    notes = models.TextField(blank=True)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def current_stock(self):
        return self.stock

    def clean(self):
        from django.core.exceptions import ValidationError
        try:
            validate_hsn_sac(self.hsn_sac, item_type=self.item_type)
        except ValidationError as exc:
            raise ValidationError({'hsn_sac': exc.messages}) from exc

    class Meta:
        abstract = True
        ordering = ['name']

    def __str__(self):
        return self.name

class Customer(Party):
    customer_type = models.CharField(max_length=20, default='business', choices=[('business', 'Business'), ('individual', 'Individual')])
    first_name = models.CharField(max_length=100, blank=True)
    last_name = models.CharField(max_length=100, blank=True)
    customer_language = models.CharField(max_length=40, default='English', blank=True)
    place_of_supply = models.CharField(max_length=80, blank=True)
    shipping_address = models.TextField(blank=True)
    shipping_attention = models.CharField(max_length=150, blank=True)
    shipping_city = models.CharField(max_length=100, blank=True)
    shipping_state = models.CharField(max_length=80, blank=True)
    shipping_pincode = models.CharField(max_length=20, blank=True)
    shipping_country = models.CharField(max_length=100, default='India', blank=True)
    shipping_phone = models.CharField(max_length=30, blank=True)
    portal_enabled = models.BooleanField(default=False)
    portal_language = models.CharField(max_length=40, default='English', blank=True)

class CustomerComment(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='customer_comments')
    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name='comments')
    author = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='customer_comments')
    content = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']

class Vendor(Party):
    first_name = models.CharField(max_length=100, blank=True)
    last_name = models.CharField(max_length=100, blank=True)
    place_of_supply = models.CharField(max_length=80, blank=True)
    source_of_supply = models.CharField(max_length=80, blank=True)
    is_msme_registered = models.BooleanField(default=False)
    msme_type = models.CharField(max_length=30, blank=True, choices=[('micro', 'Micro'), ('small', 'Small'), ('medium', 'Medium')])
    msme_reg_number = models.CharField(max_length=60, blank=True)
    apply_gst_tds = models.BooleanField(default=False)
    tds_section = models.CharField(max_length=50, blank=True)
    bank_name = models.CharField(max_length=120, blank=True)
    bank_account_holder = models.CharField(max_length=150, blank=True)
    bank_account_number = models.CharField(max_length=60, blank=True)
    bank_ifsc = models.CharField(max_length=20, blank=True)
    bank_branch = models.CharField(max_length=100, blank=True)
    bank_upi_id = models.CharField(max_length=100, blank=True)

class Item(models.Model):
    GOODS, SERVICE = 'goods', 'service'
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='items')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    name = models.CharField(max_length=200)
    sku = models.CharField(max_length=60, unique=True, blank=True)
    item_type = models.CharField(max_length=10, choices=[(GOODS, 'Goods'), (SERVICE, 'Service')], default=GOODS)
    category = models.CharField(max_length=100, blank=True)
    category_ref = models.ForeignKey(
        'ItemCategory',
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name='items',
    )
    hsn_sac = models.CharField(max_length=8, blank=True, validators=[validate_hsn_sac])
    unit = models.CharField(max_length=20, default='nos')
    description = models.TextField(blank=True)
    selling_price = models.DecimalField(default=Decimal('0.00'), **MONEY)
    purchase_price = models.DecimalField(default=Decimal('0.00'), **MONEY)
    gst_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('18.00'))
    track_inventory = models.BooleanField(default=False)
    stock = models.DecimalField(default=Decimal('0.000'), **QTY)
    reorder_level = models.DecimalField(default=Decimal('0.000'), **QTY)
    warehouse = models.ForeignKey('Warehouse', null=True, blank=True, on_delete=models.SET_NULL, related_name='items')
    warehouse_code = models.CharField(max_length=30, blank=True, default='')
    image_data = models.TextField(blank=True, default='')
    tax_preference = models.CharField(max_length=30, default='taxable')
    sales_account = models.CharField(max_length=100, default='Sales')
    purchase_account = models.CharField(max_length=100, default='Cost of Goods Sold')
    preferred_vendor = models.ForeignKey(Vendor, null=True, blank=True, on_delete=models.SET_NULL, related_name='items')
    inventory_account = models.CharField(max_length=100, default='Inventory Asset', blank=True)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def current_stock(self):
        return self.stock

    class Meta:
        ordering = ['name']

    def __str__(self):
        return f'{self.name} ({self.sku})'

class Manufacturer(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='manufacturers')
    name = models.CharField(max_length=120)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'name'], name='unique_org_manufacturer_name'),
        ]

    def __str__(self):
        return self.name

class Brand(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='brands')
    name = models.CharField(max_length=120)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'name'], name='unique_org_brand_name'),
        ]

    def __str__(self):
        return self.name

class CompositeItem(models.Model):
    ASSEMBLY, KIT = 'assembly', 'kit'
    TRACKING_CHOICES = [
        ('none', 'None'),
        ('serial', 'Track Serial Number'),
        ('batch', 'Track Batches'),
    ]
    VALUATION_CHOICES = [
        ('fifo', 'FIFO'),
        ('weighted_average', 'Weighted Average Cost'),
    ]

    item = models.OneToOneField(Item, on_delete=models.CASCADE, related_name='composite_profile')
    composition_type = models.CharField(max_length=10, choices=[(ASSEMBLY, 'Assembly'), (KIT, 'Kit')])
    returnable = models.BooleanField(default=True)
    unit_group = models.CharField(max_length=80, blank=True, default='')
    length = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    width = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    height = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    dimension_unit = models.CharField(max_length=20, blank=True, default='')
    weight = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    weight_unit = models.CharField(max_length=20, blank=True, default='')
    manufacturer = models.ForeignKey(Manufacturer, null=True, blank=True, on_delete=models.SET_NULL, related_name='composite_items')
    brand = models.ForeignKey(Brand, null=True, blank=True, on_delete=models.SET_NULL, related_name='composite_items')
    upc = models.CharField(max_length=60, blank=True, default='')
    ean = models.CharField(max_length=60, blank=True, default='')
    mpn = models.CharField(max_length=100, blank=True, default='')
    isbn = models.CharField(max_length=30, blank=True, default='')
    salesman = models.CharField(max_length=120, blank=True, default='')
    track_bin_location = models.BooleanField(default=False)
    bin_location = models.CharField(max_length=100, blank=True, default='')
    purchase_description = models.TextField(blank=True, default='')
    inter_state_gst_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('18.00'))
    inventory_tracking = models.CharField(max_length=10, choices=TRACKING_CHOICES, default='none')
    valuation_method = models.CharField(max_length=20, choices=VALUATION_CHOICES, default='weighted_average')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'{self.item.name} ({self.get_composition_type_display()})'

class CompositeItemComponent(models.Model):
    composite = models.ForeignKey(CompositeItem, on_delete=models.CASCADE, related_name='components')
    component = models.ForeignKey(Item, on_delete=models.PROTECT, related_name='composite_usages')
    quantity = models.DecimalField(**QTY)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['position', 'id']
        constraints = [
            models.UniqueConstraint(fields=['composite', 'component'], name='unique_composite_component'),
            models.CheckConstraint(condition=models.Q(quantity__gt=0), name='composite_component_quantity_positive'),
        ]

class AssemblyRecord(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='assemblies')
    composite = models.ForeignKey(CompositeItem, on_delete=models.PROTECT, related_name='assemblies')
    number = models.CharField(max_length=60)
    date = models.DateField()
    quantity = models.DecimalField(**QTY)
    warehouse = models.ForeignKey('Warehouse', null=True, blank=True, on_delete=models.PROTECT, related_name='assemblies')
    status = models.CharField(max_length=12, choices=[('completed', 'Completed'), ('reversed', 'Reversed')], default='completed')
    total_cost = models.DecimalField(default=Decimal('0.00'), **MONEY)
    previous_purchase_price = models.DecimalField(default=Decimal('0.00'), **MONEY)
    inventory_account = models.CharField(max_length=100, default='Inventory Asset')
    notes = models.TextField(blank=True, default='')
    idempotency_key = models.CharField(max_length=120, blank=True, default='')
    journal = models.ForeignKey('Journal', null=True, blank=True, on_delete=models.PROTECT, related_name='assemblies')
    reversal_journal = models.ForeignKey('Journal', null=True, blank=True, on_delete=models.PROTECT, related_name='assembly_reversals')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    reversed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-date', '-id']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'number'], name='unique_org_assembly_number'),
            models.UniqueConstraint(
                fields=['organization', 'idempotency_key'],
                condition=~models.Q(idempotency_key=''),
                name='unique_org_assembly_idempotency',
            ),
        ]

class AssemblyRecordLine(models.Model):
    assembly = models.ForeignKey(AssemblyRecord, on_delete=models.CASCADE, related_name='lines')
    component = models.ForeignKey(Item, on_delete=models.PROTECT, related_name='assembly_record_lines')
    quantity = models.DecimalField(**QTY)
    unit_cost = models.DecimalField(default=Decimal('0.00'), **MONEY)
    total_cost = models.DecimalField(default=Decimal('0.00'), **MONEY)
    credit_account = models.CharField(max_length=100, blank=True, default='')

class Document(models.Model):
    DRAFT, VOID = 'draft', 'void'
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='%(class)ss')
    business_location = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.PROTECT, related_name='%(class)s_documents')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    number = models.CharField(max_length=60, unique=True)
    date = models.DateField()
    due_date = models.DateField()
    place_of_supply = models.CharField(max_length=60)
    status = models.CharField(max_length=10, default=DRAFT)
    subtotal = models.DecimalField(default=Decimal('0.00'), **MONEY)  
    adjustment = models.DecimalField(default=Decimal('0.00'), **MONEY)
    cgst = models.DecimalField(default=Decimal('0.00'), **MONEY)
    sgst = models.DecimalField(default=Decimal('0.00'), **MONEY)
    igst = models.DecimalField(default=Decimal('0.00'), **MONEY)
    tds_mode = models.CharField(max_length=20, default='none', choices=[('none', 'None'), ('line', 'Line-Level'), ('transaction', 'Transaction-Level')], blank=True)
    tds_tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    tds_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    tds_section = models.CharField(max_length=50, blank=True, default='')
    tds_taxable_base = models.DecimalField(default=Decimal('0.00'), **MONEY)
    tcs_mode = models.CharField(max_length=20, default='none', choices=[('none', 'None'), ('line', 'Line-Level'), ('transaction', 'Transaction-Level')], blank=True)
    tcs_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    tcs_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    tcs_section = models.CharField(max_length=50, blank=True, default='')
    tcs_taxable_base = models.DecimalField(default=Decimal('0.00'), **MONEY)
    gross_total = models.DecimalField(default=Decimal('0.00'), **MONEY)
    net_settlement = models.DecimalField(default=Decimal('0.00'), **MONEY)
    total = models.DecimalField(default=Decimal('0.00'), **MONEY)
    order_number = models.CharField(max_length=60, blank=True, default='')
    tax_pricing_type = models.CharField(max_length=20, default='tax_exclusive', choices=[('tax_exclusive', 'Tax Exclusive'), ('tax_inclusive', 'Tax Inclusive')], blank=True)
    customer_type = models.CharField(max_length=20, default='b2b', blank=True)
    branch = models.CharField(max_length=120, blank=True, default='')
    location = models.CharField(max_length=120, default='HO Kottayam', blank=True)
    transaction_series = models.CharField(max_length=120, default='Default Transaction Series', blank=True)
    salesperson = models.CharField(max_length=120, blank=True, default='')
    project_name = models.CharField(max_length=150, blank=True, default='')
    subject = models.TextField(blank=True, default='')
    notes = models.TextField(blank=True)
    terms = models.TextField(blank=True, default='')
    signature_data = models.TextField(blank=True, default='')
    signed_by = models.CharField(max_length=150, blank=True, default='')
    signed_at = models.DateTimeField(null=True, blank=True)
    signature_title = models.CharField(max_length=100, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True

class Invoice(Document):
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name='invoices')
    source_quote = models.ForeignKey('Quote', null=True, blank=True, on_delete=models.SET_NULL, related_name='derived_invoices')
    source_sales_order = models.ForeignKey('SalesOrder', null=True, blank=True, on_delete=models.SET_NULL, related_name='derived_invoices')
    source_delivery_challan = models.ForeignKey('DeliveryChallan', null=True, blank=True, on_delete=models.SET_NULL, related_name='invoices')
    recurring_invoice = models.ForeignKey('RecurringInvoice', null=True, blank=True, on_delete=models.SET_NULL, related_name='generated_invoices')
    pdf_template = models.ForeignKey('PDFTemplate', null=True, blank=True, on_delete=models.SET_NULL, related_name='invoices')
    project = models.ForeignKey('Project', null=True, blank=True, on_delete=models.SET_NULL, related_name='invoices')
    accounts_receivable = models.CharField(max_length=120, default='Accounts Receivable', blank=True)
    custom_fields_data = models.JSONField(default=dict, blank=True)
    billing_address_data = models.JSONField(default=dict, blank=True)
    shipping_address_data = models.JSONField(default=dict, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['source_quote'],
                condition=models.Q(source_quote__isnull=False, source_sales_order__isnull=True),
                name='uniq_invoice_direct_source_quote',
            ),
        ]

    def __str__(self):
        return self.number

    @property
    def paid_amount(self):
        if not self.pk:
            return Decimal('0.00')
        p_alloc = sum((a.amount for a in self.allocations.all()), Decimal('0.00'))
        r_alloc = sum((a.amount for a in self.retainer_allocations.all()), Decimal('0.00')) if hasattr(self, 'retainer_allocations') else Decimal('0.00')
        return p_alloc + r_alloc

    @property
    def balance_due(self):
        gross_total = self.gross_total or self.total
        return max(Decimal('0.00'), gross_total - self.paid_amount)

class Bill(Document):
    number = models.CharField(max_length=60)
    number_normalized = models.CharField(max_length=60, blank=True, default='', editable=False)
    number_financial_year = models.CharField(max_length=5, blank=True, default='', editable=False)
    vendor = models.ForeignKey(Vendor, on_delete=models.PROTECT, related_name='bills')
    source_purchase_order = models.ForeignKey('PurchaseOrder', null=True, blank=True, on_delete=models.SET_NULL, related_name='derived_bills')
    accounts_payable = models.CharField(max_length=120, default='Accounts Payable', blank=True)
    vendor_ref = models.CharField(max_length=60, blank=True)
    custom_fields_data = models.JSONField(default=dict, blank=True)
    billing_address_data = models.JSONField(default=dict, blank=True)
    shipping_address_data = models.JSONField(default=dict, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'vendor', 'number_financial_year', 'number_normalized'],
                condition=~Q(number_normalized=''),
                name='uniq_bill_vendor_number_period',
            ),
        ]

    def save(self, *args, **kwargs):
        self.number_normalized = (self.number or '').strip().casefold()
        if self.date:
            from .services import get_financial_year
            self.number_financial_year = get_financial_year(self.date, org=self.organization)
        else:
            self.number_financial_year = ''
        if kwargs.get('update_fields') is not None:
            kwargs['update_fields'] = set(kwargs['update_fields']) | {
                'number_normalized', 'number_financial_year'
            }
        super().save(*args, **kwargs)

    def __str__(self):
        return self.number

    @property
    def paid_amount(self):
        if not self.pk:
            return Decimal('0.00')
        return sum((a.amount for a in self.allocations.all()), Decimal('0.00'))

    @property
    def balance_due(self):
        return max(Decimal('0.00'), self.total - self.paid_amount)

class Line(models.Model):
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    item = models.ForeignKey(Item, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    warehouse = models.ForeignKey('Warehouse', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    warehouse_code = models.CharField(max_length=30, blank=True, default='')
    description = models.CharField(max_length=500)
    hsn_sac = models.CharField(max_length=8, blank=True, validators=[validate_hsn_sac])
    quantity = models.DecimalField(**QTY)
    rate = models.DecimalField(**MONEY)
    discount_percent = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    discount_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    gst_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    taxable = models.DecimalField(**MONEY)
    tax_amount = models.DecimalField(**MONEY)
    tds_applicable = models.BooleanField(default=False)
    tds_section = models.CharField(max_length=50, blank=True, default='')
    tds_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    tds_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    tds_taxable_base = models.DecimalField(default=Decimal('0.00'), **MONEY)
    tcs_applicable = models.BooleanField(default=False)
    tcs_section = models.CharField(max_length=50, blank=True, default='')
    tcs_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    tcs_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    tcs_taxable_base = models.DecimalField(default=Decimal('0.00'), **MONEY)
    line_total = models.DecimalField(**MONEY)
    position = models.PositiveSmallIntegerField(default=0)

    def clean(self):
        from django.core.exceptions import ValidationError
        try:
            validate_hsn_sac(
                self.hsn_sac,
                item_type=self.item.item_type if self.item_id and self.item else None,
            )
        except ValidationError as exc:
            raise ValidationError({'hsn_sac': exc.messages}) from exc

    class Meta:
        abstract = True
        ordering = ['position', 'id']

class DocumentItemLine(Line):
    row_type = models.CharField(
        max_length=12,
        choices=[('item', 'Item'), ('header', 'Section header')],
        default='item',
    )
    account = models.ForeignKey(
        'Account', null=True, blank=True, on_delete=models.PROTECT, related_name='+'
    )
    reporting_tags = models.JSONField(default=dict, blank=True)

    class Meta:
        abstract = True
        ordering = ['position', 'id']


class InvoiceLine(DocumentItemLine):
    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name='lines')
    source_sales_order_line = models.ForeignKey(
        'SalesOrderLine', null=True, blank=True, on_delete=models.SET_NULL,
        related_name='invoice_lines',
    )
    source_delivery_challan_line = models.ForeignKey('DeliveryChallanLine', null=True, blank=True, on_delete=models.SET_NULL, related_name='invoice_lines')
    tracking_details = models.JSONField(default=dict, blank=True)

class BillLine(Line):
    bill = models.ForeignKey(Bill, on_delete=models.CASCADE, related_name='lines')

MODES = [('cash', 'Cash'), ('bank_transfer', 'Bank transfer'), ('upi', 'UPI'),
         ('cheque', 'Cheque'), ('card', 'Card'), ('other', 'Other')]

class Payment(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='%(class)ss')
    business_location = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.PROTECT, related_name='%(class)s_payments')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    number = models.CharField(max_length=60, unique=True)
    date = models.DateField()
    mode = models.CharField(max_length=20, choices=MODES, default='bank_transfer')
    account = models.CharField(max_length=60, default='Bank Account')
    bank_account = models.ForeignKey('BankAccount', null=True, blank=True, on_delete=models.SET_NULL, related_name='%(class)s_payments')
    amount = models.DecimalField(**MONEY)
    reference = models.CharField(max_length=80, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')

    class Meta:
        abstract = True

class PaymentReceived(Payment):
    INVOICE_PAYMENT, CUSTOMER_ADVANCE = 'invoice_payment', 'customer_advance'
    PAYMENT_TYPES = [
        (INVOICE_PAYMENT, 'Invoice Payment'),
        (CUSTOMER_ADVANCE, 'Customer Advance'),
    ]
    DRAFT, PAID, VOID, REFUNDED, PARTIALLY_REFUNDED = 'draft', 'paid', 'void', 'refunded', 'partially_refunded'
    PAYMENT_STATUSES = [
        (DRAFT, 'Draft'), (PAID, 'Paid'), (VOID, 'Void'),
        (REFUNDED, 'Refunded'), (PARTIALLY_REFUNDED, 'Partially Refunded'),
    ]

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name='payments')
    payment_type = models.CharField(max_length=24, choices=PAYMENT_TYPES, default=INVOICE_PAYMENT)
    status = models.CharField(max_length=24, choices=PAYMENT_STATUSES, default=PAID)
    refunded_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    bank_charges = models.DecimalField(default=Decimal('0.00'), **MONEY)
    income_tds = models.BooleanField(default=False)
    tds_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    tax_name = models.CharField(max_length=100, blank=True, default='')
    tax_type = models.CharField(max_length=30, blank=True, default='')
    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    tax_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    place_of_supply = models.CharField(max_length=80, blank=True, default='')
    description_of_supply = models.TextField(blank=True, default='')
    branch = models.CharField(max_length=120, blank=True, default='')
    transaction_series = models.CharField(max_length=120, blank=True, default='')
    custom_fields_data = models.JSONField(default=dict, blank=True)
    draft_allocations = models.JSONField(default=list, blank=True)
    thank_you_enabled = models.BooleanField(default=False)
    thank_you_note = models.TextField(blank=True, default='')
    thank_you_recipients = models.JSONField(default=list, blank=True)

class PaymentMade(Payment):
    vendor = models.ForeignKey(Vendor, on_delete=models.PROTECT, related_name='payments')
    transaction_series = models.CharField(max_length=120, blank=True, default='')
    custom_fields_data = models.JSONField(default=dict, blank=True)
    billing_address_data = models.JSONField(default=dict, blank=True)
    shipping_address_data = models.JSONField(default=dict, blank=True)

class ReceivedAllocation(models.Model):
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    payment = models.ForeignKey(PaymentReceived, on_delete=models.CASCADE, related_name='allocations')
    invoice = models.ForeignKey(Invoice, on_delete=models.PROTECT, related_name='allocations')
    amount = models.DecimalField(**MONEY)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['payment', 'invoice'], name='uniq_received_alloc')]

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        self.sync_invoice_status()

    def delete(self, *args, **kwargs):
        inv = self.invoice
        super().delete(*args, **kwargs)
        if inv and inv.pk:
            try:
                inv.refresh_from_db()
                paid = inv.paid_amount
                invoice_total = inv.gross_total or inv.total
                if inv.status != 'void':
                    if paid >= invoice_total and invoice_total > 0:
                        new_st = 'paid'
                    elif paid > 0:
                        new_st = 'partial'
                    else:
                        new_st = 'sent'
                    if inv.status != new_st:
                        inv.status = new_st
                        inv.save(update_fields=['status'])
            except Exception:
                pass

    def sync_invoice_status(self):
        inv = self.invoice
        if inv and inv.pk and inv.status != 'void':
            try:
                inv.refresh_from_db()
                paid = inv.paid_amount
                invoice_total = inv.gross_total or inv.total
                if paid >= invoice_total and invoice_total > 0:
                    new_st = 'paid'
                elif paid > 0:
                    new_st = 'partial'
                else:
                    new_st = 'sent'
                if inv.status != new_st:
                    inv.status = new_st
                    inv.save(update_fields=['status'])
            except Exception:
                pass

class BillAllocation(models.Model):
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    payment = models.ForeignKey(PaymentMade, on_delete=models.CASCADE, related_name='allocations')
    bill = models.ForeignKey(Bill, on_delete=models.PROTECT, related_name='allocations')
    amount = models.DecimalField(**MONEY)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['payment', 'bill'], name='uniq_bill_alloc')]

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        self.sync_bill_status()

    def delete(self, *args, **kwargs):
        b = self.bill
        super().delete(*args, **kwargs)
        if b and b.pk:
            try:
                b.refresh_from_db()
                paid = b.paid_amount
                if b.status != 'void':
                    if paid >= b.total and b.total > 0:
                        new_st = 'paid'
                    elif paid > 0:
                        new_st = 'partial'
                    else:
                        new_st = 'open'
                    if b.status != new_st:
                        b.status = new_st
                        b.save(update_fields=['status'])
            except Exception:
                pass

    def sync_bill_status(self):
        b = self.bill
        if b and b.pk and b.status != 'void':
            try:
                b.refresh_from_db()
                paid = b.paid_amount
                if paid >= b.total and b.total > 0:
                    new_st = 'paid'
                elif paid > 0:
                    new_st = 'partial'
                else:
                    new_st = 'open'
                if b.status != new_st:
                    b.status = new_st
                    b.save(update_fields=['status'])
            except Exception:
                pass

class StockMovement(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='stock_movements')
    business_location = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.PROTECT, related_name='stock_movements')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    KINDS = [('opening', 'Opening stock'), ('sale', 'Sale'), ('sale_void', 'Sale voided'),
             ('purchase', 'Purchase'), ('purchase_void', 'Purchase voided'), ('adjustment', 'Adjustment'),
             ('transfer', 'Warehouse Transfer'), ('assembly', 'Assembly'),
             ('assembly_void', 'Assembly reversed')]
    STATUS_CHOICES = [('draft', 'Draft'), ('posted', 'Posted')]
    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name='movements')
    date = models.DateField()
    adjusted_at = models.DateTimeField(null=True, blank=True)
    warehouse = models.ForeignKey('Warehouse', null=True, blank=True, on_delete=models.SET_NULL, related_name='stock_movements')
    warehouse_code = models.CharField(max_length=30, blank=True, default='')
    to_warehouse = models.ForeignKey('Warehouse', null=True, blank=True, on_delete=models.SET_NULL, related_name='incoming_stock_movements')
    to_warehouse_code = models.CharField(max_length=30, blank=True, default='')
    kind = models.CharField(max_length=15, choices=KINDS)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='posted')
    reference = models.CharField(max_length=40, blank=True)
    change = models.DecimalField(**QTY)
    balance_after = models.DecimalField(**QTY)
    reason = models.CharField(max_length=100, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')

    class Meta:
        ordering = ['-date', '-id']

class Attachment(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='attachments')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    entity_type = models.CharField(max_length=40, db_index=True)   
    entity_id = models.PositiveIntegerField(db_index=True)
    file = models.FileField(upload_to='attachments/%Y/%m/', blank=True, null=True)
    file_data = models.TextField(blank=True, default='')
    filename = models.CharField(max_length=255)
    file_size = models.PositiveIntegerField(default=0)
    mime_type = models.CharField(max_length=100, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.filename} ({self.entity_type} #{self.entity_id})'

class Account(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='accounts')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    ASSET, LIABILITY, EQUITY, INCOME, EXPENSE = 'asset', 'liability', 'equity', 'income', 'expense'
    TYPES = [
        (ASSET, 'Asset'),
        (LIABILITY, 'Liability'),
        (EQUITY, 'Equity'),
        (INCOME, 'Income'),
        (EXPENSE, 'Expense'),
    ]

    code = models.CharField(max_length=30, blank=True, default='')
    name = models.CharField(max_length=150)
    account_type = models.CharField(max_length=20, choices=TYPES)
    sub_type = models.CharField(max_length=60, blank=True, default='') 
    description = models.TextField(blank=True)
    parent = models.ForeignKey('self', null=True, blank=True, on_delete=models.PROTECT, related_name='children')
    is_system = models.BooleanField(default=False)
    watchlist = models.BooleanField(default=False)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def current_stock(self):
        return self.stock

    class Meta:
        ordering = ['code', 'name']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'code'],
                condition=~models.Q(code=''),
                name='unique_org_account_code',
            )
        ]

    def __str__(self):
        return f'{self.code} - {self.name}'

class CustomAccountView(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='custom_account_views')
    name = models.CharField(max_length=150)
    is_favorite = models.BooleanField(default=False)
    criteria = models.JSONField(default=list, blank=True)
    criteria_pattern = models.CharField(max_length=10, default='and')
    available_columns = models.JSONField(default=list, blank=True)
    selected_columns = models.JSONField(default=list, blank=True)
    visibility = models.CharField(max_length=30, default='only_me')
    shared_user_ids = models.JSONField(default=list, blank=True)
    shared_role_ids = models.JSONField(default=list, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-is_favorite', 'name']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'name'], name='uniq_org_custom_account_view_name')
        ]

    def __str__(self):
        return self.name

class Journal(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='journals')
    business_location = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.PROTECT, related_name='journals')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    number = models.CharField(max_length=60)
    date = models.DateField()
    entry_type = models.CharField(max_length=40, default='manual') 
    reference = models.CharField(max_length=80, blank=True)
    notes = models.TextField(blank=True)
    status = models.CharField(max_length=20, default='published', db_index=True)
    reverse_journal_date = models.DateField(null=True, blank=True)
    publish_reverse_on_date = models.BooleanField(default=False)
    reporting_method = models.CharField(max_length=30, default='accrual_cash')
    currency = models.CharField(max_length=10, blank=True, default='INR')
    round_off = models.DecimalField(default=Decimal('0.00'), **MONEY)
    reversed_from = models.ForeignKey('self', null=True, blank=True, on_delete=models.PROTECT, related_name='reversals')
    draft_data = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')

    class Meta:
        ordering = ['-date', '-id']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'number'], name='unique_org_journal_number'),
            models.UniqueConstraint(fields=['organization', 'entry_type', 'reference'], condition=~models.Q(reference='') & ~models.Q(entry_type='manual'), name='unique_org_auto_entry_reference'),
        ]

    def __str__(self):
        return f'{self.number} ({self.date})'

class JournalItem(models.Model):
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    journal = models.ForeignKey(Journal, on_delete=models.CASCADE, related_name='items')
    account = models.ForeignKey(Account, on_delete=models.PROTECT, related_name='journal_items')
    debit = models.DecimalField(default=Decimal('0.00'), **MONEY)
    credit = models.DecimalField(default=Decimal('0.00'), **MONEY)
    description = models.CharField(max_length=255, blank=True)
    contact_id = models.PositiveIntegerField(null=True, blank=True)
    contact_name = models.CharField(max_length=200, blank=True, default='')
    contact_currency = models.CharField(max_length=10, blank=True, default='')

    class Meta:
        ordering = ['id']

class LockDate(models.Model):
    """Enforce transaction locking prior to this date for compliance and auditing."""
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='lock_dates')
    lock_date = models.DateField(null=True, blank=True)
    reason = models.CharField(max_length=255, blank=True, default='Books closed for accounting period')
    updated_at = models.DateTimeField(auto_now=True)
    locked_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    module_locks = models.JSONField(default=dict, blank=True)
    lock_password_hash = models.CharField(max_length=128, blank=True, default='')
    lock_history = models.JSONField(default=list, blank=True)

    @classmethod
    def get_lock(cls, org=None):
        if org:
            return cls.objects.filter(organization=org).first()
        return cls.objects.first()

class AuditLog(models.Model):
    """Immutable statutory audit trail of all transactions and system events."""
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='audit_logs')
    timestamp = models.DateTimeField(auto_now_add=True, db_index=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    username = models.CharField(max_length=150, blank=True)
    action = models.CharField(max_length=50)  
    entity_type = models.CharField(max_length=60)
    entity_id = models.CharField(max_length=60, blank=True)
    module = models.CharField(max_length=60, blank=True, default='')
    submodule = models.CharField(max_length=60, blank=True, default='')
    summary = models.TextField()
    details = models.JSONField(default=dict, blank=True)
    previous_values = models.JSONField(default=dict, blank=True)
    new_values = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=30, blank=True, default='success')
    ip_address = models.CharField(max_length=50, blank=True)
    record_hash = models.CharField(max_length=64, blank=True, default='')
    prev_hash = models.CharField(max_length=64, blank=True, default='')

    class Meta:
        ordering = ['-timestamp']

    def __str__(self):
        return f'[{self.timestamp:%Y-%m-%d %H:%M}] {self.action} {self.entity_type} #{self.entity_id}'

    def delete(self, *args, **kwargs):
        raise ProtectedError("Audit log records are immutable and cannot be deleted.", [self])

class CustomField(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='custom_fields')
    module = models.CharField(max_length=40)
    name = models.CharField(max_length=60)
    label = models.CharField(max_length=100)
    field_type = models.CharField(max_length=20, default='text')
    options = models.TextField(blank=True, help_text='Comma separated choices for select')
    required = models.BooleanField(default=False)
    active = models.BooleanField(default=True)
    hidden = models.BooleanField(default=False, db_index=True)
    display_order = models.PositiveIntegerField(default=0, db_index=True)
    default_value = models.JSONField(default=dict, blank=True)
    validation_rules = models.JSONField(default=dict, blank=True)
    read_only = models.BooleanField(default=False)
    searchable = models.BooleanField(default=False)
    filterable = models.BooleanField(default=False)
    list_visible = models.BooleanField(default=True)
    form_visible = models.BooleanField(default=True)
    pdf_visible = models.BooleanField(default=False)
    role_permissions = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True, null=True, blank=True)

    @property
    def is_hidden(self):
        return self.hidden

    @is_hidden.setter
    def is_hidden(self, value):
        self.hidden = bool(value)

    @property
    def visible(self):
        return not self.hidden

    @visible.setter
    def visible(self, value):
        self.hidden = not bool(value)

    @property
    def display_label(self):
        return self.label

    @display_label.setter
    def display_label(self, value):
        self.label = value

    @property
    def api_name(self):
        return self.name

    @api_name.setter
    def api_name(self, value):
        self.name = value

    @property
    def data_type(self):
        return self.field_type

    @data_type.setter
    def data_type(self, value):
        self.field_type = value

    @property
    def mandatory(self):
        return self.required

    @mandatory.setter
    def mandatory(self, value):
        self.required = bool(value)

    @property
    def show_in_pdf(self):
        return self.pdf_visible

    @show_in_pdf.setter
    def show_in_pdf(self, value):
        self.pdf_visible = bool(value)

    class Meta:
        ordering = ['module', 'display_order', 'label']

class WorkflowRule(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='workflow_rules')
    name = models.CharField(max_length=150)
    event = models.CharField(max_length=60) 
    condition_field = models.CharField(max_length=60, blank=True)
    condition_op = models.CharField(max_length=20, blank=True) 
    condition_val = models.CharField(max_length=100, blank=True)
    action_type = models.CharField(max_length=40, default='notification')  
    action_payload = models.TextField(blank=True)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

class WebhookConfig(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='webhook_configs')
    name = models.CharField(max_length=100)
    url = models.URLField()
    secret = models.CharField(max_length=100, blank=True)
    events = models.CharField(max_length=255, default='*') 
    active = models.BooleanField(default=True)

class BankAccount(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='bank_accounts')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    SAVINGS, CURRENT, CREDIT_CARD, CASH, CHECKING, OTHER = 'savings', 'current', 'credit_card', 'cash', 'checking', 'other'
    TYPES = [
        (CURRENT, 'Current Account'),
        (SAVINGS, 'Savings Account'),
        (CHECKING, 'Checking Account'),
        (CASH, 'Cash Account'),
        (CREDIT_CARD, 'Credit Card'),
        (OTHER, 'Other')
    ]

    name = models.CharField(max_length=150)
    bank_name = models.CharField(max_length=100)
    account_number = models.CharField(max_length=50)
    ifsc = models.CharField(max_length=20, blank=True)
    account_type = models.CharField(max_length=20, choices=TYPES, default=CURRENT)
    currency = models.CharField(max_length=10, default='INR')
    opening_balance = models.DecimalField(default=Decimal('0.00'), **MONEY)
    opening_balance_date = models.DateField(null=True, blank=True)
    current_balance = models.DecimalField(default=Decimal('0.00'), **MONEY)
    bank_balance = models.DecimalField(default=Decimal('0.00'), **MONEY)
    branch_name = models.CharField(max_length=100, blank=True, default='')
    last_feed_date = models.DateField(null=True, blank=True)
    description = models.TextField(blank=True)
    gl_account = models.ForeignKey(Account, null=True, blank=True, on_delete=models.SET_NULL, related_name='bank_accounts')
    account_holder_name = models.CharField(max_length=150, blank=True, default='')
    gateway = models.CharField(max_length=30, blank=True, default='')
    credit_limit = models.DecimalField(default=Decimal('0.00'), **MONEY)
    is_primary = models.BooleanField(default=False)
    feed_status = models.CharField(max_length=30, default='manual')
    last_reconciled_date = models.DateField(null=True, blank=True)
    active = models.BooleanField(default=True)
    is_archived = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(
                fields=['organization'],
                condition=models.Q(is_primary=True),
                name='uniq_org_primary_bank_account',
            )
        ]

    def __str__(self):
        return f'{self.name} ({self.bank_name})'

class BankTransaction(models.Model):
    SOURCE_UNKNOWN = 'unknown'
    SOURCE_MANUAL = 'manual'
    SOURCE_STATEMENT = 'statement'
    SOURCE_FEED = 'bank_feed'
    SOURCE_CHOICES = [
        (SOURCE_UNKNOWN, 'Unknown / historical'),
        (SOURCE_MANUAL, 'Manually Added'),
        (SOURCE_STATEMENT, 'Bank Statement'),
        (SOURCE_FEED, 'Bank Feed'),
    ]
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='bank_transactions')
    business_location = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.PROTECT, related_name='bank_transactions')
    bank_account = models.ForeignKey(BankAccount, on_delete=models.CASCADE, related_name='transactions')
    date = models.DateField()
    description = models.CharField(max_length=300)
    reference = models.CharField(max_length=100, blank=True)
    transaction_type = models.CharField(max_length=60, default='Bank Transaction', blank=True)
    payee = models.CharField(max_length=200, blank=True)
    location = models.CharField(max_length=100, default='HO Kottayam', blank=True)
    withdrawal = models.DecimalField(default=Decimal('0.00'), **MONEY) 
    deposit = models.DecimalField(default=Decimal('0.00'), **MONEY)     
    balance = models.DecimalField(default=Decimal('0.00'), **MONEY)
    status = models.CharField(max_length=30, default='unreconciled')   
    source = models.CharField(max_length=20, choices=SOURCE_CHOICES, default=SOURCE_UNKNOWN, db_index=True)
    category_account = models.ForeignKey(Account, null=True, blank=True, on_delete=models.SET_NULL, related_name='categorized_bank_txns')
    matched_entity_type = models.CharField(max_length=40, blank=True)   
    matched_entity_id = models.PositiveIntegerField(null=True, blank=True)
    reconciled_at = models.DateTimeField(null=True, blank=True)
    is_cleared = models.BooleanField(default=False)
    cleared_date = models.DateField(null=True, blank=True)
    match_metadata = models.JSONField(default=dict, blank=True)
    notes = models.TextField(blank=True)
    transaction_hash = models.CharField(max_length=64, blank=True, default='', db_index=True)
    batch = models.ForeignKey('BankStatementBatch', null=True, blank=True, on_delete=models.SET_NULL, related_name='transactions')
    is_live_feed = models.BooleanField(default=False)

    class Meta:
        ordering = ['-date', '-id']
        constraints = [
            models.UniqueConstraint(fields=['bank_account', 'transaction_hash'], condition=~models.Q(transaction_hash=''), name='unique_bank_account_txn_hash'),
        ]

class DocumentFolder(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='document_folders')
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    color = models.CharField(max_length=30, blank=True, default='#1877f2')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']
        constraints = [models.UniqueConstraint(fields=['organization', 'name'], name='unique_org_doc_folder_name')]

    def __str__(self):
        return self.name

class ManagedDocument(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='managed_documents')
    CATEGORIES = [
        ('invoice', 'Invoice'),
        ('bill', 'Vendor Bill'),
        ('receipt', 'Receipt / Expense'),
        ('bank_statement', 'Bank Statement'),
        ('tax_doc', 'Tax / GST Document'),
        ('contract', 'Contract / Agreement'),
        ('other', 'Other Document')
    ]

    title = models.CharField(max_length=255)
    folder = models.ForeignKey(DocumentFolder, null=True, blank=True, on_delete=models.SET_NULL, related_name='documents')
    category = models.CharField(max_length=30, choices=CATEGORIES, default='receipt')
    file = models.FileField(upload_to='managed_docs/%Y/%m/', blank=True, null=True)
    file_data = models.TextField(blank=True, default='') 
    filename = models.CharField(max_length=255)
    file_size = models.PositiveIntegerField(default=0)
    mime_type = models.CharField(max_length=100, blank=True)
    is_deleted = models.BooleanField(default=False, db_index=True)
    deleted_at = models.DateTimeField(null=True, blank=True)
    ocr_status = models.CharField(max_length=20, default='none')
    ocr_data = models.JSONField(default=dict, blank=True)
    converted_to_type = models.CharField(max_length=30, blank=True)
    converted_to_id = models.PositiveIntegerField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.title} ({self.filename})'

class SalesOrder(Document):
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name='sales_orders')
    source_quote = models.ForeignKey('Quote', null=True, blank=True, on_delete=models.SET_NULL, related_name='derived_sales_orders')
    converted_to_invoice = models.ForeignKey('Invoice', null=True, blank=True, on_delete=models.SET_NULL, related_name='originating_sales_orders')
    converted_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    status_before_conversion = models.CharField(max_length=20, blank=True, default='')
    expected_shipment_date = models.DateField(null=True, blank=True)
    custom_fields_data = models.JSONField(default=dict, blank=True)
    billing_address_data = models.JSONField(default=dict, blank=True)
    shipping_address_data = models.JSONField(default=dict, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['source_quote'], name='uniq_sales_order_source_quote'),
        ]

class SalesOrderLine(DocumentItemLine):
    order = models.ForeignKey(SalesOrder, on_delete=models.CASCADE, related_name='lines')

class Quote(Document):
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name='quotes')
    reference_number = models.CharField(max_length=100, blank=True, default='')
    custom_fields_data = models.JSONField(default=dict, blank=True)
    billing_address_data = models.JSONField(default=dict, blank=True)
    shipping_address_data = models.JSONField(default=dict, blank=True)
    expiry_date = models.DateField(null=True, blank=True)
    tax_type = models.CharField(max_length=10, default='tds', choices=[('tds', 'TDS'), ('tcs', 'TCS')])
    tds_tcs_tax = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    adjustment_label = models.CharField(max_length=50, blank=True, default='Adjustment')
    sent_at = models.DateTimeField(null=True, blank=True)
    converted_to_invoice = models.ForeignKey('Invoice', null=True, blank=True, on_delete=models.SET_NULL, related_name='source_quotes')
    converted_to_sales_order = models.ForeignKey('SalesOrder', null=True, blank=True, on_delete=models.SET_NULL, related_name='source_quotes')
    converted_at = models.DateTimeField(null=True, blank=True)
    status_before_conversion = models.CharField(max_length=20, blank=True, default='')

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(converted_to_invoice__isnull=True)
                    | Q(converted_to_sales_order__isnull=True)
                ),
                name='quote_single_conversion_target',
            ),
        ]

    def __str__(self):
        return self.number

class QuoteLine(DocumentItemLine):
    quote = models.ForeignKey(Quote, on_delete=models.CASCADE, related_name='lines')

class RecurringInvoice(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='recurring_invoices')
    business_location = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.PROTECT, related_name='recurring_invoices')
    FREQUENCIES = [('weekly', 'Weekly'), ('monthly', 'Monthly'), ('quarterly', 'Quarterly'), ('yearly', 'Yearly')]
    profile_name = models.CharField(max_length=150)
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name='recurring_invoices')
    invoice_pdf_template = models.ForeignKey('PDFTemplate', null=True, blank=True, on_delete=models.SET_NULL, related_name='recurring_invoice_profiles')
    frequency = models.CharField(max_length=20, choices=FREQUENCIES, default='monthly')
    branch = models.CharField(max_length=120, blank=True, default='')
    location = models.CharField(max_length=120, default='HO Kottayam', blank=True)
    order_number = models.CharField(max_length=60, blank=True, default='')
    repeat_every = models.PositiveIntegerField(default=1)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    next_date = models.DateField()
    never_ends = models.BooleanField(default=True)
    payment_terms = models.PositiveIntegerField(default=30)
    salesperson = models.CharField(max_length=120, blank=True, default='')
    project_name = models.CharField(max_length=150, blank=True, default='')
    subject = models.TextField(blank=True, default='')
    notes = models.TextField(blank=True, default='')
    terms = models.TextField(blank=True, default='')
    create_as_draft = models.BooleanField(default=True)
    status = models.CharField(max_length=20, default='active')
    tax_pricing_type = models.CharField(max_length=20, default='tax_exclusive', choices=[('tax_exclusive', 'Tax Exclusive'), ('tax_inclusive', 'Tax Inclusive')], blank=True)
    customer_type = models.CharField(max_length=20, default='b2b', blank=True)
    subtotal = models.DecimalField(default=Decimal('0.00'), **MONEY)
    total = models.DecimalField(default=Decimal('0.00'), **MONEY)
    lines_data = models.JSONField(default=list, blank=True)
    custom_fields_data = models.JSONField(default=dict, blank=True)
    billing_address_data = models.JSONField(default=dict, blank=True)
    shipping_address_data = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

class RetainerInvoice(Document):
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name='retainer_invoices')
    project = models.ForeignKey('Project', null=True, blank=True, on_delete=models.SET_NULL, related_name='retainer_invoices')
    business_location = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.PROTECT, related_name='retainer_invoices')
    business_location_gstin = models.CharField(max_length=15, blank=True, default='')
    custom_fields_data = models.JSONField(default=dict, blank=True)
    billing_address_data = models.JSONField(default=dict, blank=True)
    shipping_address_data = models.JSONField(default=dict, blank=True)
    applied_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    accounts_receivable = models.CharField(max_length=120, default='Accounts Receivable', blank=True)
    purpose = models.CharField(max_length=255, blank=True, default='')
    sent_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return self.number

    @property
    def paid_amount(self):
        if not self.pk:
            return Decimal('0.00')
        return sum((p.amount for p in self.payments.all()), Decimal('0.00'))

    @property
    def available_balance(self):
        return max(Decimal('0.00'), self.paid_amount - self.applied_amount)

    @property
    def total_amount(self):
        return self.total

    @property
    def retainer_number(self):
        return self.number

class RetainerInvoiceLine(Line):
    retainer = models.ForeignKey(RetainerInvoice, on_delete=models.CASCADE, related_name='lines')

class RetainerPayment(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='retainer_payments')
    retainer = models.ForeignKey(RetainerInvoice, on_delete=models.CASCADE, related_name='payments')
    payment_received = models.ForeignKey('books.PaymentReceived', null=True, blank=True, on_delete=models.SET_NULL, related_name='retainer_payments')
    date = models.DateField()
    amount = models.DecimalField(**MONEY)
    mode = models.CharField(max_length=20, choices=MODES, default='bank_transfer')
    account = models.CharField(max_length=60, default='Bank Account')
    reference = models.CharField(max_length=80, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.retainer.number} - ₹{self.amount}'

class RetainerInvoiceAllocation(models.Model):
    retainer = models.ForeignKey(RetainerInvoice, on_delete=models.CASCADE, related_name='allocations')
    invoice = models.ForeignKey('books.Invoice', on_delete=models.CASCADE, related_name='retainer_allocations')
    date = models.DateField()
    amount = models.DecimalField(**MONEY)
    notes = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.retainer.number} -> {self.invoice.number} (₹{self.amount})'

class DeliveryChallan(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='delivery_challans')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    source_sales_order = models.ForeignKey(
        'SalesOrder', null=True, blank=True, on_delete=models.SET_NULL,
        related_name='delivery_challans',
    )
    CHALLAN_TYPES = [
        ('relocating_goods', 'Relocating Goods'),
        ('delivering_goods', 'Delivering Goods'),
        ('supply_on_approval', 'Supply on Approval'),
        ('job_work', 'Job Work'),
        ('other', 'Other'),
    ]
    number = models.CharField(max_length=60, unique=True)
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name='delivery_challans')
    date = models.DateField()
    reference_number = models.CharField(max_length=60, blank=True, default='')
    branch = models.CharField(max_length=120, blank=True, default='')
    location = models.CharField(max_length=120, default='HO Kottayam', blank=True)
    business_location = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.PROTECT, related_name='delivery_challans')
    source_warehouse = models.ForeignKey('Warehouse', null=True, blank=True, on_delete=models.PROTECT, related_name='outgoing_delivery_challans')
    destination_warehouse = models.ForeignKey('Warehouse', null=True, blank=True, on_delete=models.PROTECT, related_name='incoming_delivery_challans')
    challan_type = models.CharField(max_length=40, choices=CHALLAN_TYPES, default='other')
    status = models.CharField(max_length=20, default='open')
    customer_type = models.CharField(max_length=20, blank=True, default='')
    gstin = models.CharField(max_length=15, blank=True, default='')
    currency = models.CharField(max_length=10, blank=True, default='INR')
    subtotal = models.DecimalField(default=Decimal('0.00'), **MONEY)
    adjustment = models.DecimalField(default=Decimal('0.00'), **MONEY)
    total = models.DecimalField(default=Decimal('0.00'), **MONEY)
    custom_fields_data = models.JSONField(default=dict, blank=True)
    vehicle_number = models.CharField(max_length=50, blank=True)
    notes = models.TextField(blank=True)
    terms = models.TextField(blank=True, default='')
    signature_data = models.TextField(blank=True, default='')
    signed_by = models.CharField(max_length=150, blank=True, default='')
    signed_at = models.DateTimeField(null=True, blank=True)
    signature_title = models.CharField(max_length=100, blank=True, default='Authorized Signature')
    delivered_at = models.DateTimeField(null=True, blank=True)
    returned_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

class DeliveryChallanLine(models.Model):
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    challan = models.ForeignKey(DeliveryChallan, on_delete=models.CASCADE, related_name='lines')
    item = models.ForeignKey(Item, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    warehouse = models.ForeignKey('Warehouse', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    warehouse_code = models.CharField(max_length=30, blank=True, default='')
    description = models.CharField(max_length=500)
    hsn_sac = models.CharField(max_length=8, blank=True, validators=[validate_hsn_sac])
    quantity = models.DecimalField(**QTY)
    rate = models.DecimalField(default=Decimal('0.00'), **MONEY)
    discount_type = models.CharField(max_length=12, default='percentage', choices=[('percentage', 'Percentage'), ('amount', 'Amount')])
    discount_percent = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    discount_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    gst_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    taxable = models.DecimalField(default=Decimal('0.00'), **MONEY)
    tax_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    line_total = models.DecimalField(default=Decimal('0.00'), **MONEY)
    delivered_quantity = models.DecimalField(default=Decimal('0.000'), **QTY)
    returned_quantity = models.DecimalField(default=Decimal('0.000'), **QTY)
    position = models.PositiveSmallIntegerField(default=0)

    def clean(self):
        from django.core.exceptions import ValidationError
        try:
            validate_hsn_sac(
                self.hsn_sac,
                item_type=self.item.item_type if self.item_id and self.item else None,
            )
        except ValidationError as exc:
            raise ValidationError({'hsn_sac': exc.messages}) from exc

class CreditNote(Document):
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name='credit_notes')
    invoice = models.ForeignKey(Invoice, null=True, blank=True, on_delete=models.SET_NULL, related_name='credit_notes')
    reason = models.CharField(max_length=150, blank=True)
    accounts_receivable = models.CharField(max_length=120, default='Accounts Receivable', blank=True)
    custom_fields_data = models.JSONField(default=dict, blank=True)
    billing_address_data = models.JSONField(default=dict, blank=True)
    shipping_address_data = models.JSONField(default=dict, blank=True)
    communication_status = models.CharField(max_length=12, default='draft', blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    sent_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                                on_delete=models.SET_NULL, related_name='+')

class CreditNoteLine(Line):
    credit_note = models.ForeignKey(CreditNote, on_delete=models.CASCADE, related_name='lines')

class PurchaseOrder(Document):
    vendor = models.ForeignKey(Vendor, on_delete=models.PROTECT, related_name='purchase_orders')
    converted_to_bill = models.ForeignKey('Bill', null=True, blank=True, on_delete=models.SET_NULL, related_name='originating_purchase_orders')
    converted_at = models.DateTimeField(null=True, blank=True)
    delivery_date = models.DateField(null=True, blank=True)
    custom_fields_data = models.JSONField(default=dict, blank=True)
    billing_address_data = models.JSONField(default=dict, blank=True)
    shipping_address_data = models.JSONField(default=dict, blank=True)

class PurchaseOrderLine(DocumentItemLine):
    order = models.ForeignKey(PurchaseOrder, on_delete=models.CASCADE, related_name='lines')

class Expense(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='expenses')
    business_location = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.PROTECT, related_name='expenses')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    number = models.CharField(max_length=60)
    number_normalized = models.CharField(max_length=60, blank=True, default='', editable=False)
    date = models.DateField()
    branch = models.CharField(max_length=120, blank=True, default='')
    location = models.CharField(max_length=120, default='HO Kottayam', blank=True)
    expense_account = models.ForeignKey(Account, on_delete=models.PROTECT, related_name='expenses')
    customer = models.ForeignKey(Customer, null=True, blank=True, on_delete=models.SET_NULL, related_name='expenses')
    vendor = models.ForeignKey(Vendor, null=True, blank=True, on_delete=models.SET_NULL, related_name='expenses')
    amount = models.DecimalField(**MONEY)
    input_amount = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    gst_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    tax_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    total = models.DecimalField(**MONEY)
    tax_name = models.CharField(max_length=80, blank=True, default='')
    tax_inclusive = models.BooleanField(default=False)
    tax_eligible = models.BooleanField(default=True)
    reverse_charge = models.BooleanField(default=False)
    gst_treatment = models.CharField(max_length=40, blank=True, default='business_regular')
    source_of_supply = models.CharField(max_length=80, blank=True, default='')
    destination_of_supply = models.CharField(max_length=80, blank=True, default='')
    expense_type = models.CharField(max_length=12, blank=True, default='services')
    hsn_sac = models.CharField(max_length=8, blank=True, default='', validators=[validate_hsn_sac])
    expense_mode = models.CharField(max_length=12, blank=True, default='single')
    line_items_data = models.JSONField(default=list, blank=True)
    custom_fields_data = models.JSONField(default=dict, blank=True)
    reporting_tags = models.CharField(max_length=255, blank=True, default='')
    is_reimbursed = models.BooleanField(default=False)
    mileage_data = models.JSONField(default=dict, blank=True)
    paid_through = models.CharField(max_length=80, default='Bank Account')
    bank_account = models.ForeignKey(
        BankAccount, null=True, blank=True, on_delete=models.SET_NULL, related_name='expenses'
    )
    paid_through_account = models.ForeignKey(
        Account, null=True, blank=True, on_delete=models.PROTECT, related_name='expenses_paid'
    )
    reference = models.CharField(max_length=80, blank=True)
    notes = models.TextField(blank=True)
    is_tax_deductible = models.BooleanField(default=True)
    receipt = models.ForeignKey(ManagedDocument, null=True, blank=True, on_delete=models.SET_NULL, related_name='expenses')
    project = models.ForeignKey('Project', null=True, blank=True, on_delete=models.PROTECT, related_name='expenses')
    billable_to_customer = models.BooleanField(default=False)
    invoice = models.ForeignKey(Invoice, null=True, blank=True, on_delete=models.PROTECT, related_name='project_expenses')
    created_at = models.DateTimeField(auto_now_add=True)

    def clean(self):
        from django.core.exceptions import ValidationError
        try:
            validate_hsn_sac(
                self.hsn_sac,
                item_type='service' if self.expense_type == 'services' else None,
            )
        except ValidationError as exc:
            raise ValidationError({'hsn_sac': exc.messages}) from exc
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')

    class Meta:
        ordering = ['-date', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'number_normalized'],
                condition=~Q(number_normalized=''),
                name='uniq_expense_org_number',
            ),
        ]

    def save(self, *args, **kwargs):
        self.number_normalized = (self.number or '').strip().casefold()
        if kwargs.get('update_fields') is not None:
            kwargs['update_fields'] = set(kwargs['update_fields']) | {'number_normalized'}
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.number} ({inr_amount(self.total)})'


class ExpenseSettings(models.Model):
    organization = models.OneToOneField(Organization, on_delete=models.CASCADE, related_name='expense_settings')
    receipts_inbox_activated = models.BooleanField(default=False)
    receipt_consent_at = models.DateTimeField(null=True, blank=True)
    associate_employees = models.BooleanField(default=False)
    mileage_unit = models.CharField(max_length=8, default='km')
    mileage_expense_account = models.ForeignKey(
        Account, null=True, blank=True, on_delete=models.PROTECT, related_name='mileage_expense_settings'
    )
    mileage_rates = models.JSONField(default=list, blank=True)
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+'
    )


class ExpenseSavedView(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='expense_saved_views')
    name = models.CharField(max_length=80)
    filters = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name', 'id']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'name'], name='uniq_org_expense_saved_view_name')
        ]


class ExpenseComment(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='expense_comments')
    expense = models.ForeignKey(Expense, on_delete=models.CASCADE, related_name='comments')
    author = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    body = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']


def inr_amount(v):
    return f'₹{v}'

class VendorCredit(Document):
    vendor = models.ForeignKey(Vendor, on_delete=models.PROTECT, related_name='vendor_credits')
    bill = models.ForeignKey(Bill, null=True, blank=True, on_delete=models.SET_NULL, related_name='vendor_credits')
    reason = models.CharField(max_length=150, blank=True)

class VendorCreditLine(Line):
    vendor_credit = models.ForeignKey(VendorCredit, on_delete=models.CASCADE, related_name='lines')

class EWayBill(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='eway_bills')
    bill_number = models.CharField(max_length=16, unique=True)
    doc_type = models.CharField(max_length=10, default='INV')
    doc_number = models.CharField(max_length=40)
    doc_date = models.DateField()
    party_name = models.CharField(max_length=200)
    party_gstin = models.CharField(max_length=15, blank=True)
    from_state = models.CharField(max_length=60)
    to_state = models.CharField(max_length=60)
    distance_km = models.PositiveIntegerField(default=50)
    transporter_id = models.CharField(max_length=20, blank=True)
    transporter_name = models.CharField(max_length=100, blank=True)
    vehicle_number = models.CharField(max_length=30, blank=True)
    valid_until = models.DateTimeField()
    status = models.CharField(max_length=20, default='generated')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'EWB #{self.bill_number} for {self.doc_number}'

class EInvoiceRecord(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='einvoice_records')
    invoice = models.OneToOneField(Invoice, on_delete=models.CASCADE, related_name='einvoice')
    irn = models.CharField(max_length=64, unique=True)
    ack_no = models.CharField(max_length=30)
    ack_date = models.DateTimeField()
    signed_qr_code = models.TextField(blank=True)
    status = models.CharField(max_length=20, default='generated')
    created_at = models.DateTimeField(auto_now_add=True)

class Project(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='projects')
    name = models.CharField(max_length=150)
    code = models.CharField(max_length=40, blank=True)
    customer = models.ForeignKey(Customer, null=True, blank=True, on_delete=models.SET_NULL, related_name='projects')
    billing_method = models.CharField(max_length=40, default='project_hourly_rate')
    rate_per_hour = models.DecimalField(default=Decimal('0.00'), **MONEY)
    fixed_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    invoice_tax_rate = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    budget_hours = models.DecimalField(default=Decimal('0.00'), **QTY)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, default='active')
    description = models.TextField(blank=True)
    staff = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        through='ProjectStaff',
        related_name='assigned_projects',
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name

class ProjectStaff(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='project_staff')
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='staff_assignments')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='project_assignments')
    hourly_rate = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['project', 'user'], name='unique_project_staff_user'),
        ]

class ProjectTask(models.Model):
    STATUSES = [
        ('open', 'Open'),
        ('in_progress', 'In Progress'),
        ('completed', 'Completed'),
        ('archived', 'Archived'),
    ]

    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='project_tasks')
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='tasks')
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    hourly_rate = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    estimated_hours = models.DecimalField(default=Decimal('0.00'), **QTY)
    progress_percent = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    status = models.CharField(max_length=20, choices=STATUSES, default='open')
    assigned_users = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        through='ProjectTaskAssignment',
        related_name='assigned_project_tasks',
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['project_id', 'name']
        constraints = [
            models.UniqueConstraint(fields=['project', 'name'], name='unique_project_task_name'),
        ]

    def __str__(self):
        return f'{self.project.name}: {self.name}'

class ProjectTaskAssignment(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='project_task_assignments')
    task = models.ForeignKey(ProjectTask, on_delete=models.CASCADE, related_name='staff_assignments')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='project_task_assignments')

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['task', 'user'], name='unique_project_task_staff_user'),
        ]

class ProjectMilestone(models.Model):
    STATUSES = [
        ('planned', 'Planned'),
        ('invoiced', 'Invoiced'),
        ('cancelled', 'Cancelled'),
    ]

    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='project_milestones')
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='milestones')
    name = models.CharField(max_length=150)
    description = models.CharField(max_length=500, blank=True)
    amount = models.DecimalField(**MONEY)
    invoice_tax_rate = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    due_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=STATUSES, default='planned')
    invoice = models.ForeignKey(Invoice, null=True, blank=True, on_delete=models.PROTECT, related_name='project_milestones')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['due_date', 'id']
        constraints = [
            models.UniqueConstraint(fields=['project', 'name'], name='unique_project_milestone_name'),
        ]

class TimeLog(models.Model):
    STATUSES = [
        ('draft', 'Draft'),
        ('running', 'Running'),
        ('submitted', 'Submitted'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
        ('invoiced', 'Invoiced'),
    ]

    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='time_logs')
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='timelogs')
    task_record = models.ForeignKey(ProjectTask, null=True, blank=True, on_delete=models.PROTECT, related_name='time_entries')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    date = models.DateField()
    hours = models.DecimalField(max_digits=6, decimal_places=2)
    task = models.CharField(max_length=255)
    billable = models.BooleanField(default=True)
    status = models.CharField(max_length=20, choices=STATUSES, default='draft')
    timer_started_at = models.DateTimeField(null=True, blank=True)
    timer_stopped_at = models.DateTimeField(null=True, blank=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='approved_time_entries')
    approved_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.CharField(max_length=500, blank=True)
    invoice = models.ForeignKey(Invoice, null=True, blank=True, on_delete=models.PROTECT, related_name='project_time_entries')
    invoiced_rate = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    invoiced_amount = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-date', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'user'],
                condition=models.Q(status='running'),
                name='unique_running_time_entry_per_user_org',
            ),
        ]

class ItemCategory(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='item_categories')
    name = models.CharField(max_length=100)
    name_key = models.CharField(max_length=200, blank=True, default='', editable=False)
    description = models.TextField(blank=True)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'name'], name='unique_org_item_category_name'),
            models.UniqueConstraint(fields=['organization', 'name_key'], name='unique_org_item_category_name_key'),
        ]

    def save(self, *args, **kwargs):
        self.name_key = (self.name or '').strip().casefold()
        if kwargs.get('update_fields') is not None:
            kwargs['update_fields'] = set(kwargs['update_fields']) | {'name_key'}
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.name

class PriceList(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='price_lists')
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    pricing_scheme = models.CharField(max_length=30, default='percentage')
    percentage = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('0.00'))
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def current_stock(self):
        return self.stock

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name

class Branch(models.Model):
    LOCATION_TYPE_BUSINESS = 'business'
    LOCATION_TYPE_WAREHOUSE = 'warehouse'
    LOCATION_TYPE_CHOICES = [
        (LOCATION_TYPE_BUSINESS, 'Business Location'),
        (LOCATION_TYPE_WAREHOUSE, 'Warehouse Only Location'),
    ]

    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='business_locations')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, db_index=True)
    location_type = models.CharField(max_length=20, choices=LOCATION_TYPE_CHOICES, default=LOCATION_TYPE_BUSINESS)
    name = models.CharField(max_length=120)
    prefix = models.CharField(max_length=20, blank=True, default='')
    logo_data = models.TextField(blank=True, default='')
    custom_fields_data = models.JSONField(default=dict, blank=True)
    parent = models.ForeignKey('self', null=True, blank=True, on_delete=models.PROTECT, related_name='child_locations')
    inventory_warehouse = models.OneToOneField(
        'Warehouse', null=True, blank=True, on_delete=models.PROTECT,
        related_name='storage_location',
    )
    gstin = models.CharField(max_length=15, blank=True, default='')
    address = models.TextField(blank=True, default='')
    attention = models.CharField(max_length=120, blank=True, default='')
    street1 = models.CharField(max_length=200, blank=True, default='')
    street2 = models.CharField(max_length=200, blank=True, default='')
    city = models.CharField(max_length=100, blank=True, default='')
    state = models.CharField(max_length=60, blank=True, default='')
    pincode = models.CharField(max_length=20, blank=True, default='')
    country = models.CharField(max_length=100, blank=True, default='India')
    phone = models.CharField(max_length=50, blank=True, default='')
    fax = models.CharField(max_length=50, blank=True, default='')
    website = models.CharField(max_length=200, blank=True, default='')
    primary_contact = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='primary_business_locations')
    assigned_users = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name='assigned_business_locations')
    transaction_series = models.ManyToManyField('DocumentNumberSeries', blank=True, related_name='locations')
    default_transaction_series = models.ForeignKey('DocumentNumberSeries', null=True, blank=True, on_delete=models.SET_NULL, related_name='default_for_locations')
    is_default = models.BooleanField(default=False)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name', 'id']
        constraints = [
            models.CheckConstraint(
                condition=~models.Q(parent=models.F('pk')),
                name='check_location_not_own_parent',
            ),
            models.UniqueConstraint(fields=['organization', 'name'], name='uniq_org_business_location_name'),
            models.UniqueConstraint(
                fields=['organization', 'gstin'],
                condition=~models.Q(gstin=''),
                name='uniq_org_business_location_gstin',
            ),
            models.UniqueConstraint(
                fields=['organization', 'prefix'],
                condition=~models.Q(prefix=''),
                name='uniq_org_business_location_prefix',
            ),
            models.UniqueConstraint(
                fields=['organization'],
                condition=models.Q(is_default=True),
                name='uniq_org_default_business_location',
            ),
        ]

    def clean(self):
        from django.core.exceptions import ValidationError
        if self.gstin:
            from .services import map_gstin
            try:
                self.gstin = self.gstin.strip().upper()
                map_gstin(self.gstin)
            except Exception:
                raise ValidationError({'gstin': 'Enter a GSTIN with a valid state code, PAN structure and check digit.'})

    def __str__(self):
        return self.name


# Temporary runtime compatibility alias for existing migrations and integrations.
BusinessLocation = Branch


class Warehouse(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='warehouses')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    name = models.CharField(max_length=120)
    code = models.CharField(max_length=30)
    parent = models.ForeignKey('self', null=True, blank=True, on_delete=models.CASCADE, related_name='sub_warehouses')
    business_location = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.SET_NULL, related_name='warehouses')
    address = models.TextField(blank=True)
    city = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=60, blank=True)
    is_primary = models.BooleanField(default=False)
    shared_database = models.BooleanField(default=True, help_text='Operates on shared centralized database')
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ['name']
        constraints = [models.UniqueConstraint(fields=['organization', 'code'], name='unique_org_warehouse_code')]

    def clean(self):
        from django.core.exceptions import ValidationError
        if self.code and not re.fullmatch(r'[A-Za-z0-9_-]+', self.code):
            raise ValidationError({
                'code': 'Warehouse Code can contain only letters, numbers, hyphens and underscores.'
            })

    def __str__(self):
        if self.parent:
            return f'{self.name} ({self.code}) [Sub-warehouse of {self.parent.code}]'
        return f'{self.name} ({self.code})'

class StockTransfer(models.Model):
    """Transfer of stock between warehouses within the same organization."""
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='stock_transfers')
    business_location = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='stock_transfers')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    number = models.CharField(max_length=50, db_index=True)
    date = models.DateField()
    source_warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name='stock_transfers_out')
    source_warehouse_code = models.CharField(max_length=30, blank=True, default='')
    destination_warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT, related_name='stock_transfers_in')
    destination_warehouse_code = models.CharField(max_length=30, blank=True, default='')
    STATUS_CHOICES = [
        ('draft', 'Draft'),
        ('confirmed', 'Confirmed'),
        ('reversed', 'Reversed'),
    ]
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='draft', db_index=True)
    notes = models.TextField(blank=True, default='')

    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')

    confirmed_at = models.DateTimeField(null=True, blank=True)
    confirmed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')

    reversed_at = models.DateTimeField(null=True, blank=True)
    reversed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    reversal_reason = models.TextField(blank=True, default='')
    reversal_transfer = models.ForeignKey('self', null=True, blank=True, on_delete=models.SET_NULL, related_name='reversed_from')
    is_reversal = models.BooleanField(default=False)

    class Meta:
        ordering = ['-date', '-id']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'number'], name='unique_org_stock_transfer_number')
        ]

    def __str__(self):
        return f'{self.number} ({self.get_status_display()})'

    def delete(self, *args, **kwargs):
        with transaction.atomic():
            transfer = type(self).objects.select_for_update().get(pk=self.pk)
            if transfer.status != 'draft':
                raise ProtectedError("Only draft stock transfers can be deleted. Use Reverse Entry for confirmed transfers.", [transfer])
            if StockMovement.objects.filter(
                organization_id=transfer.organization_id,
                kind='transfer',
                reference=transfer.number,
            ).exists():
                raise ProtectedError("Stock transfers with posted movements cannot be deleted.", [transfer])
            return super(StockTransfer, transfer).delete(*args, **kwargs)


class StockTransferLine(models.Model):
    transfer = models.ForeignKey(StockTransfer, on_delete=models.CASCADE, related_name='lines')
    item = models.ForeignKey('Item', on_delete=models.PROTECT, related_name='stock_transfer_lines')
    item_name = models.CharField(max_length=150, blank=True, default='')
    item_sku = models.CharField(max_length=60, blank=True, default='')
    quantity = models.DecimalField(**QTY)
    unit = models.CharField(max_length=20, blank=True, default='nos')
    batch_number = models.CharField(max_length=60, blank=True, default='')
    serial_number = models.CharField(max_length=100, blank=True, default='')
    description = models.CharField(max_length=500, blank=True, default='')

    class Meta:
        ordering = ['id']

    def __str__(self):
        return f'{self.transfer.number} - {self.item_name} ({self.quantity})'


class PaymentTransaction(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='payment_transactions')
    gateway = models.CharField(max_length=40, default='upi')
    transaction_id = models.CharField(max_length=100, unique=True)
    invoice = models.ForeignKey(Invoice, null=True, blank=True, on_delete=models.SET_NULL, related_name='payment_txns')
    amount = models.DecimalField(**MONEY)
    fee = models.DecimalField(default=Decimal('0.00'), **MONEY)
    status = models.CharField(max_length=30, default='captured') 
    customer_email = models.CharField(max_length=120, blank=True)
    payment_link = models.URLField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

class FinancialAnomaly(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='financial_anomalies')
    TYPES = [
        ('duplicate_bill', 'Duplicate Bill Detected'),
        ('spending_spike', 'Unusual Spending Spike'),
        ('tax_mismatch', 'Tax Rate Mismatch'),
        ('round_amount', 'Unusual Round Amount'),
        ('unreconciled_lag', 'Old Unreconciled Transaction')
    ]
    title = models.CharField(max_length=200)
    anomaly_type = models.CharField(max_length=40, choices=TYPES)
    severity = models.CharField(max_length=20, default='medium')
    description = models.TextField()
    entity_type = models.CharField(max_length=40, blank=True)
    entity_id = models.PositiveIntegerField(null=True, blank=True)
    status = models.CharField(max_length=20, default='detected')
    detected_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-detected_at']

    def __str__(self):
        return f'[{self.severity.upper()}] {self.title}'

class BankFeedConnection(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='bank_feed_connections')
    bank_account = models.OneToOneField(BankAccount, on_delete=models.CASCADE, related_name='feed_connection')
    provider = models.CharField(max_length=50, default='setu_aa')
    provider_name = models.CharField(max_length=100, default='Open Banking Live Feed')
    status = models.CharField(max_length=30, default='connected')
    consent_id = models.CharField(max_length=100, blank=True)
    consent_expires_at = models.DateTimeField(null=True, blank=True)
    auto_sync = models.BooleanField(default=True)
    sync_frequency = models.CharField(max_length=30, default='hourly')
    account_mask = models.CharField(max_length=30, blank=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.provider} feed for {self.bank_account.name}'

class BankStatementBatch(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='bank_statement_batches')
    bank_account = models.ForeignKey(BankAccount, on_delete=models.CASCADE, related_name='statement_batches')
    batch_number = models.CharField(max_length=50, unique=True)
    filename = models.CharField(max_length=255)
    original_file = models.FileField(upload_to='bank_statements/%Y/%m/', blank=True)
    source = models.CharField(max_length=30, default='csv_import')
    imported_at = models.DateTimeField(auto_now_add=True)
    total_rows = models.PositiveIntegerField(default=0)
    imported_count = models.PositiveIntegerField(default=0)
    duplicate_count = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=30, default='completed')
    reconciled_count = models.PositiveIntegerField(default=0)
    statement_checksum = models.CharField(max_length=64, blank=True, default='', db_index=True)

    class Meta:
        ordering = ['-imported_at']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'bank_account', 'statement_checksum'],
                condition=~models.Q(statement_checksum=''),
                name='unique_org_bank_stmt_checksum'
            ),
        ]

    def __str__(self):
        return f'{self.batch_number} ({self.source}) - {self.imported_count} imported'

class BankRule(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='bank_rules')
    name = models.CharField(max_length=150)
    priority = models.PositiveSmallIntegerField(default=10)
    field = models.CharField(max_length=40, default='description')
    operator = models.CharField(max_length=20, default='contains')
    value = models.CharField(max_length=200)
    assign_account = models.ForeignKey(Account, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    assign_party_type = models.CharField(max_length=20, blank=True)
    assign_party_id = models.PositiveIntegerField(null=True, blank=True)
    assign_transaction_type = models.CharField(max_length=50, blank=True, default='')
    assign_payee = models.CharField(max_length=200, blank=True, default='')
    auto_reconcile = models.BooleanField(default=False)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def current_stock(self):
        return self.stock

    class Meta:
        ordering = ['priority', 'name']

    def __str__(self):
        return f'{self.name} ({self.field} {self.operator} "{self.value}")'

class BankReconciliation(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='bank_reconciliations')
    bank_account = models.ForeignKey(BankAccount, on_delete=models.CASCADE, related_name='reconciliations')
    reconciliation_number = models.CharField(max_length=50, unique=True)
    statement_date = models.DateField()
    statement_ending_balance = models.DecimalField(default=Decimal('0.00'), **MONEY)
    cleared_deposits = models.DecimalField(default=Decimal('0.00'), **MONEY)
    cleared_withdrawals = models.DecimalField(default=Decimal('0.00'), **MONEY)
    cleared_balance = models.DecimalField(default=Decimal('0.00'), **MONEY)
    book_balance = models.DecimalField(default=Decimal('0.00'), **MONEY)
    difference = models.DecimalField(default=Decimal('0.00'), **MONEY)
    cleared_count = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=30, default='completed')
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ['-statement_date', '-created_at']

    def __str__(self):
        return f'{self.reconciliation_number} - {self.bank_account.name} ({self.statement_date})'

class BankDeposit(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='bank_deposits')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    number = models.CharField(max_length=40, unique=True)
    bank_account = models.ForeignKey(BankAccount, on_delete=models.PROTECT, related_name='deposits')
    date = models.DateField()
    amount = models.DecimalField(**MONEY)
    deposit_type = models.CharField(max_length=40, default='cash_deposit')
    party_name = models.CharField(max_length=200, blank=True)
    offset_account = models.ForeignKey(Account, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    reference = models.CharField(max_length=100, blank=True)
    description = models.TextField(blank=True)
    location = models.CharField(max_length=100, default='HO Kottayam', blank=True)
    status = models.CharField(max_length=30, default='posted')
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ['-date', '-id']

    def __str__(self):
        return f'{self.number} (₹{self.amount}) -> {self.bank_account.name}'

class BankTransfer(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='bank_transfers')
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    number = models.CharField(max_length=40, unique=True)
    from_account = models.ForeignKey(BankAccount, on_delete=models.PROTECT, related_name='outgoing_transfers')
    to_account = models.ForeignKey(BankAccount, on_delete=models.PROTECT, related_name='incoming_transfers')
    date = models.DateField()
    amount = models.DecimalField(**MONEY)
    reference = models.CharField(max_length=100, blank=True)
    description = models.TextField(blank=True)
    notes = models.TextField(blank=True)
    status = models.CharField(max_length=30, default='completed')
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ['-date', '-id']

    def __str__(self):
        return f'{self.number} ({self.from_account.name} -> {self.to_account.name}: ₹{self.amount})'

class GSTRReturn(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='gstr_returns')
    registration = models.ForeignKey(
        'GSTRegistration', null=True, blank=True, on_delete=models.PROTECT, related_name='returns'
    )
    GSTR1, GSTR3B = 'GSTR1', 'GSTR3B'
    TYPES = [(GSTR1, 'GSTR-1 (Outward Supplies)'), (GSTR3B, 'GSTR-3B (Summary Return)')]

    return_type = models.CharField(max_length=15, choices=TYPES)
    financial_year = models.CharField(max_length=15, default='2026-27')
    tax_period = models.CharField(max_length=10, default='042026') 
    status = models.CharField(max_length=30, default='draft')
    approval_status = models.CharField(
        max_length=20,
        choices=[('not_required', 'Not required'), ('pending', 'Pending'), ('approved', 'Approved'), ('rejected', 'Rejected')],
        default='not_required',
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='approved_gst_returns'
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    data_hash = models.CharField(max_length=64, blank=True, default='')
    arn = models.CharField(max_length=40, blank=True)
    filed_at = models.DateTimeField(null=True, blank=True)
    taxable_value = models.DecimalField(default=Decimal('0.00'), **MONEY)
    cgst_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    sgst_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    igst_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    total_tax = models.DecimalField(default=Decimal('0.00'), **MONEY)
    payload_json = models.JSONField(default=dict, blank=True)
    response_json = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'registration', 'return_type', 'tax_period'],
                name='uniq_gst_return_registration_period',
            ),
        ]

    def __str__(self):
        return f'{self.return_type} ({self.tax_period}) - {self.status}'

class GSTRegistration(models.Model):
    REGULAR, COMPOSITION, ISD = 'regular', 'composition', 'isd'
    REGISTRATION_TYPES = [(REGULAR, 'Registered Business - Regular'), (COMPOSITION, 'Registered Business - Composition'), (ISD, 'Input Service Distributor (ISD)')]
    ACTIVE, SUSPENDED, CANCELLED, INACTIVE = 'active', 'suspended', 'cancelled', 'inactive'
    STATUS_CHOICES = [(ACTIVE, 'Active'), (SUSPENDED, 'Suspended'), (CANCELLED, 'Cancelled'), (INACTIVE, 'Inactive')]
    MONTHLY, QUARTERLY = 'monthly', 'quarterly'
    REPORTING_PERIODS = [(MONTHLY, 'Monthly'), (QUARTERLY, 'Quarterly')]

    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='gst_registrations')
    business_location = models.ForeignKey(
        Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='gst_registrations'
    )
    gstin = models.CharField(max_length=15)
    registration_type = models.CharField(max_length=20, choices=REGISTRATION_TYPES, default=REGULAR)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=ACTIVE)
    effective_from = models.DateField(null=True, blank=True)
    effective_to = models.DateField(null=True, blank=True)
    verification_status = models.CharField(max_length=20, choices=[('unverified', 'Unverified'), ('verified', 'Verified'), ('invalid', 'Invalid')], default='unverified')
    legal_name = models.CharField(max_length=200, blank=True, default='')
    trade_name = models.CharField(max_length=200, blank=True, default='')
    registered_on = models.DateField(null=True, blank=True)
    reverse_charge_enabled = models.BooleanField(default=False)
    import_export_enabled = models.BooleanField(default=False)
    customs_duty_account = models.ForeignKey(
        Account, null=True, blank=True, on_delete=models.PROTECT, related_name='gst_customs_registrations'
    )
    digital_services_enabled = models.BooleanField(default=False)
    active = models.BooleanField(default=True)
    filing_enabled = models.BooleanField(default=False)
    portal_username = models.CharField(max_length=120, blank=True, default='')
    filing_notes = models.TextField(blank=True, default='')
    reporting_period = models.CharField(max_length=10, choices=REPORTING_PERIODS, default=MONTHLY)
    first_return_period = models.CharField(max_length=7, blank=True, default='')
    filing_approval_enabled = models.BooleanField(default=False)
    approvers = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name='gst_filing_approvals')
    intra_state_tax_rate = models.CharField(max_length=80, blank=True, default='')
    inter_state_tax_rate = models.CharField(max_length=80, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['gstin', 'id']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'gstin'], name='uniq_org_gst_registration_gstin'),
            models.UniqueConstraint(
                fields=['organization', 'business_location'],
                condition=models.Q(business_location__isnull=False),
                name='uniq_org_gst_registration_location',
            ),
        ]

    def clean(self):
        from django.core.exceptions import ValidationError

        self.gstin = (self.gstin or '').strip().upper()
        from .services import map_gstin
        try:
            map_gstin(self.gstin)
        except Exception as exc:
            raise ValidationError({'gstin': 'Enter a GSTIN with a valid state code, PAN structure and check digit.'}) from exc
        if self.effective_from and self.effective_to and self.effective_to < self.effective_from:
            raise ValidationError({'effective_to': 'The end date cannot precede the start date.'})
        if self.business_location_id and self.business_location.organization_id != self.organization_id:
            raise ValidationError({'business_location': 'The location must belong to this organization.'})
        if self.customs_duty_account_id:
            account = self.customs_duty_account
            if account.organization_id != self.organization_id or account.account_type != Account.EXPENSE:
                raise ValidationError({'customs_duty_account': 'Select an expense account from this organization.'})
        if self.import_export_enabled and not self.customs_duty_account_id:
            raise ValidationError({'customs_duty_account': 'Select an expense account when import/export tracking is enabled.'})
        if self.first_return_period:
            if not re.fullmatch(r'\d{4}-(0[1-9]|1[0-2])', self.first_return_period):
                raise ValidationError({'first_return_period': 'Use the YYYY-MM format.'})
        if self.pk and self.approvers.count() > 5:
            raise ValidationError({'approvers': 'Select no more than five approvers.'})
        if self.pk and self.filing_approval_enabled and not self.approvers.exists():
            raise ValidationError({'approvers': 'Select at least one approver when filing approval is enabled.'})
        if self.pk:
            for approver in self.approvers.select_related('profile'):
                profile = getattr(approver, 'profile', None)
                if (
                    not profile
                    or profile.organization_id != self.organization_id
                    or profile.role not in (UserProfile.ADMIN, UserProfile.ACCOUNTANT)
                ):
                    raise ValidationError({'approvers': 'Approvers must be administrators or accountants in this organization.'})

    def __str__(self):
        return f'{self.gstin} ({self.organization.name})'

class GSTComplianceProviderConfiguration(models.Model):
    EINVOICE, EWAY_BILL = 'einvoice', 'eway_bill'
    SERVICES = [(EINVOICE, 'e-Invoice'), (EWAY_BILL, 'e-Way Bill')]
    SANDBOX, PRODUCTION = 'sandbox', 'production'
    ENVIRONMENTS = [(SANDBOX, 'Sandbox'), (PRODUCTION, 'Production')]
    TEST_STATUSES = [
        ('not_tested', 'Not tested'),
        ('passed', 'Passed'),
        ('failed', 'Failed'),
        ('unavailable', 'Unavailable'),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name='gst_compliance_provider_configs'
    )
    registration = models.ForeignKey(
        GSTRegistration, on_delete=models.CASCADE, related_name='compliance_provider_configs'
    )
    service = models.CharField(max_length=20, choices=SERVICES)
    provider = models.SlugField(max_length=60)
    environment = models.CharField(max_length=12, choices=ENVIRONMENTS, default=SANDBOX)
    credentials_ciphertext = models.TextField(blank=True, default='')
    enabled = models.BooleanField(default=False)
    test_status = models.CharField(max_length=16, choices=TEST_STATUSES, default='not_tested')
    last_tested_at = models.DateTimeField(null=True, blank=True)
    production_approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='approved_gst_compliance_configs',
    )
    production_approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['registration__gstin', 'service', 'provider', 'environment']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'registration', 'service', 'provider', 'environment'],
                name='uniq_gst_compliance_provider_config',
            ),
        ]

    def clean(self):
        from django.core.exceptions import ValidationError

        if self.registration_id and self.organization_id != self.registration.organization_id:
            raise ValidationError({'registration': 'The GST registration must belong to this organization.'})

    def __str__(self):
        return f'{self.registration.gstin} {self.service} via {self.provider} ({self.environment})'

class GSTAggregateTurnoverHistory(models.Model):
    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name='gst_aggregate_turnover_history'
    )
    pan = models.CharField(max_length=10)
    financial_year_start = models.PositiveSmallIntegerField()
    aggregate_turnover = models.DecimalField(max_digits=18, decimal_places=2)
    source_reference = models.CharField(max_length=255)
    entered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name='entered_gst_turnover_history',
    )
    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT,
        related_name='verified_gst_turnover_history',
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['pan', '-financial_year_start']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'pan', 'financial_year_start'],
                name='uniq_org_pan_turnover_fy',
            ),
            models.CheckConstraint(
                condition=models.Q(aggregate_turnover__gte=0),
                name='gst_turnover_nonnegative',
            ),
        ]

    def clean(self):
        from django.core.exceptions import ValidationError

        self.pan = (self.pan or '').strip().upper()
        if not re.fullmatch(r'[A-Z]{5}\d{4}[A-Z]', self.pan):
            raise ValidationError({'pan': 'Enter the PAN derived from the associated GST registration.'})
        if self.financial_year_start < 2017:
            raise ValidationError({'financial_year_start': 'GST turnover history cannot start before FY 2017-18.'})
        if self.verified_by_id and self.verified_by_id == self.entered_by_id:
            raise ValidationError({'verified_by': 'Turnover history must be verified by a different user.'})
        if bool(self.verified_by_id) != bool(self.verified_at):
            raise ValidationError({'verified_by': 'Verifier and verification timestamp must be set together.'})

class GSTRReturnApproval(models.Model):
    APPROVED, REJECTED = 'approved', 'rejected'
    DECISIONS = [(APPROVED, 'Approved'), (REJECTED, 'Rejected')]

    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='gst_return_approvals')
    registration = models.ForeignKey(GSTRegistration, on_delete=models.CASCADE, related_name='approval_history')
    gst_return = models.ForeignKey(GSTRReturn, on_delete=models.CASCADE, related_name='approval_history')
    approver = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    decision = models.CharField(max_length=12, choices=DECISIONS)
    note = models.CharField(max_length=500, blank=True, default='')
    payload_hash = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']

class Role(models.Model):
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='custom_roles')
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    is_system = models.BooleanField(default=False)
    api_only = models.BooleanField(default=False)
    is_accountant = models.BooleanField(default=False)
    permissions = models.JSONField(default=dict, blank=True)
    report_permissions = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        unique_together = [('organization', 'name')]

    def __str__(self):
        return self.name

class UserProfile(models.Model):
    ADMIN, ACCOUNTANT, AUDITOR, CASHIER, PORTAL = 'admin', 'accountant', 'auditor', 'cashier', 'portal'
    ROLES = [
        (ADMIN, 'Administrator (Full Access)'),
        (ACCOUNTANT, 'Standard Accountant'),
        (AUDITOR, 'Statutory Auditor (Read-Only)'),
        (CASHIER, 'Billing Operator & Cashier'),
        (PORTAL, 'Customer/Vendor Portal User'),
    ]

    STATUS_ACTIVE, STATUS_INVITED, STATUS_INACTIVE = 'active', 'invited', 'inactive'
    STATUS_CHOICES = [
        (STATUS_ACTIVE, 'Active'),
        (STATUS_INVITED, 'Invited'),
        (STATUS_INACTIVE, 'Inactive'),
    ]

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='profile')
    user_id_code = models.CharField(max_length=30, unique=True, null=True, blank=True, db_index=True, help_text='Permanent unique User ID (e.g. 148995452501000001)')
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='members')
    role = models.CharField(max_length=50, choices=ROLES, default=ADMIN)
    custom_role = models.ForeignKey(Role, null=True, blank=True, on_delete=models.SET_NULL, related_name='assigned_profiles')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_ACTIVE)
    assigned_customers = models.ManyToManyField('Customer', blank=True, related_name='assigned_staff_users')
    normalized_email = models.EmailField(blank=True, default='', db_index=True)
    phone = models.CharField(max_length=30, blank=True)
    mfa_enabled = models.BooleanField(default=True)
    mfa_secret = models.CharField(max_length=64, blank=True, default='')
    backup_codes = models.JSONField(default=list, blank=True)
    field_preferences = models.JSONField(default=dict, blank=True)
    personal_preferences = models.JSONField(default=dict, blank=True)
    last_active_ip = models.CharField(max_length=50, blank=True)
    is_locked = models.BooleanField(default=False)
    is_email_verified = models.BooleanField(default=False)
    is_mobile_verified = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def personal_field_preferences(self):
        if self.field_preferences:
            return self.field_preferences
        return self.personal_preferences or {}

    @personal_field_preferences.setter
    def personal_field_preferences(self, value):
        self.field_preferences = value or {}
        self.personal_preferences = value or {}

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['normalized_email'], condition=~models.Q(normalized_email=''), name='unique_user_normalized_email')
        ]

    def clean(self):
        super().clean()
        if self.user and self.user.email:
            self.normalized_email = self.user.email.strip().lower()
        elif self.normalized_email:
            self.normalized_email = self.normalized_email.strip().lower()
        if self.normalized_email:
            qs = UserProfile.objects.filter(normalized_email=self.normalized_email)
            if self.pk:
                qs = qs.exclude(pk=self.pk)
            if qs.exists():
                from django.core.exceptions import ValidationError
                raise ValidationError({"normalized_email": "An account with this email address already exists. Please log in instead."})

    def save(self, *args, **kwargs):
        if not self.user_id_code:
            self.user_id_code = generate_unique_user_id()
        if self.user and self.user.email:
            self.normalized_email = self.user.email.strip().lower()
        elif self.normalized_email:
            self.normalized_email = self.normalized_email.strip().lower()
        super().save(*args, **kwargs)

    def get_role_display(self):
        if self.custom_role:
            return self.custom_role.name
        role_map = dict(self.ROLES)
        return role_map.get(self.role, self.role.title() if self.role else 'Administrator')

    def __str__(self):
        r_name = self.custom_role.name if self.custom_role else self.role
        return f'{self.user.username} ({r_name})'

class OTPVerification(models.Model):
    PURPOSE_SIGNUP = 'signup'
    PURPOSE_FORGOT_PASSWORD = 'forgot_password'
    PURPOSE_CHANGE_EMAIL = 'change_email'
    PURPOSE_CHANGE_MOBILE = 'change_mobile'
    PURPOSE_VERIFY_MOBILE = 'verify_mobile'

    PURPOSE_CHOICES = [
        (PURPOSE_SIGNUP, 'Signup Verification'),
        (PURPOSE_FORGOT_PASSWORD, 'Forgot Password'),
        (PURPOSE_CHANGE_EMAIL, 'Change Email'),
        (PURPOSE_CHANGE_MOBILE, 'Change Mobile Number'),
        (PURPOSE_VERIFY_MOBILE, 'Verify Mobile Number'),
    ]

    TARGET_EMAIL = 'email'
    TARGET_MOBILE = 'mobile'
    TARGET_CHOICES = [
        (TARGET_EMAIL, 'Email'),
        (TARGET_MOBILE, 'Mobile Number'),
    ]

    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE, related_name='otp_verifications')
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='otp_verifications')
    target_type = models.CharField(max_length=10, choices=TARGET_CHOICES, default=TARGET_EMAIL, db_index=True)
    target_value = models.CharField(max_length=254, db_index=True)
    purpose = models.CharField(max_length=32, choices=PURPOSE_CHOICES, db_index=True)
    hashed_otp = models.CharField(max_length=255)
    token = models.CharField(max_length=64, blank=True, default='', db_index=True)
    expires_at = models.DateTimeField(db_index=True)
    is_verified = models.BooleanField(default=False, db_index=True)
    is_consumed = models.BooleanField(default=False, db_index=True)
    failed_attempts = models.IntegerField(default=0)
    metadata = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    last_sent_at = models.DateTimeField(auto_now=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['target_value', 'purpose', 'is_consumed', 'is_verified']),
            models.Index(fields=['created_at']),
        ]

    def __str__(self):
        return f"OTP({self.purpose}, {self.target_type}:{self.target_value}, verified={self.is_verified})"

class OrganizationMembership(models.Model):
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, db_index=True)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='user_memberships')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='memberships')
    role = models.CharField(max_length=30, choices=UserProfile.ROLES, default='admin')
    custom_role = models.ForeignKey(Role, null=True, blank=True, on_delete=models.SET_NULL, related_name='organization_memberships')
    permissions = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=20, choices=[('active', 'Active'), ('inactive', 'Inactive')], default='active')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        unique_together = [('user', 'organization')]

    def __str__(self):
        return f'{self.user.username} @ {self.organization.name} ({self.role})'

class UserReportFavorite(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='report_favorites')
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='report_favorites')
    report_key = models.CharField(max_length=80)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'organization', 'report_key'],
                name='uniq_user_org_report_fav',
            ),
        ]

    def __str__(self):
        return f'{self.user.username} @ {self.organization.name}: {self.report_key}'


class UserReportVisit(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='report_visits',
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name='report_visits',
    )
    report_key = models.CharField(max_length=80)
    visited_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ['-visited_at']
        indexes = [
            models.Index(fields=['user', 'organization', 'report_key', '-visited_at']),
        ]

    def __str__(self):
        return f'{self.user.username} visited {self.report_key} at {self.visited_at}'


class UserInvitation(models.Model):
    uuid = models.UUIDField(default=uuid.uuid4, editable=False, null=True, db_index=True)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='user_invitations')
    email = models.EmailField()
    name = models.CharField(max_length=120, blank=True)
    role = models.ForeignKey(Role, null=True, blank=True, on_delete=models.SET_NULL, related_name='invitations')
    role_name = models.CharField(max_length=100, blank=True)
    is_accountant = models.BooleanField(default=False)
    token = models.CharField(max_length=64, unique=True)
    status = models.CharField(max_length=20, default='invited', choices=[
        ('invited', 'Invited'),
        ('active', 'Active'),
        ('inactive', 'Inactive'),
        ('expired', 'Expired'),
        ('revoked', 'Revoked'),
    ])
    invited_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='sent_invitations')
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.email} ({self.role_name or 'Invited'})"

class CurrencySetting(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='currency_settings')
    code = models.CharField(max_length=10)
    name = models.CharField(max_length=100)
    symbol = models.CharField(max_length=10)
    exchange_rate = models.DecimalField(max_digits=12, decimal_places=4, default=Decimal('1.0000'))
    is_base = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['code']
        unique_together = [('organization', 'code')]

    def __str__(self):
        return f"{self.code} ({self.symbol})"

class PaymentTermSetting(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='payment_term_settings')
    name = models.CharField(max_length=100)
    days = models.PositiveIntegerField(default=0)
    is_default = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['days', 'name']

    def __str__(self):
        return f"{self.name} ({self.days} days)"

class SecurityBackupRecord(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='security_backups')
    snapshot_id = models.CharField(max_length=60, unique=True)
    filename = models.CharField(max_length=255)
    file_size_bytes = models.PositiveIntegerField(default=0)
    checksum_sha256 = models.CharField(max_length=64)
    backup_type = models.CharField(max_length=30, default='snapshot')
    status = models.CharField(max_length=30, default='verified')
    record_counts = models.JSONField(default=dict, blank=True)
    disaster_recovery_test_passed = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'Backup {self.snapshot_id} ({self.status})'

class BackgroundTask(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='background_tasks')
    task_id = models.CharField(max_length=50, unique=True)
    task_type = models.CharField(max_length=50)
    status = models.CharField(max_length=30, default='completed')
    progress = models.PositiveSmallIntegerField(default=100)
    summary = models.CharField(max_length=255, blank=True)
    details = models.JSONField(default=dict, blank=True)
    error_message = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'Task {self.task_id} ({self.task_type}: {self.status})'

class CustomerPortalAccess(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='customer_portal_accesses')
    token = models.CharField(max_length=64, unique=True)
    customer = models.OneToOneField(Customer, on_delete=models.CASCADE, related_name='portal_access')
    portal_username = models.CharField(max_length=100, blank=True)
    is_active = models.BooleanField(default=True)
    allow_online_payment = models.BooleanField(default=True)
    allow_estimate_approval = models.BooleanField(default=True)
    allow_statement_download = models.BooleanField(default=True)
    last_login_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'Portal for {self.customer.name}'

class VendorPortalAccess(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='vendor_portal_accesses')
    token = models.CharField(max_length=64, unique=True)
    vendor = models.OneToOneField(Vendor, on_delete=models.CASCADE, related_name='portal_access')
    is_active = models.BooleanField(default=True)
    allow_bill_upload = models.BooleanField(default=True)
    last_login_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'Portal for {self.vendor.name}'

class Notification(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='notifications')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, null=True, blank=True, related_name='notifications')
    title = models.CharField(max_length=200)
    message = models.TextField()
    category = models.CharField(max_length=30, default='system')
    link = models.CharField(max_length=200, blank=True)
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.title} ({self.category})'

class TenantSubscription(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='subscriptions')
    FREE, PROFESSIONAL, PREMIUM = 'free', 'professional', 'premium'
    STARTER, GROWTH, ENTERPRISE = 'starter', 'growth', 'enterprise'
    TIERS = [
        (FREE, 'Free Plan'),
        (PROFESSIONAL, 'Professional Plan'),
        (PREMIUM, 'Premium Plan'),
        (STARTER, 'Starter Plan (Legacy)'),
        (GROWTH, 'Growth Plan (Legacy)'),
        (ENTERPRISE, 'Enterprise Scale Plan (Legacy)'),
    ]

    tier = models.CharField(max_length=30, choices=TIERS, default=FREE)
    billing_cycle = models.CharField(max_length=20, default='annual')
    status = models.CharField(max_length=20, default='active')
    invoice_limit = models.PositiveIntegerField(default=100)
    record_limit = models.PositiveIntegerField(default=100)
    user_seat_limit = models.PositiveIntegerField(default=1)
    storage_limit_mb = models.PositiveIntegerField(default=500)
    purchased_books_users = models.PositiveIntegerField(default=0)
    purchased_addons = models.JSONField(default=dict, blank=True)
    is_trial = models.BooleanField(default=False)
    trial_ends_at = models.DateField(null=True, blank=True)
    period_start = models.DateField(null=True, blank=True)
    period_end = models.DateField(null=True, blank=True)
    auto_renew = models.BooleanField(default=False)
    payment_method = models.CharField(max_length=50, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def total_allowed_users(self):
        return self.user_seat_limit + self.purchased_books_users

    @property
    def plan_tier(self):
        return self.tier

    @property
    def current_period_end(self):
        return self.period_end

    @property
    def max_users(self):
        return self.total_allowed_users

    def __str__(self):
        return f'{self.tier} ({self.status})'

class SubscriptionInvoice(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='subscription_invoices')
    invoice_no = models.CharField(max_length=60)
    date = models.DateField(default=timezone.localdate)
    description = models.CharField(max_length=255)
    amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'))
    status = models.CharField(max_length=30, default='Pending')
    payment_method = models.CharField(max_length=50, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-date', '-id']

    def __str__(self):
        return f'{self.invoice_no} - {self.description}'

class DeveloperApiKey(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='developer_api_keys')
    name = models.CharField(max_length=100)
    key_prefix = models.CharField(max_length=16, default='sk_live_')
    masked_key = models.CharField(max_length=40)
    key_hash = models.CharField(max_length=64, unique=True)
    scopes = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)
    last_used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.name} ({self.masked_key})'

class WebhookSubscription(models.Model):
    organization = models.ForeignKey(Organization, null=True, blank=True, on_delete=models.CASCADE, related_name='webhook_subscriptions')
    endpoint_url = models.URLField()
    secret = models.CharField(max_length=64)
    events = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)
    last_delivery_at = models.DateTimeField(null=True, blank=True)
    last_status_code = models.PositiveSmallIntegerField(default=200)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.endpoint_url}'


# ==============================================================================
# DIGITAL PERSONAL DATA PROTECTION (DPDP ACT 2023 / RULES 2025) GOVERNANCE
# ==============================================================================

class DPDPConsentRecord(models.Model):
    """
    DPDP Act 2023 Section 6 - Records explicit consent from Data Principals
    (Customers, Vendors, Employees, Contacts) with purpose limitation.
    """
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='dpdp_consents')
    data_principal_name = models.CharField(max_length=200)
    data_principal_email = models.CharField(max_length=200, blank=True)
    data_principal_phone = models.CharField(max_length=50, blank=True)
    purpose = models.CharField(max_length=100, default='INVOICING_AND_ACCOUNTING')
    consent_type = models.CharField(max_length=50, default='EXPLICIT')
    notice_version = models.CharField(max_length=50, default='v1.0')
    status = models.CharField(max_length=20, default='ACTIVE', choices=[
        ('ACTIVE', 'Active'),
        ('WITHDRAWN', 'Withdrawn'),
        ('EXPIRED', 'Expired'),
    ])
    ip_address = models.CharField(max_length=50, blank=True)
    user_agent = models.TextField(blank=True)
    granted_at = models.DateTimeField(auto_now_add=True)
    withdrawn_at = models.DateTimeField(null=True, blank=True)
    withdrawal_reason = models.TextField(blank=True)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ['-granted_at']

    def __str__(self):
        return f'{self.data_principal_name} - {self.purpose} ({self.status})'


class DPDPDataSubjectRequest(models.Model):
    """
    DPDP Act 2023 Sections 11, 12, 13, 14 - Data Principal Rights:
    Access, Correction, Erasure, Grievance Redressal, Nomination.
    Includes statutory retention hold safeguards (Companies Act / GST Act 8-year mandatory retention).
    """
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='dpdp_dsr_requests')
    request_number = models.CharField(max_length=50, unique=True)
    data_principal_name = models.CharField(max_length=200)
    data_principal_email = models.CharField(max_length=200, blank=True)
    data_principal_phone = models.CharField(max_length=50, blank=True)
    request_type = models.CharField(max_length=50, choices=[
        ('ACCESS', 'Right to Access Personal Data'),
        ('CORRECTION', 'Right to Correction / Updating'),
        ('ERASURE', 'Right to Erasure / Deletion'),
        ('GRIEVANCE', 'Grievance Redressal'),
        ('NOMINATION', 'Right to Nominate'),
    ])
    status = models.CharField(max_length=30, default='RECEIVED', choices=[
        ('RECEIVED', 'Received'),
        ('IN_REVIEW', 'In Review'),
        ('COMPLETED', 'Completed'),
        ('REJECTED', 'Rejected'),
        ('STATUTORY_HOLD', 'Statutory Retention Hold'),
    ])
    details = models.TextField()
    statutory_hold = models.BooleanField(default=False)
    statutory_hold_reason = models.TextField(blank=True)
    response_notes = models.TextField(blank=True)
    resolution_date = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.request_number} ({self.request_type}) - {self.status}'


class DPDPBreachIncident(models.Model):
    """
    DPDP Act 2023 Section 8(6) & CERT-In Mandatory Reporting:
    Personal data breach register with prompt incident notification to DPBI and CERT-In.
    """
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='dpdp_breaches')
    incident_id = models.CharField(max_length=60, unique=True)
    incident_type = models.CharField(max_length=50, choices=[
        ('UNAUTHORIZED_ACCESS', 'Unauthorized Access'),
        ('DATA_LEAK', 'Data Leak'),
        ('RANSOMWARE', 'Ransomware / Malware'),
        ('ACCIDENTAL_EXPOSURE', 'Accidental Exposure'),
        ('CREDENTIAL_COMPROMISE', 'Credential Compromise'),
    ])
    severity = models.CharField(max_length=20, default='MEDIUM', choices=[
        ('LOW', 'Low'),
        ('MEDIUM', 'Medium'),
        ('HIGH', 'High'),
        ('CRITICAL', 'Critical'),
    ])
    affected_records_count = models.PositiveIntegerField(default=0)
    affected_data_principals = models.TextField(blank=True)
    description = models.TextField()
    root_cause = models.TextField(blank=True)
    remediation_steps = models.TextField(blank=True)
    cert_in_notified = models.BooleanField(default=False)
    cert_in_notified_at = models.DateTimeField(null=True, blank=True)
    dpbi_notified = models.BooleanField(default=False)
    dpbi_notified_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=30, default='OPEN', choices=[
        ('OPEN', 'Open'),
        ('INVESTIGATING', 'Investigating'),
        ('CONTAINED', 'Contained'),
        ('RESOLVED', 'Resolved'),
    ])
    detected_at = models.DateTimeField()
    reported_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-reported_at']

    def __str__(self):
        return f'{self.incident_id} ({self.severity}) - {self.status}'


class DPDPDataProcessor(models.Model):
    """
    DPDP Act 2023 Section 8(2) - Third-Party Data Processor Register:
    Tracking data processing agreements (DPA), technical safeguards, and vendor compliance.
    """
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='dpdp_processors')
    vendor_name = models.CharField(max_length=200)
    service_type = models.CharField(max_length=100)
    contact_email = models.CharField(max_length=200, blank=True)
    data_shared_categories = models.TextField(blank=True)
    dpa_signed = models.BooleanField(default=True)
    dpa_date = models.DateField(null=True, blank=True)
    security_safeguards = models.TextField(blank=True)
    country = models.CharField(max_length=100, default='India')
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['vendor_name']

    def __str__(self):
        return f'{self.vendor_name} ({self.service_type})'


class Salesperson(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='salespersons')
    name = models.CharField(max_length=150)
    email = models.EmailField(blank=True, default='')
    phone = models.CharField(max_length=40, blank=True, default='')
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        unique_together = ('organization', 'name')

    def __str__(self):
        return self.name


class DocumentNumberPreference(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='doc_number_preferences')
    document_type = models.CharField(max_length=50)  # quotes, sales_orders, invoices, recurring_invoices, retainer_invoices, bills, purchase_orders
    location = models.CharField(max_length=120, default='HO Kottayam', blank=True)
    transaction_series = models.CharField(max_length=120, default='Default Transaction Series', blank=True)
    auto_generate = models.BooleanField(default=True)
    prefix = models.CharField(max_length=100, blank=True, default='')
    next_number = models.PositiveIntegerField(default=1)
    restart_yearly = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ('organization', 'document_type', 'transaction_series')

    def __str__(self):
        return f'{self.document_type} - {self.transaction_series} ({self.prefix}{self.next_number})'


class TransactionSeries(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='transaction_series_groups')
    name = models.CharField(max_length=120)
    branch = models.CharField(max_length=120, blank=True, default='')
    location = models.CharField(max_length=120, blank=True, default='')
    business_location = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.SET_NULL, related_name='transaction_series_groups')
    is_default = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-is_default', 'name']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'name'], name='uniq_org_transaction_series_name'),
        ]

    def __str__(self):
        return f"{self.organization.name} - {self.name}"


class DocumentNumberSeries(models.Model):
    CUSTOMER_TYPES = [('', 'Any'), ('b2b', 'B2B'), ('b2c', 'B2C')]

    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='document_number_series')
    series_group = models.ForeignKey('TransactionSeries', null=True, blank=True, on_delete=models.CASCADE, related_name='number_series_items')
    name = models.CharField(max_length=120)
    document_type = models.CharField(max_length=50)
    customer_type = models.CharField(max_length=10, choices=CUSTOMER_TYPES, blank=True, default='')
    branch = models.CharField(max_length=120, blank=True, default='')
    location = models.CharField(max_length=120, blank=True, default='')
    business_location = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.PROTECT, related_name='document_number_series')
    gstin = models.CharField(max_length=15, blank=True, default='')
    prefix = models.CharField(max_length=100, blank=True, default='')
    b2b_prefix = models.CharField(max_length=20, blank=True, default='D')
    b2c_prefix = models.CharField(max_length=20, blank=True, default='C')
    separator = models.CharField(max_length=5, default='/')
    format_pattern = models.CharField(max_length=160, blank=True, default='')
    starting_number = models.PositiveIntegerField(default=1)
    next_number = models.PositiveIntegerField(default=1)
    padding = models.PositiveSmallIntegerField(default=5)
    financial_year = models.CharField(max_length=10, blank=True, default='')
    reset_annually = models.BooleanField(default=True)
    active = models.BooleanField(default=True)
    gst_compliant = models.BooleanField(default=False)
    allow_manual_selection = models.BooleanField(default=False)
    is_default = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['document_type', 'name']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'document_type', 'name'], name='uniq_doc_num_series_name'),
            models.UniqueConstraint(
                fields=['organization'],
                condition=models.Q(document_type='retainer_invoices', is_default=True),
                name='uniq_org_default_retainer_number_series',
            ),
        ]

    def __str__(self):
        return f'{self.document_type} - {self.name}'


class DocumentNumberSeriesCounter(models.Model):
    series = models.ForeignKey(DocumentNumberSeries, on_delete=models.PROTECT, related_name='counters')
    financial_year = models.CharField(max_length=10, default='*')
    branch_prefix = models.CharField(max_length=120, blank=True, default='')
    customer_type_prefix = models.CharField(max_length=20, blank=True, default='')
    next_number = models.PositiveIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['series', 'financial_year', 'branch_prefix', 'customer_type_prefix'],
                name='uniq_doc_num_series_counter_scope_fy',
            ),
        ]


class DocumentNumberAllocation(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='document_number_allocations')
    series = models.ForeignKey(DocumentNumberSeries, on_delete=models.PROTECT, related_name='allocations')
    document_type = models.CharField(max_length=50)
    number = models.CharField(max_length=60)
    financial_year = models.CharField(max_length=10, blank=True, default='')
    branch = models.CharField(max_length=120, blank=True, default='')
    location = models.CharField(max_length=120, blank=True, default='')
    gstin = models.CharField(max_length=15, blank=True, default='')
    customer_type = models.CharField(max_length=10, blank=True, default='')
    allocated_at = models.DateTimeField(auto_now_add=True)
    cancelled = models.BooleanField(default=False)

    class Meta:
        ordering = ['document_type', 'financial_year', 'number']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'document_type', 'number'], name='uniq_doc_num_allocation'),
        ]


class DirectTaxRuleSet(models.Model):
    STATUS_PENDING = 'pending_ca_review'
    STATUS_APPROVED = 'approved'
    STATUS_REJECTED = 'rejected'
    STATUS_SUPERSEDED = 'superseded'
    STATUS_CHOICES = [
        (STATUS_PENDING, 'Pending CA review'),
        (STATUS_APPROVED, 'Approved'),
        (STATUS_REJECTED, 'Rejected'),
        (STATUS_SUPERSEDED, 'Superseded'),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name='direct_tax_rule_sets'
    )
    version = models.PositiveIntegerField()
    title = models.CharField(max_length=160)
    legal_framework = models.CharField(max_length=160, blank=True, default='')
    effective_from = models.DateField(null=True, blank=True)
    effective_to = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default=STATUS_PENDING)
    source_references = models.JSONField(default=list, blank=True)
    review_notes = models.TextField(blank=True, default='')
    automatic_posting_enabled = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='created_direct_tax_rule_sets',
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='approved_direct_tax_rule_sets',
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-version']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'version'],
                name='uniq_org_direct_tax_rule_set_version',
            ),
        ]

    def __str__(self):
        return f'{self.organization} — direct tax rules v{self.version} ({self.status})'


class DirectTaxRule(models.Model):
    TAX_TYPES = [('tds', 'TDS'), ('tcs', 'TCS')]
    VERIFICATION_STATUSES = [
        ('pending', 'Pending verification'),
        ('verified', 'Verified'),
        ('obsolete', 'Obsolete'),
    ]

    rule_set = models.ForeignKey(
        DirectTaxRuleSet, on_delete=models.CASCADE, related_name='rules'
    )
    tax_type = models.CharField(max_length=3, choices=TAX_TYPES)
    section = models.CharField(max_length=50)
    name = models.CharField(max_length=180)
    rate_label = models.CharField(max_length=100, blank=True, default='')
    rates = models.JSONField(default=list, blank=True)
    thresholds = models.JSONField(default=list, blank=True)
    conditions = models.JSONField(default=dict, blank=True)
    taxable_base = models.JSONField(default=dict, blank=True)
    effective_from = models.DateField(null=True, blank=True)
    effective_to = models.DateField(null=True, blank=True)
    verification_status = models.CharField(
        max_length=16, choices=VERIFICATION_STATUSES, default='pending'
    )
    source_references = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['tax_type', 'section']
        constraints = [
            models.UniqueConstraint(
                fields=['rule_set', 'tax_type', 'section'],
                name='uniq_direct_tax_rule_section_per_version',
            ),
        ]

    def __str__(self):
        return f'{self.tax_type.upper()} {self.section} ({self.rule_set})'


class IdempotencyRecord(models.Model):
    STATUS_CHOICES = [
        ('processing', 'Processing'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='idempotency_records')
    operation_type = models.CharField(max_length=80, db_index=True)
    idempotency_key = models.CharField(max_length=255, db_index=True)
    request_hash = models.CharField(max_length=64, blank=True, default='')
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='processing', db_index=True)
    response_data = models.JSONField(default=dict, blank=True)
    resource_type = models.CharField(max_length=80, blank=True, default='')
    resource_id = models.CharField(max_length=100, blank=True, default='')
    error_message = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)
    expires_at = models.DateTimeField(null=True, blank=True, db_index=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'operation_type', 'idempotency_key'],
                name='unique_org_op_idempotency_key'
            ),
        ]
        indexes = [
            models.Index(fields=['organization', 'operation_type', 'idempotency_key']),
            models.Index(fields=['status', 'created_at']),
            models.Index(fields=['expires_at']),
        ]

    def __str__(self):
        return f"{self.operation_type}:{self.idempotency_key} ({self.status})"


class CommunicationEvent(models.Model):
    CHANNEL_CHOICES = [('email', 'Email'), ('sms', 'SMS'), ('scheduled_email', 'Scheduled Email')]
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('sending', 'Sending'),
        ('sent', 'Accepted by provider'),
        ('unknown', 'Delivery status unknown'),
        ('delivered', 'Delivered'),
        ('failed', 'Failed'),
        ('cancelled', 'Cancelled'),
    ]

    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='communication_events')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    channel = models.CharField(max_length=30, choices=CHANNEL_CHOICES, db_index=True)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='pending', db_index=True)
    resource_type = models.CharField(max_length=80, db_index=True)
    resource_id = models.PositiveIntegerField(db_index=True)
    recipients = models.JSONField(default=dict, blank=True)
    subject = models.CharField(max_length=240, blank=True, default='')
    body = models.TextField(blank=True, default='')
    attachments = models.JSONField(default=list, blank=True)
    scheduled_at = models.DateTimeField(null=True, blank=True, db_index=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    timezone_name = models.CharField(max_length=80, blank=True, default='')
    idempotency_key = models.CharField(max_length=255, blank=True, default='', db_index=True)
    provider_message_id = models.CharField(max_length=255, blank=True, default='')
    error_message = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'idempotency_key'], condition=~models.Q(idempotency_key=''), name='unique_org_communication_idempotency'),
        ]


class ProcessingJob(models.Model):
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('processing', 'Processing'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
        ('retry_scheduled', 'Retry Scheduled'),
        ('cancelled', 'Cancelled'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='processing_jobs')
    operation_type = models.CharField(max_length=80, db_index=True)
    resource_type = models.CharField(max_length=80, blank=True, default='')
    resource_id = models.CharField(max_length=100, blank=True, default='')
    idempotency_key = models.CharField(max_length=255, blank=True, default='', db_index=True)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='pending', db_index=True)
    worker_id = models.CharField(max_length=100, blank=True, default='')
    attempt_count = models.PositiveIntegerField(default=0)
    max_retries = models.PositiveIntegerField(default=3)
    available_at = models.DateTimeField(default=timezone.now, db_index=True)
    started_at = models.DateTimeField(null=True, blank=True)
    lease_expires_at = models.DateTimeField(null=True, blank=True, db_index=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    last_error = models.TextField(blank=True, default='')
    payload = models.JSONField(default=dict, blank=True)
    result = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['available_at', 'created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'operation_type', 'idempotency_key'],
                condition=~models.Q(idempotency_key=''),
                name='unique_org_op_job_idempotency'
            ),
        ]
        indexes = [
            models.Index(fields=['status', 'available_at', 'lease_expires_at']),
            models.Index(fields=['organization', 'operation_type', 'status']),
        ]

    def __str__(self):
        return f"Job {self.operation_type}:{self.id} ({self.status})"


class PostingOutbox(models.Model):
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('processing', 'Processing'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
        ('manual_review', 'Manual Review'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='posting_outbox_entries')
    posting_batch_id = models.CharField(max_length=100, blank=True, default='')
    source_transaction_type = models.CharField(max_length=60, db_index=True)
    source_transaction_id = models.CharField(max_length=100, db_index=True)
    idempotency_key = models.CharField(max_length=255, blank=True, default='', db_index=True)
    payload_hash = models.CharField(max_length=64, blank=True, default='')
    payload = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='pending', db_index=True)
    attempt_count = models.PositiveIntegerField(default=0)
    max_attempts = models.PositiveIntegerField(default=5)
    next_retry_at = models.DateTimeField(null=True, blank=True, db_index=True)
    external_reference = models.CharField(max_length=255, blank=True, default='')
    last_error = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'source_transaction_type', 'source_transaction_id'],
                name='unique_org_source_txn_posting'
            ),
        ]
        indexes = [
            models.Index(fields=['status', 'next_retry_at']),
            models.Index(fields=['organization', 'status']),
        ]

    def __str__(self):
        return f"PostingOutbox {self.source_transaction_type}:{self.source_transaction_id} ({self.status})"


class FixedAsset(models.Model):
    DEPRECIATION_METHODS = [('straight_line', 'Straight Line'), ('reducing_balance', 'Reducing Balance')]
    STATUSES = [('active', 'Active'), ('disposed', 'Disposed'), ('inactive', 'Inactive')]
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='fixed_assets')
    name = models.CharField(max_length=150)
    code = models.CharField(max_length=60)
    category = models.CharField(max_length=100)
    purchase_date = models.DateField()
    purchase_cost = models.DecimalField(**MONEY)
    residual_value = models.DecimalField(default=Decimal('0.00'), **MONEY)
    useful_life_months = models.PositiveIntegerField(default=12)
    depreciation_method = models.CharField(max_length=30, choices=DEPRECIATION_METHODS, default='straight_line')
    depreciation_frequency = models.CharField(max_length=20, default='monthly')
    accumulated_depreciation = models.DecimalField(default=Decimal('0.00'), **MONEY)
    book_value = models.DecimalField(**MONEY)
    status = models.CharField(max_length=20, choices=STATUSES, default='active')
    disposal_date = models.DateField(null=True, blank=True)
    disposal_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    disposal_details = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']
        constraints = [models.UniqueConstraint(fields=['organization', 'code'], name='uniq_org_fixed_asset_code')]

    def __str__(self):
        return f"{self.code} - {self.name}"


class DepreciationEntry(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='depreciation_entries')
    asset = models.ForeignKey(FixedAsset, on_delete=models.PROTECT, related_name='depreciation_entries')
    period_date = models.DateField()
    amount = models.DecimalField(**MONEY)
    journal = models.ForeignKey(Journal, null=True, blank=True, on_delete=models.PROTECT, related_name='depreciation_entries')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-period_date', '-id']
        constraints = [models.UniqueConstraint(fields=['organization', 'asset', 'period_date'], name='uniq_org_asset_depreciation_period')]


class Budget(models.Model):
    PERIODS = [('monthly', 'Monthly'), ('quarterly', 'Quarterly'), ('half_yearly', 'Half-yearly'), ('annual', 'Yearly')]
    APPROVAL_STATUSES = [('draft', 'Draft'), ('submitted', 'Submitted'), ('approved', 'Approved'), ('rejected', 'Rejected')]
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='budgets')
    name = models.CharField(max_length=150)
    financial_year = models.CharField(max_length=30)
    period = models.CharField(max_length=20, choices=PERIODS)
    period_start = models.DateField()
    account = models.ForeignKey(Account, null=True, blank=True, on_delete=models.PROTECT, related_name='budgets')
    account_ids = models.JSONField(default=list, blank=True)
    business_location = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.SET_NULL, related_name='budgets')
    project = models.ForeignKey(Project, null=True, blank=True, on_delete=models.PROTECT, related_name='budgets')
    budget_amount = models.DecimalField(**MONEY)
    actual_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    revision = models.PositiveIntegerField(default=1)
    approval_status = models.CharField(max_length=20, choices=APPROVAL_STATUSES, default='draft')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-period_start', 'name']


class RecurringBill(models.Model):
    FREQUENCIES = [('weekly', 'Weekly'), ('monthly', 'Monthly'), ('quarterly', 'Quarterly'), ('yearly', 'Yearly')]
    STATUSES = [('active', 'Active'), ('paused', 'Paused'), ('expired', 'Expired'), ('cancelled', 'Cancelled')]
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='recurring_bills')
    vendor = models.ForeignKey(Vendor, on_delete=models.PROTECT, related_name='recurring_bills')
    profile_name = models.CharField(max_length=150)
    template = models.JSONField(default=dict, blank=True)
    frequency = models.CharField(max_length=20, choices=FREQUENCIES, default='monthly')
    repeat_every = models.PositiveIntegerField(default=1)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    next_date = models.DateField()
    auto_generate = models.BooleanField(default=True)
    status = models.CharField(max_length=20, choices=STATUSES, default='active')
    amount = models.DecimalField(**MONEY)
    tax_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    lines_data = models.JSONField(default=list, blank=True)
    last_generated_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-next_date', 'profile_name']


class RecurringExpense(models.Model):
    FREQUENCIES = [('weekly', 'Weekly'), ('monthly', 'Monthly'), ('quarterly', 'Quarterly'), ('yearly', 'Yearly')]
    STATUSES = [('active', 'Active'), ('paused', 'Paused'), ('expired', 'Expired'), ('cancelled', 'Cancelled')]
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='recurring_expenses')
    vendor = models.ForeignKey(Vendor, null=True, blank=True, on_delete=models.PROTECT, related_name='recurring_expenses')
    expense_account = models.ForeignKey(Account, on_delete=models.PROTECT, related_name='recurring_expenses')
    profile_name = models.CharField(max_length=150)
    category = models.CharField(max_length=100, blank=True, default='')
    description = models.TextField(blank=True, default='')
    amount = models.DecimalField(**MONEY)
    tax_amount = models.DecimalField(default=Decimal('0.00'), **MONEY)
    frequency = models.CharField(max_length=20, choices=FREQUENCIES, default='monthly')
    repeat_every = models.PositiveIntegerField(default=1)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    next_date = models.DateField()
    auto_generate = models.BooleanField(default=True)
    status = models.CharField(max_length=20, choices=STATUSES, default='active')
    last_generated_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class ExchangeRate(models.Model):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='exchange_rates')
    currency_code = models.CharField(max_length=10)
    rate_date = models.DateField()
    rate = models.DecimalField(max_digits=18, decimal_places=8)
    source = models.CharField(max_length=80, blank=True, default='manual')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-rate_date', 'currency_code']
        constraints = [models.UniqueConstraint(fields=['organization', 'currency_code', 'rate_date'], name='uniq_org_currency_rate_date')]


class MileageExpenseClaim(models.Model):
    STATUSES = [('draft', 'Draft'), ('submitted', 'Submitted'), ('approved', 'Approved'), ('rejected', 'Rejected'), ('reimbursed', 'Reimbursed')]
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='mileage_claims')
    employee = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='mileage_claims')
    claim_number = models.CharField(max_length=60)
    date = models.DateField()
    travel_date = models.DateField()
    origin = models.CharField(max_length=200)
    destination = models.CharField(max_length=200)
    distance = models.DecimalField(max_digits=12, decimal_places=3)
    mileage_rate = models.DecimalField(max_digits=12, decimal_places=4)
    vehicle = models.CharField(max_length=100, blank=True, default='')
    expense_category = models.CharField(max_length=100)
    amount = models.DecimalField(**MONEY)
    receipt = models.ForeignKey(ManagedDocument, null=True, blank=True, on_delete=models.SET_NULL, related_name='mileage_claims')
    status = models.CharField(max_length=20, choices=STATUSES, default='draft')
    reimbursement_status = models.CharField(max_length=20, default='pending')
    rejection_reason = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-date', '-id']
        constraints = [models.UniqueConstraint(fields=['organization', 'claim_number'], name='uniq_org_mileage_claim_number')]


class BalanceNetting(models.Model):
    STATUSES = [('draft', 'Draft'), ('completed', 'Completed'), ('cancelled', 'Cancelled')]
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='balance_nettings')
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name='balance_nettings')
    vendor = models.ForeignKey(Vendor, on_delete=models.PROTECT, related_name='balance_nettings')
    invoice = models.ForeignKey(Invoice, on_delete=models.PROTECT, related_name='balance_nettings')
    bill = models.ForeignKey(Bill, on_delete=models.PROTECT, related_name='balance_nettings')
    currency = models.CharField(max_length=10, default='INR')
    netting_date = models.DateField()
    amount = models.DecimalField(**MONEY)
    remaining_receivable = models.DecimalField(**MONEY)
    remaining_payable = models.DecimalField(**MONEY)
    adjustment_reference = models.CharField(max_length=100, blank=True, default='')
    status = models.CharField(max_length=20, choices=STATUSES, default='completed')
    journal = models.ForeignKey(Journal, null=True, blank=True, on_delete=models.PROTECT, related_name='balance_nettings')
    created_at = models.DateTimeField(auto_now_add=True)


class BillOfEntry(models.Model):
    STATUSES = [('draft', 'Draft'), ('posted', 'Posted'), ('cancelled', 'Cancelled')]
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='bills_of_entry')
    boe_number = models.CharField(max_length=80)
    supplier = models.ForeignKey(Vendor, on_delete=models.PROTECT, related_name='bills_of_entry')
    linked_bill = models.ForeignKey(Bill, null=True, blank=True, on_delete=models.PROTECT, related_name='bills_of_entry')
    import_date = models.DateField()
    country_of_origin = models.CharField(max_length=100)
    assessable_value = models.DecimalField(**MONEY)
    currency = models.CharField(max_length=10, default='INR')
    exchange_rate = models.DecimalField(max_digits=18, decimal_places=8, default=Decimal('1.00000000'))
    customs_duty = models.DecimalField(default=Decimal('0.00'), **MONEY)
    import_igst = models.DecimalField(default=Decimal('0.00'), **MONEY)
    other_charges = models.DecimalField(default=Decimal('0.00'), **MONEY)
    landed_cost = models.DecimalField(**MONEY)
    supporting_documents = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=20, choices=STATUSES, default='draft')
    journal = models.ForeignKey(Journal, null=True, blank=True, on_delete=models.PROTECT, related_name='bills_of_entry')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-import_date', '-id']
        constraints = [models.UniqueConstraint(fields=['organization', 'boe_number'], name='uniq_org_boe_number')]

class PDFTemplateTheme(models.Model):
    CATEGORIES = [
        ('professional', 'Professional'),
        ('modern', 'Modern'),
        ('accounting', 'Accounting'),
        ('premium', 'Premium'),
        ('simple', 'Simple'),
    ]

    theme_key = models.SlugField(max_length=100, unique=True)
    organization = models.ForeignKey(
        Organization, null=True, blank=True, on_delete=models.CASCADE,
        related_name='pdf_template_themes',
    )
    name = models.CharField(max_length=100)
    category = models.CharField(max_length=20, choices=CATEGORIES)
    description = models.TextField(blank=True, default='')
    version = models.CharField(max_length=30, default='1.0.0')
    configuration = models.JSONField(default=dict, blank=True)
    module_compatibility = models.JSONField(default=list, blank=True)
    is_system = models.BooleanField(default=False)
    is_default = models.BooleanField(default=False)
    is_recommended = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='+',
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='+',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['category', 'name']
        constraints = [
            models.UniqueConstraint(
                fields=['organization', 'name'],
                condition=Q(is_system=False),
                name='uniq_custom_pdf_theme_org_name',
            ),
            models.UniqueConstraint(
                fields=['organization'],
                condition=Q(is_system=False, is_default=True),
                name='uniq_org_default_pdf_theme',
            ),
        ]

    def __str__(self):
        return f'{self.name} ({self.category})'


class PDFTemplate(models.Model):
    MODULES = [
        ('quotes', 'Quotes'),
        ('sales-orders', 'Sales Orders'),
        ('invoices', 'Invoices'),
        ('recurring-invoices', 'Recurring Invoices'),
        ('retainer-invoices', 'Retainer Invoices'),
        ('delivery-challans', 'Delivery Challans'),
        ('credit-notes', 'Credit Notes'),
        ('purchase-orders', 'Purchase Orders'),
        ('bills', 'Bills'),
        ('expenses', 'Expenses'),
        ('payments-received', 'Payments Received'),
        ('payments-made', 'Payments Made'),
        ('vendor-credits', 'Vendor Credits'),
        ('customer-statements', 'Customer Statements'),
    ]

    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='pdf_template_records')
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True, default='')
    module_type = models.CharField(max_length=30, choices=MODULES)
    configuration = models.JSONField(default=dict, blank=True)
    theme = models.ForeignKey(
        PDFTemplateTheme, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='templates',
    )
    is_default = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    is_system = models.BooleanField(default=False)
    version = models.PositiveIntegerField(default=1)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['module_type', '-is_default', 'name']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'module_type', 'name'], name='uniq_pdf_template_org_module_name'),
            models.UniqueConstraint(
                fields=['organization', 'module_type'],
                condition=Q(is_default=True),
                name='uniq_default_pdf_template_org_module',
            ),
            models.CheckConstraint(
                condition=Q(is_default=False) | Q(is_active=True),
                name='pdf_template_default_must_be_active',
            ),
        ]

    def __str__(self):
        return f'{self.name} ({self.get_module_type_display()})'


from django.db.models.signals import pre_save, post_save
from django.dispatch import receiver
from django.contrib.auth import get_user_model

@receiver(pre_save, sender=settings.AUTH_USER_MODEL)
def enforce_user_email_uniqueness_and_normalization(sender, instance, **kwargs):
    if instance.email:
        norm = instance.email.strip().lower()
        instance.email = norm
        User = get_user_model()
        qs = User.objects.filter(email__iexact=norm)
        if instance.pk:
            qs = qs.exclude(pk=instance.pk)
        if qs.exists():
            from django.core.exceptions import ValidationError
            raise ValidationError("An account with this email address already exists. Please log in instead.")

@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def sync_user_profile_normalized_email(sender, instance, created, **kwargs):
    if hasattr(instance, 'profile') and instance.profile:
        norm = (instance.email or '').strip().lower()
        if instance.profile.normalized_email != norm:
            instance.profile.normalized_email = norm
            instance.profile.save(update_fields=['normalized_email'])
