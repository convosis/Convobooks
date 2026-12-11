import json
import os
from decimal import Decimal
from django.test import TestCase, Client
from django.contrib.auth.models import User
from books.models import (
    Organization, UserProfile, BankAccount, BankTransfer,
    Account, Customer, Vendor, Item, Warehouse, Project, ItemCategory, PriceList
)


class AddNewFunctionalitiesTestCase(TestCase):
    """
    Comprehensive test suite verifying that all Add New operations,
    nested quick-creations, dropdown creation triggers, and backend APIs
    are fully functional, isolated by organization, and properly synchronized.
    """

    def setUp(self):
        self.user = User.objects.create_user(
            username='add_new_admin', email='add_new_admin@example.com', password='password123'
        )
        self.org = Organization.objects.create(
            name='Convosis Add New Test Org',
            owner=self.user,
            state='Kerala',
            base_currency='INR'
        )
        self.profile = UserProfile.objects.create(
            user=self.user,
            organization=self.org,
            role='admin',
            normalized_email='add_new_admin@example.com'
        )
        self.gl_cash = Account.objects.create(
            organization=self.org,
            code='1010',
            name='Cash and Bank',
            account_type='asset'
        )
        self.bank1 = BankAccount.objects.create(
            organization=self.org,
            name='HDFC Main A/c',
            bank_name='HDFC Bank',
            account_number='123456789012',
            opening_balance=Decimal('100000.00'),
            current_balance=Decimal('100000.00'),
            bank_balance=Decimal('100000.00'),
            gl_account=self.gl_cash
        )
        self.bank2 = BankAccount.objects.create(
            organization=self.org,
            name='SBI Operating A/c',
            bank_name='State Bank of India',
            account_number='987654321098',
            opening_balance=Decimal('50000.00'),
            current_balance=Decimal('50000.00'),
            bank_balance=Decimal('50000.00'),
            gl_account=self.gl_cash
        )

        self.client = Client()
        self.client.force_login(self.user)

    def test_bank_transfer_validation_and_execution(self):
        """Verify internal transfer validation and execution with proper isolation."""
        # 1. Missing From Account
        resp = self.client.post(
            '/api/banking/transfer/',
            data=json.dumps({'from_account': '', 'to_account': str(self.bank2.id), 'amount': '5000'}),
            content_type='application/json'
        )
        self.assertEqual(resp.status_code, 400)

        # 2. Missing To Account
        resp = self.client.post(
            '/api/banking/transfer/',
            data=json.dumps({'from_account': str(self.bank1.id), 'to_account': '', 'amount': '5000'}),
            content_type='application/json'
        )
        self.assertEqual(resp.status_code, 400)

        # 3. Same Account Error
        resp = self.client.post(
            '/api/banking/transfer/',
            data=json.dumps({'from_account': str(self.bank1.id), 'to_account': str(self.bank1.id), 'amount': '5000'}),
            content_type='application/json'
        )
        self.assertEqual(resp.status_code, 400)

        # 4. Successful Transfer
        resp = self.client.post(
            '/api/banking/transfer/',
            data=json.dumps({'from_account': str(self.bank1.id), 'to_account': str(self.bank2.id), 'amount': '15000'}),
            content_type='application/json'
        )
        self.assertEqual(resp.status_code, 200)

        self.bank1.refresh_from_db()
        self.bank2.refresh_from_db()
        self.assertEqual(self.bank1.current_balance, Decimal('85000.00'))
        self.assertEqual(self.bank2.current_balance, Decimal('65000.00'))

    def test_quick_create_bank_account_api(self):
        """Verify Bank Account quick creation API."""
        resp = self.client.post(
            '/api/bank-accounts/',
            data=json.dumps({
                'name': 'Axis Current A/c',
                'bank_name': 'Axis Bank',
                'account_number': '918020000012345',
                'account_type': 'current',
                'opening_balance': 25000
            }),
            content_type='application/json'
        )
        self.assertEqual(resp.status_code, 201)
        self.assertTrue(BankAccount.objects.filter(organization=self.org, name='Axis Current A/c').exists())

    def test_quick_create_vendor_and_customer_api(self):
        """Verify Vendor and Customer creation APIs."""
        resp_v = self.client.post(
            '/api/vendors/',
            data=json.dumps({
                'name': 'Convosis Global Tech Supplies',
                'company': 'Convosis Supplies Ltd',
                'code': 'VEND-LOOKUP-001',
                'email': 'supplies@example.com',
                'phone': '+91 98765 43210',
                'mobile': '+91 98765 43211',
                'state': 'Kerala',
                'gst_treatment': 'unregistered',
                'active': True
            }),
            content_type='application/json'
        )
        self.assertEqual(resp_v.status_code, 201, resp_v.content.decode())
        self.assertTrue(Vendor.objects.filter(organization=self.org, name='Convosis Global Tech Supplies').exists())
        vendor_lookup = self.client.get('/api/lookup/vendors/')
        self.assertEqual(vendor_lookup.status_code, 200)
        vendor_entry = next(
            item for item in vendor_lookup.json()
            if item['id'] == resp_v.json()['id']
        )
        self.assertEqual(vendor_entry['code'], 'VEND-LOOKUP-001')
        self.assertEqual(vendor_entry['company'], 'Convosis Supplies Ltd')
        self.assertEqual(vendor_entry['email'], 'supplies@example.com')
        self.assertEqual(vendor_entry['phone'], '+91 98765 43210')
        self.assertEqual(vendor_entry['mobile'], '+91 98765 43211')

        resp_c = self.client.post(
            '/api/customers/',
            data=json.dumps({
                'name': 'Apex Retail Corp',
                'email': 'apex@example.com',
                'state': 'Karnataka',
                'active': True
            }),
            content_type='application/json'
        )
        self.assertEqual(resp_c.status_code, 201)
        self.assertTrue(Customer.objects.filter(organization=self.org, name='Apex Retail Corp').exists())

    def test_legacy_warehouse_creation_is_disabled_and_item_api_remains_available(self):
        """Warehouse creation is settings-managed without changing item creation."""
        resp_wh = self.client.post(
            '/api/warehouses/',
            data=json.dumps({
                'name': 'Kochi Regional Hub',
                'code': 'WH-KCH-01',
                'city': 'Kochi',
                'state': 'Kerala'
            }),
            content_type='application/json'
        )
        self.assertEqual(resp_wh.status_code, 403)
        self.assertFalse(Warehouse.objects.filter(organization=self.org, code='WH-KCH-01').exists())
        self.assertIn('Settings > Branches', resp_wh.json()['error'])

        resp_it = self.client.post(
            '/api/items/',
            data=json.dumps({
                'name': 'Enterprise Router X1',
                'item_type': 'goods',
                'unit': 'pcs',
                'selling_price': 12500,
                'tax_preference': 'taxable',
                'gst_rate': 18
            }),
            content_type='application/json'
        )
        self.assertEqual(resp_it.status_code, 201)
        self.assertTrue(Item.objects.filter(organization=self.org, name='Enterprise Router X1').exists())

    def test_quick_create_account_project_category_pricelist(self):
        """Verify Account, Project, Item Category, and Price List creation APIs."""
        # Account
        resp_acc = self.client.post(
            '/api/accounts/',
            data=json.dumps({
                'name': 'Cloud Infrastructure Expense',
                'code': '6099',
                'account_type': 'expense'
            }),
            content_type='application/json'
        )
        self.assertEqual(resp_acc.status_code, 201)
        self.assertTrue(Account.objects.filter(organization=self.org, code='6099').exists())

        # Project
        resp_proj = self.client.post(
            '/api/projects/',
            data=json.dumps({
                'name': 'ERP Rollout 2026',
                'status': 'in_progress'
            }),
            content_type='application/json'
        )
        self.assertEqual(resp_proj.status_code, 201)
        self.assertTrue(Project.objects.filter(organization=self.org, name='ERP Rollout 2026').exists())

        # Category
        resp_cat = self.client.post(
            '/api/item-categories/',
            data=json.dumps({
                'name': 'Networking Gear',
                'description': 'Routers and switches'
            }),
            content_type='application/json'
        )
        self.assertEqual(resp_cat.status_code, 201)
        self.assertTrue(ItemCategory.objects.filter(organization=self.org, name='Networking Gear').exists())

        # Price List
        resp_pl = self.client.post(
            '/api/price-lists/',
            data=json.dumps({
                'name': 'Corporate Partner Discount',
                'pricing_scheme': 'percentage',
                'percentage': -12.5
            }),
            content_type='application/json'
        )
        self.assertEqual(resp_pl.status_code, 201)
        self.assertTrue(PriceList.objects.filter(organization=self.org, name='Corporate Partner Discount').exists())

    def test_frontend_files_integrity_and_synchronization(self):
        """Verify required Add New hooks and exports in each frontend JavaScript bundle."""
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        static_forms = os.path.join(base_dir, 'books', 'static', 'books', 'js', 'forms.js')
        front_forms = os.path.join(base_dir, 'frontend', 'js', 'forms.js')
        static_pages = os.path.join(base_dir, 'books', 'static', 'books', 'js', 'pages.js')
        front_pages = os.path.join(base_dir, 'frontend', 'js', 'pages.js')

        with open(static_forms, 'r', encoding='utf-8') as f:
            sf_content = f.read()
        with open(front_forms, 'r', encoding='utf-8') as f:
            ff_content = f.read()
        with open(static_pages, 'r', encoding='utf-8') as f:
            sp_content = f.read()
        with open(front_pages, 'r', encoding='utf-8') as f:
            fp_content = f.read()

        # These entrypoints are separate bundles; verify equivalent user-facing
        # contracts in both rather than requiring byte-for-byte identity.
        for bundle_name, forms_content in (
            ('frontend', ff_content),
            ('Django static', sf_content),
        ):
            with self.subTest(bundle=bundle_name):
                self.assertIn("entity = 'bank_account'", forms_content)
                self.assertIn("selName.includes('vendor')", forms_content)
                self.assertIn("$('#btn-bill-vendor-lookup', form)?.addEventListener('click', event => {", forms_content)
                self.assertIn("partyForm('vendors', null, newVen => {", forms_content)
                self.assertNotIn("option value=\"__new_warehouse__\"", forms_content)
                self.assertNotIn("adjWhSelect.value === '__new_warehouse__'", forms_content)
                self.assertIn("window.location.hash = '#/settings/branches';", forms_content)
                self.assertIn("adjAcctSelect.value === '__new_account__'", forms_content)
                self.assertIn("option value=\"__new_project__\"", forms_content)
                self.assertIn("option value=\"__new_account__\"", forms_content)
                self.assertIn("e.target.value === '__new_project__'", forms_content)
                self.assertIn("['__new_account__', '+ Add New Account…']", forms_content)
                self.assertIn("e.target.value === '__new_account__'", forms_content)
                self.assertIn(
                    "At least two active warehouses are required. Add or activate one in Settings > Branches.",
                    forms_content,
                )
                self.assertNotIn("srcWhEl.value === '__new_warehouse__'", forms_content)
                self.assertNotIn("dstWhEl.value === '__new_warehouse__'", forms_content)
                self.assertIn("e.target.value === '__new_item__'", forms_content)
                self.assertIn("window.partyForm = partyForm;", forms_content)
                self.assertIn("window.itemForm = itemForm;", forms_content)
                self.assertIn("window.accountForm = accountForm;", forms_content)

        # Internal-transfer creation and shared exports have equivalent
        # contracts in both page bundles despite other page differences.
        for bundle_name, pages_content in (
            ('frontend', fp_content),
            ('Django static', sp_content),
        ):
            with self.subTest(pages_bundle=bundle_name):
                self.assertIn("<option value=\"\" selected>Select Account</option>", pages_content)
                self.assertIn("<option value=\"__new_bank_account__\"", pages_content)
                self.assertIn("fromSelect.value === '__new_bank_account__'", pages_content)
                self.assertIn("toSelect.value === '__new_bank_account__'", pages_content)
                self.assertIn("!fromId || fromId === '__new_bank_account__'", pages_content)
                self.assertIn("!toId || toId === '__new_bank_account__'", pages_content)
                self.assertIn("window.partyDetail = partyDetail;", pages_content)
                self.assertIn("window.listPage = listPage;", pages_content)
                self.assertIn("window.docMasterDetail = docMasterDetail;", pages_content)

        static_app = os.path.join(base_dir, 'books', 'static', 'books', 'js', 'app.js')
        front_app = os.path.join(base_dir, 'frontend', 'js', 'app.js')
        with open(static_app, 'r', encoding='utf-8') as f:
            sa_content = f.read()
        with open(front_app, 'r', encoding='utf-8') as f:
            fa_content = f.read()
        for bundle_name, app_content in (
            ('frontend', fa_content),
            ('Django static', sa_content),
        ):
            with self.subTest(app_bundle=bundle_name):
                self.assertIn("typeof window._partyFormImpl === 'function'", app_content)
                self.assertIn("return window._partyFormImpl(kind, id, onDone, onCancel);", app_content)

