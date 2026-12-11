from decimal import Decimal
from datetime import timedelta
from django.test import SimpleTestCase, TestCase, Client
from django.contrib.auth import get_user_model
from django.utils import timezone
from books.models import (
    DocumentNumberSeries, Organization, Customer, Item, RecurringInvoice,
    RetainerInvoice, Quote, TransactionSeries, UserProfile
)
from books import services

User = get_user_model()


class DeliveryChallanLayoutRegressionTests(SimpleTestCase):
    def test_series_visibility_and_invoice_width_are_scoped_to_delivery_challans(self):
        from pathlib import Path

        js_path = Path(__file__).resolve().parent / 'static' / 'books' / 'js' / 'forms.js'
        content = js_path.read_text(encoding='utf-8')
        challan_form = content[
            content.index('async function challanModal'):
            content.index('async function challanAction')
        ]
        series_start = challan_form.index('<select class="in" id="dc-series"')
        series_end = challan_form.index('</select>', series_start)
        series_selector = challan_form[series_start:series_end]
        number_start = challan_form.index('<input class="in" id="dc-number-preview"')
        number_end = challan_form.index('>', number_start)
        number_input = challan_form[number_start:number_end]
        gear_start = challan_form.index('<button type="button" class="btn ic" id="btn-dc-num-pref"')
        gear_end = challan_form.index('>', gear_start)
        gear_button = challan_form[gear_start:gear_end]

        self.assertIn(
            "isTransactionSeriesSelectorVisible('delivery_challans') ? '' : 'display:none !important;'",
            series_selector,
        )
        self.assertNotIn('display:none', number_input)
        self.assertNotIn('display:none', gear_button)
        self.assertIn('flex:1;min-width:0', number_input)
        self.assertIn("m.el.classList.add('delivery-challan-form-view')", challan_form)
        self.assertIn('.delivery-challan-form-view .on-screen-form-body-wrap', challan_form)
        self.assertIn('max-width: none;', challan_form)
        self.assertIn('padding: 0 24px 60px;', challan_form)
        self.assertIn('padding: 0 0 60px;', challan_form)
        self.assertIn('max-width:1240px;width:100%;box-sizing:border-box;margin:0 auto;', challan_form)


class SalesPurchaseRouteRegressionTests(SimpleTestCase):
    def setUp(self):
        from pathlib import Path
        root = Path(__file__).resolve().parent
        self.app_js = (root / 'static' / 'books' / 'js' / 'app.js').read_text(encoding='utf-8')
        self.forms_js = (root / 'static' / 'books' / 'js' / 'forms.js').read_text(encoding='utf-8')

    def test_payments_received_route_uses_registered_list_renderer(self):
        self.assertNotIn('paymentsReceivedPage', self.app_js)
        self.assertIn("'sales/payments-received': r => listPage(r, LISTS['payments-received'])", self.app_js)
        self.assertIn("else if (/^\\d+$/.test(subAction)) fn = () => paymentDetail('payments-received', subAction);", self.app_js)

    def test_tds_loader_uses_authenticated_settings_endpoint_and_can_retry(self):
        self.assertIn("api('settings/taxes/')", self.forms_js)
        self.assertIn('this.configurationPromise = null;', self.forms_js)
        self.assertIn('TDS configuration could not be loaded:', self.forms_js)


class StandardizedModulesTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='std_user', email='std_user@example.com', password='password123')
        self.org = Organization.objects.create(name='Standard Org', owner=self.user, state='Kerala')
        UserProfile.objects.create(user=self.user, organization=self.org, role='admin', normalized_email='std_user@example.com')
        self.customer = Customer.objects.create(name='Standard Client', organization=self.org, state='Kerala')
        self.item = Item.objects.create(name='Standard Service', selling_price=Decimal('1000.00'), organization=self.org)
        self.client = Client()
        self.client.force_login(self.user)

    def test_recurring_invoice_never_ends_and_generation(self):
        """Test recurring invoice created with never_ends=True, end_date=None, and invoice generation."""
        today = timezone.localdate()
        series_group = TransactionSeries.objects.create(
            organization=self.org,
            name='Recurring Profile Series',
            is_active=True,
        )
        recurring_series = DocumentNumberSeries.objects.create(
            organization=self.org,
            series_group=series_group,
            name=series_group.name,
            document_type='recurring_invoices',
            prefix='RPROF-',
            active=True,
        )
        payload = {
            'profile_name': 'Indefinite Support Plan',
            'customer': self.customer.id,
            'transaction_series': recurring_series.name,
            'numbering_series_id': recurring_series.id,
            'frequency': 'monthly',
            'start_date': today.isoformat(),
            'next_date': today.isoformat(),
            'never_ends': True,
            'payment_terms': 15,
            'status': 'active',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Monthly Retainer Maintenance',
                    'quantity': 2,
                    'rate': 1000.00,
                    'discount_percent': 0,
                    'gst_rate': 18
                }
            ]
        }
        resp = self.client.post('/api/recurring-invoices/', payload, content_type='application/json')
        self.assertEqual(resp.status_code, 201)
        data = resp.json()
        self.assertEqual(data['profile_name'], 'Indefinite Support Plan')
        self.assertIsNone(data.get('end_date'))
        self.assertTrue(data.get('never_ends'))

        rec_profile = RecurringInvoice.objects.get(pk=data['id'])
        self.assertIsNone(rec_profile.end_date)
        self.assertEqual(rec_profile.lines_data['transaction_series'], recurring_series.name)

        # Generate invoice
        gen_resp = self.client.post(f"/api/recurring-invoices/{rec_profile.id}/generate-invoice/", {}, content_type='application/json')
        self.assertEqual(gen_resp.status_code, 200)
        gen_data = gen_resp.json()
        self.assertTrue(gen_data.get('success'))
        self.assertTrue(gen_data['invoice_number'].startswith('RPROF-'))

        rec_profile.refresh_from_db()
        self.assertEqual(rec_profile.status, 'active') # Continues indefinitely
        self.assertGreater(rec_profile.next_date, today)

    def test_retainer_invoice_purpose(self):
        """Test retainer invoice purpose field mapping and retrieval."""
        today = timezone.localdate()
        payload = {
            'customer': self.customer.id,
            'date': today.isoformat(),
            'due_date': (today + timedelta(days=30)).isoformat(),
            'purpose': 'Upfront retainer advance for Q4 software engineering',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'Advance Engineering Retainer',
                    'quantity': 1,
                    'rate': 25000.00,
                    'discount_percent': 0,
                    'gst_rate': 18
                }
            ]
        }
        resp = self.client.post('/api/retainer-invoices/', payload, content_type='application/json')
        self.assertEqual(resp.status_code, 201)
        data = resp.json()
        self.assertEqual(data.get('purpose'), 'Upfront retainer advance for Q4 software engineering')

        ret = RetainerInvoice.objects.get(pk=data['id'])
        self.assertEqual(ret.notes, 'Upfront retainer advance for Q4 software engineering')

        # Detail fetch
        get_resp = self.client.get(f"/api/retainer-invoices/{ret.id}/")
        self.assertEqual(get_resp.status_code, 200)
        self.assertEqual(get_resp.json().get('purpose'), 'Upfront retainer advance for Q4 software engineering')

    def test_retainer_invoice_purpose_preserves_explicit_customer_notes(self):
        today = timezone.localdate()
        payload = {
            'customer': self.customer.id,
            'date': today.isoformat(),
            'due_date': (today + timedelta(days=30)).isoformat(),
            'purpose': 'Project advance',
            'notes': 'Please include the project code on remittance.',
            'lines': [{'description': 'Retainer', 'quantity': 1, 'rate': 100, 'gst_rate': 0}]
        }

        response = self.client.post('/api/retainer-invoices/', payload, content_type='application/json')

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json().get('purpose'), 'Project advance')
        retainer = RetainerInvoice.objects.get(pk=response.json()['id'])
        self.assertEqual(retainer.notes, 'Please include the project code on remittance.')

    def test_quote_creation_and_fields(self):
        """Test quote creation with standard full-page fields."""
        today = timezone.localdate()
        payload = {
            'customer': self.customer.id,
            'date': today.isoformat(),
            'expiry_date': (today + timedelta(days=15)).isoformat(),
            'reference_number': 'REF-Q-001',
            'subject': 'Project Quotation for Mobile App',
            'lines': [
                {
                    'item': self.item.id,
                    'description': 'UI/UX Design & Implementation',
                    'quantity': 1,
                    'rate': 5000.00,
                    'discount_percent': 10,
                    'gst_rate': 18
                }
            ]
        }
        resp = self.client.post('/api/quotes/', payload, content_type='application/json')
        self.assertEqual(resp.status_code, 201)
        data = resp.json()
        self.assertEqual(data.get('subject'), 'Project Quotation for Mobile App')
        self.assertEqual(data.get('reference_number'), 'REF-Q-001')
        self.assertEqual(Quote.objects.filter(pk=data['id']).count(), 1)

    def test_quote_and_so_customer_data_integration(self):
        """Test customer type and place of supply fetched from Customer master for Quotes and Sales Orders."""
        b2b_cust = Customer.objects.create(
            name='Acme Corp B2B', organization=self.org,
            customer_type='business', gstin='32AAACB1234F1Z1', state='Tamil Nadu'
        )
        today = timezone.localdate()

        # Quote inheriting customer details
        q_payload = {
            'customer': b2b_cust.id,
            'date': today.isoformat(),
            'expiry_date': (today + timedelta(days=15)).isoformat(),
            'customer_type': 'b2b',
            'place_of_supply': b2b_cust.state,
            'lines': [{'item': self.item.id, 'quantity': 1, 'rate': 1000.00, 'gst_rate': 18}]
        }
        q_resp = self.client.post('/api/quotes/', q_payload, content_type='application/json')
        self.assertEqual(q_resp.status_code, 201)
        q_data = q_resp.json()
        self.assertEqual(q_data.get('customer_type'), 'b2b')
        self.assertEqual(q_data.get('place_of_supply'), 'Tamil Nadu')

        # Sales Order inheriting customer details
        so_payload = {
            'customer': b2b_cust.id,
            'date': today.isoformat(),
            'customer_type': 'b2b',
            'place_of_supply': b2b_cust.state,
            'lines': [{'item': self.item.id, 'quantity': 1, 'rate': 1000.00, 'gst_rate': 18}]
        }
        so_resp = self.client.post('/api/sales-orders/', so_payload, content_type='application/json')
        self.assertEqual(so_resp.status_code, 201)
        so_data = so_resp.json()
        self.assertEqual(so_data.get('customer_type'), 'b2b')
        self.assertEqual(so_data.get('place_of_supply'), 'Tamil Nadu')

    def test_js_forms_standardized_three_card_layouts(self):
        """Verify the challan card layout and Payment Received tabs/customer field."""
        from pathlib import Path
        js_path = Path(__file__).resolve().parent / 'static' / 'books' / 'js' / 'forms.js'
        content = js_path.read_text(encoding='utf-8')

        # Delivery Challan: Invoice-aligned three-card layout without card headings
        challan_form = content[content.index('async function challanModal'):content.index('async function challanAction')]
        self.assertIn('class="transaction-three-cards-grid"', challan_form)
        self.assertIn('for="dc-customer">Customer Name*</label>', challan_form)
        self.assertIn('renderCustomFieldsCardContent(dcCustomFields, o, \'Delivery Challans\', \'dc\')', challan_form)
        self.assertNotIn('1. Customer Details</h3>', challan_form)
        self.assertNotIn('2. Account &amp; Movement Details</h3>', challan_form)
        self.assertNotIn('3. Delivery Challan Details</h3>', challan_form)
        self.assertLess(challan_form.index('for="dc-number-preview"'), challan_form.index('for="dc-date"'))
        self.assertLess(challan_form.index('for="dc-date"'), challan_form.index('for="dc-vehicle"'))
        self.assertLess(challan_form.index('for="dc-vehicle"'), challan_form.index('Customer Summary'))
        self.assertLess(challan_form.index('for="dc-business-location"'), challan_form.index('for="dc-type"'))
        self.assertLess(challan_form.index('for="dc-source-wh"'), challan_form.index('for="dc-reference"'))

        # Payment Received uses accessible Invoice Payment / Customer Advance
        # tabs, with the customer field outside the tab controls.
        payment_start = content.index('async function paymentReceivedForm(')
        payment_end = content.index('async function paymentForm(', payment_start)
        payment_form = content[payment_start:payment_end]
        self.assertIn("['invoice_payment', 'Invoice Payment']", payment_form)
        self.assertIn("['customer_advance', 'Customer Advance']", payment_form)
        self.assertIn('<nav class="pr-form-tabs" aria-label="Payment type">', payment_form)
        self.assertIn('class="pr-form-tab" aria-pressed=', payment_form)
        self.assertIn('name="payment_type" value="${val}"', payment_form)
        self.assertIn('for="pay-customer">Customer Name*</label>', payment_form)
        self.assertIn('id="pay-customer" name="customer" required', payment_form)
        self.assertIn('const toggleType = () => {', payment_form)
        self.assertIn("typeInputs.forEach(input => input.closest('.pr-form-tab').setAttribute('aria-pressed', String(input.checked)));", payment_form)
        self.assertIn("typeInputs.forEach(input => input.addEventListener('change', toggleType));", payment_form)
        self.assertIn("$('#payment-invoice-section', form).style.display = advance ? 'none' : '';", payment_form)

        # Quotes: customer type and location removed from visible user inputs
        self.assertIn('id="q-customer-type" name="customer_type"', content)
        self.assertIn('type="hidden" id="q-customer-type"', content)
        self.assertIn('type="hidden" id="q-location"', content)

        # Sales Orders: customer type and location removed from visible user inputs
        self.assertIn('id="so-customer-type" name="customer_type"', content)
        self.assertIn('type="hidden" id="so-customer-type"', content)
        self.assertIn('type="hidden" id="so-location"', content)

    def test_js_forms_purchase_module_layouts(self):
        """Verify the Expense reference layout and existing purchase document layouts."""
        from pathlib import Path
        js_path = Path(__file__).resolve().parent / 'static' / 'books' / 'js' / 'forms.js'
        content = js_path.read_text(encoding='utf-8')

        # 1. Purchases -> Expenses
        expense_form = content[
            content.index('async function expenseForm('):
            content.index('async function bankAccountForm(')
        ]
        self.assertIn('.exp-form-tabs', expense_form)
        self.assertIn('id="exp-account"', expense_form)
        self.assertIn('id="exp-paid-through"', expense_form)
        self.assertIn('id="btn-exp-vendor-lookup"', expense_form)
        self.assertIn('id="btn-exp-customer-lookup"', expense_form)
        self.assertIn('name="tax_override_level"', expense_form)
        self.assertIn('id="exp-sum-total"', expense_form)
        self.assertIn('installExpenseDropdown', expense_form)
        self.assertNotIn('.exp-three-cards-grid', expense_form)
        self.assertNotIn('id="exp-account-search"', expense_form)
        self.assertNotIn('id="exp-paid-search"', expense_form)
        self.assertIn('Set your mileage preferences', expense_form)
        self.assertIn('input[name="mileage_unit"]:checked', expense_form)
        self.assertIn('Non-Taxable', expense_form)
        self.assertIn('placeholder="Enter expense number"', expense_form)
        self.assertNotIn('id="exp-series"', expense_form)
        self.assertNotIn('id="btn-exp-num-pref"', expense_form)
        self.assertNotIn('openDocNumberPreferencesModal', expense_form)

        # 2. Purchases -> Purchase Orders (Standardized Quote-style cards without headings)
        self.assertIn('.po-three-cards-grid', content)
        self.assertIn('for="po-vendor">Vendor Name*</label>', content)
        self.assertIn('id="po-vendor-addresses"', content)
        self.assertIn('id="btn-po-vendor-lookup"', content)
        self.assertIn('id="btn-po-num-pref"', content)
        self.assertIn('btn-po-tax-mode', content)

        # 3. Purchases -> Bills (Standardized Quote-style cards without headings)
        self.assertIn('.bill-three-cards-grid', content)
        self.assertIn('for="bill-vendor">Vendor Name*</label>', content)
        self.assertIn('id="bill-vendor-addresses"', content)
        self.assertIn('id="btn-bill-vendor-lookup"', content)
        self.assertIn('placeholder="Enter bill number"', content)
        self.assertNotIn('id="bill-series"', content)
        self.assertNotIn('id="btn-bill-num-pref"', content)
        self.assertIn('btn-bill-tax-mode', content)
        bill_form = content[
            content.index('async function billForm('):
            content.index('window.billForm = billForm')
        ]
        self.assertNotIn('title="Settings"', bill_form)
        self.assertNotIn('openDocNumberPreferencesModal', bill_form)

        # 4. Purchases -> Payments Made (Standardized Quote-style cards without headings)
        self.assertIn('.paym-three-cards-grid', content)
        self.assertIn('for="pay-vendor">Vendor Name*</label>', content)
        self.assertIn('id="paym-vendor-addresses"', content)
        self.assertIn('id="btn-pay-vendor-lookup"', content)
        self.assertIn('id="btn-paym-num-pref"', content)
        self.assertIn('id="alloc"', content)

    def test_purchase_documents_open_list_before_preview(self):
        """Purchase Orders and Bills use list routes first and open previews only for selected records."""
        from pathlib import Path
        root = Path(__file__).resolve().parent
        app_js = (root / 'static' / 'books' / 'js' / 'app.js').read_text(encoding='utf-8')
        pages_js = (root / 'static' / 'books' / 'js' / 'pages.js').read_text(encoding='utf-8')

        self.assertIn(
            "'purchases/purchase-orders': r => listPage(r, LISTS['purchase-orders'])",
            app_js,
        )
        self.assertIn("'purchases/bills': r => listPage(r, LISTS.bills)", app_js)

        detail_start = pages_js.index('async function docMasterDetail(')
        detail_end = pages_js.index('async function docDetail(', detail_start)
        detail_renderer = pages_js[detail_start:detail_end]
        self.assertIn("const PURCHASE_PREVIEW_ROUTES = Object.freeze({", pages_js)
        self.assertIn(
            "if (isRoutedPreview) {\n"
            "        if (selectedId) loadDetail(selectedId);\n"
            "        else renderDetailPane();\n"
            "        return;\n"
            "      }",
            detail_renderer,
        )
        self.assertIn("if (closePurchaseDocumentPreview(kind)) return;", detail_renderer)
        self.assertIn("function closePurchaseDocumentPreview(kind)", pages_js)
        self.assertIn("history.replaceState(history.state, '', target);", pages_js)

    def test_quote_customer_and_address_layout_reuses_invoice_patterns(self):
        """Quotes reuse the Invoice customer row and address-card styles."""
        from pathlib import Path
        js_path = Path(__file__).resolve().parent / 'static' / 'books' / 'js' / 'forms.js'
        content = js_path.read_text(encoding='utf-8')
        quote_start = content.index('async function quoteForm(')
        quote_end = content.index('async function salesOrderForm(', quote_start)
        quote_form = content[quote_start:quote_end]

        self.assertIn('#quote-form-element .transaction-party-row', quote_form)
        self.assertNotIn('ensureTransactionCardStyles();', quote_form)
        self.assertIn('class="transaction-party-row"', quote_form)
        self.assertIn('class="transaction-party-addresses" id="q-customer-addresses"', quote_form)
        self.assertIn('#quote-form-element .transaction-address-card', quote_form)
        self.assertIn('class="transaction-address-card"', quote_form)
        self.assertIn('class="transaction-address-edit" data-quote-address-edit="${side}"', quote_form)
        self.assertIn('billing_address_data: normalizeQuoteAddress(quoteAddressData.billing)', quote_form)
        self.assertIn('shipping_address_data: normalizeQuoteAddress(quoteAddressData.shipping)', quote_form)
        self.assertNotIn('quote-customer-row', quote_form)
        self.assertNotIn('quote-customer-address', quote_form)

    def test_quote_customer_picker_uses_shared_searchable_select(self):
        """New and edit Quotes use the same searchable customer picker as Recurring Invoices."""
        from pathlib import Path
        js_path = Path(__file__).resolve().parent / 'static' / 'books' / 'js' / 'forms.js'
        content = js_path.read_text(encoding='utf-8')
        quote_start = content.index('async function quoteForm(')
        quote_end = content.index('async function salesOrderForm(', quote_start)
        quote_form = content[quote_start:quote_end]
        recurring_start = content.index('async function recurringInvoiceForm(')
        recurring_form = content[recurring_start:quote_start]

        self.assertIn('parties.map(p => searchableCustomerOptionHtml(p, qCustomer))', quote_form)
        self.assertIn('setupSearchableSelect(quoteCustomerSelect, {', quote_form)
        self.assertIn("placeholder: 'Search customers by name, company, code, email, or phone…'", quote_form)
        self.assertIn('quoteCustomerSelect?._searchableInput?.focus();', quote_form)
        self.assertIn('quoteCustomerSelect?._searchableOpen?.();', quote_form)
        self.assertIn(
            "$('#btn-quote-cust-lookup', form)?.addEventListener('click', event => {\n"
            "    event.preventDefault();\n"
            "    event.stopPropagation();",
            quote_form,
        )
        self.assertIn(
            "$('#btn-rec-cust-lookup', form)?.addEventListener('click', event => {\n"
            "    event.preventDefault();\n"
            "    event.stopPropagation();",
            recurring_form,
        )
        self.assertIn("onNew: () => partyForm('customers', null, newCust => addQuoteCustomer(newCust))", quote_form)
        self.assertNotIn("$('#btn-quote-cust-lookup', form)?.addEventListener('click', () => {\n    updateQuoteCustomerAddresses(null);", quote_form)

    def test_purchase_vendor_search_uses_shared_picker_in_both_bundles(self):
        """Bills, purchase orders, and payments use the searchable vendor picker in both frontends."""
        from pathlib import Path
        root = Path(__file__).resolve().parents[1]
        forms_paths = (
            root / 'books' / 'static' / 'books' / 'js' / 'forms.js',
            root / 'frontend' / 'js' / 'forms.js',
        )
        for forms_path in forms_paths:
            with self.subTest(bundle=str(forms_path)):
                content = forms_path.read_text(encoding='utf-8')
                self.assertIn('function searchableVendorOptionHtml(vendor, selectedId = \'\')', content)
                self.assertIn('function addSearchableVendorOption(selectEl, vendor, parties)', content)
                self.assertIn('setupSearchableSelect(paymVendorSelect, {', content)
                self.assertIn('parties.map(item => searchableVendorOptionHtml(item, vendorId))', content)
                self.assertIn(
                    "$('#btn-pay-vendor-lookup', form)?.addEventListener('click', event => {\n"
                    "        event.preventDefault();\n"
                    "        event.stopPropagation();",
                    content,
                )

                bill_start = content.index('async function billForm(')
                bill_end = content.index('window.billForm = billForm', bill_start)
                bill_form = content[bill_start:bill_end]
                self.assertIn('parties.map(p => searchableVendorOptionHtml(p, billVendor))', bill_form)
                self.assertIn('setupSearchableSelect(billVendorSelect, {', bill_form)
                self.assertIn(
                    "$('#btn-bill-vendor-lookup', form)?.addEventListener('click', event => {\n"
                    "    event.preventDefault();\n"
                    "    event.stopPropagation();",
                    bill_form,
                )
                self.assertIn(
                    "onNew: () => partyForm('vendors', null, newVen => addSearchableVendorOption(billVendorSelect, newVen, parties))",
                    bill_form,
                )

                po_start = content.index('async function purchaseOrderForm(')
                po_end = content.index('window.purchaseOrderForm = purchaseOrderForm', po_start)
                po_form = content[po_start:po_end]
                self.assertIn('parties.map(p => searchableVendorOptionHtml(p, poVendor))', po_form)
                self.assertIn('setupSearchableSelect(poVendorSelect, {', po_form)
                self.assertIn(
                    "$('#btn-po-vendor-lookup', form)?.addEventListener('click', event => {\n"
                    "    event.preventDefault();\n"
                    "    event.stopPropagation();",
                    po_form,
                )
                self.assertIn(
                    "onNew: () => partyForm('vendors', null, newVen => addSearchableVendorOption(poVendorSelect, newVen, parties))",
                    po_form,
                )

    def test_transaction_series_selector_visibility_is_scoped_to_seven_forms(self):
        """Only the requested transaction forms read the organization visibility flags."""
        from pathlib import Path
        js_path = Path(__file__).resolve().parent / 'static' / 'books' / 'js' / 'forms.js'
        content = js_path.read_text(encoding='utf-8')
        document_types = (
            'quotes',
            'sales_orders',
            'recurring_invoices',
            'invoices',
            'retainer_invoices',
            'purchase_orders',
            'payments_made',
        )
        self.assertIn(
            'return window.APP?.org?.transaction_series_visibility?.[documentType] === true;',
            content,
        )
        for document_type in document_types:
            self.assertIn(
                f"isTransactionSeriesSelectorVisible('{document_type}') ? '' : 'style=\"display:none !important;\"'",
                content,
            )

    def test_document_forms_load_series_for_their_document_type_and_branch(self):
        """These forms resolve series from the selected branch and retain branch-change behavior."""
        from pathlib import Path
        js_path = Path(__file__).resolve().parent / 'static' / 'books' / 'js' / 'forms.js'
        content = js_path.read_text(encoding='utf-8')
        for selector, location_selector, locations, available_series, series_list, document_type in (
            ('#po-series', '#po-business-location', 'poLocations', 'poAvailableSeries', 'activeSeries', 'purchase_orders'),
            ('#inv-series', '#inv-business-location', 'invBusinessLocations', 'invAvailableSeries', 'activeSeries', 'invoices'),
            ('#ret-series', '#ret-business-location', 'retLocations', 'retAvailableSeries', 'activeSeries', 'retainer_invoices'),
            ('#rec-series', '#rec-business-location', 'recLocations', 'recAvailableSeries', 'activeRecSeries', 'recurring_invoices'),
        ):
            self.assertIn(f"{series_list}, {locations}", content)
            self.assertIn(f"form, '{selector}', '{location_selector}',", content)
            self.assertIn(f"transactionSeriesOptionsHtml({available_series},", content)
            self.assertIn(f"lookup/transaction-series/?document_type={document_type}", content)

    def test_recurring_invoice_number_controls_are_outside_series_visibility(self):
        from pathlib import Path
        js_path = Path(__file__).resolve().parent / 'static' / 'books' / 'js' / 'forms.js'
        content = js_path.read_text(encoding='utf-8')
        selector_condition = "isTransactionSeriesSelectorVisible('recurring_invoices')"
        selector_start = content.index(selector_condition)
        selector_end = content.index('</div>', selector_start)
        number_input = content.index('id="rec-number"', selector_end)
        gear_button = content.index('id="btn-rec-num-pref"', selector_end)
        self.assertIn('endpoint: \'next-recurring-invoice-number\'', content)
        self.assertIn("kind: 'recurring-invoices'", content)
        self.assertLess(number_input, gear_button)

    def test_all_series_toggles_hide_only_the_selector_field(self):
        from pathlib import Path
        js_path = Path(__file__).resolve().parent / 'static' / 'books' / 'js' / 'forms.js'
        content = js_path.read_text(encoding='utf-8')
        controls = (
            ('quotes', 'q-number', 'btn-quote-num-pref'),
            ('sales_orders', 'so-number', 'btn-so-num-pref'),
            ('invoices', 'inv-number', 'btn-inv-num-pref'),
            ('recurring_invoices', 'rec-number', 'btn-rec-num-pref'),
            ('retainer_invoices', 'ret-number', 'btn-ret-num-pref'),
            ('purchase_orders', 'po-number', 'btn-po-num-pref'),
            ('payments_made', 'paym-number', 'btn-paym-num-pref'),
        )
        for document_type, number_id, gear_id in controls:
            condition = f"isTransactionSeriesSelectorVisible('{document_type}')"
            condition_position = content.index(condition)
            selector_container_end = content.index('</div>', condition_position)
            self.assertGreater(content.index(f'id="{number_id}"', selector_container_end), selector_container_end)
            self.assertGreater(content.index(f'id="{gear_id}"', selector_container_end), selector_container_end)

    def test_bill_and_purchase_order_card_field_order(self):
        """Verify Bills and Purchase Orders keep the required fields in exactly three cards."""
        from pathlib import Path
        js_path = Path(__file__).resolve().parent / 'static' / 'books' / 'js' / 'forms.js'
        content = js_path.read_text(encoding='utf-8')

        def form_markup(form_id):
            start = content.index(f'<form id="{form_id}"')
            end = content.index('</form>', start)
            return content[start:end]

        def assert_order(section, fields):
            positions = [section.index(field) for field in fields]
            self.assertEqual(positions, sorted(positions))

        bill_form = form_markup('bill-form-element')
        self.assertEqual(bill_form.count('<div class="transaction-card">'), 3)
        bill_card_1 = bill_form.split('<!-- Card 2: Branch and Additional Transaction Details -->')[0]
        bill_card_1 = bill_card_1.split('<!-- Card 1: Transaction Details -->')[1]
        bill_card_2 = bill_form.split('<!-- Card 2: Branch and Additional Transaction Details -->')[1]
        bill_card_2 = bill_card_2.split('<!-- Card 3: Custom Fields ONLY -->')[0]
        bill_card_3 = bill_form.split('<!-- Card 3: Custom Fields ONLY -->')[1]
        bill_card_3 = bill_card_3.split('<input type="hidden" id="bill-location"')[0]
        assert_order(bill_card_1, [
            'id="bill-number"', 'id="bill-date"',
            'id="bill-due-date"', 'id="bill-customer-type"', 'id="bill-order-number"',
        ])
        assert_order(bill_card_2, [
            "'bill-business-location'", 'id="bill-terms"', 'id="bill-accounts-payable"',
            'id="bill-project"', 'id="bill-subject"',
        ])
        self.assertIn('renderCustomFieldsCardContent(billCustomFields, rec,', bill_card_3)
        self.assertIn("business_location_id: selectedBusinessLocationId(form, '#bill-business-location')", content)

        po_form = form_markup('po-form-element')
        self.assertEqual(po_form.count('<div class="transaction-card">'), 3)
        po_card_1 = po_form.split('<!-- Card 2: Branch and Additional Transaction Details -->')[0]
        po_card_1 = po_card_1.split('<!-- Card 1: Transaction Details -->')[1]
        po_card_2 = po_form.split('<!-- Card 2: Branch and Additional Transaction Details -->')[1]
        po_card_2 = po_card_2.split('<!-- Card 3: Custom Fields ONLY -->')[0]
        po_card_3 = po_form.split('<!-- Card 3: Custom Fields ONLY -->')[1]
        po_card_3 = po_card_3.split('<input type="hidden" id="po-pos"')[0]
        assert_order(po_card_1, [
            'id="po-series"', 'id="po-number"', 'id="po-date"',
            'id="po-delivery-date"', 'id="po-customer-type"', 'id="po-reference"',
        ])
        assert_order(po_card_2, [
            "'po-business-location'", 'id="po-project"', 'id="po-subject"',
        ])
        self.assertIn('renderCustomFieldsCardContent(poCustomFields, rec,', po_card_3)
        self.assertIn("business_location_id: selectedBusinessLocationId(form, '#po-business-location')", content)

    def test_purchase_modules_backend_operations(self):
        """Verify Expense, Purchase Order, Bill, and Payment Made backend workflow operations."""
        from books.models import Vendor, Account, Expense, PurchaseOrder, Bill, BankAccount, PaymentMade, Branch
        today = timezone.localdate()
        vendor = Vendor.objects.create(name='Test Tech Supplies', organization=self.org, state='Kerala', gstin='32AAAAA0000A1Z5')
        branch = Branch.objects.create(name='Test Business Location', organization=self.org)
        branch.assigned_users.add(self.user)
        updated_branch = Branch.objects.create(name='Updated Business Location', organization=self.org)
        updated_branch.assigned_users.add(self.user)
        exp_acc = Account.objects.filter(organization=self.org, account_type='expense').first()
        if not exp_acc:
            exp_acc = Account.objects.create(name='Office Supplies', code='5001', account_type='expense', organization=self.org)

        # Test Expense creation (with optional vendor)
        exp_resp = self.client.post('/api/expenses/', {
            'number': 'EXP-STANDARD-001',
            'date': today.isoformat(),
            'expense_account': exp_acc.id,
            'vendor': vendor.id,
            'amount': 1500.00,
            'gst_rate': 18,
            'paid_through': 'Bank Account',
            'reference': 'RCPT-101',
            'notes': 'Quarterly supplies'
        }, content_type='application/json')
        self.assertEqual(exp_resp.status_code, 201)
        self.assertEqual(exp_resp.json()['vendor_id'], vendor.id)

        # Test Direct Expense creation (no vendor)
        direct_resp = self.client.post('/api/expenses/', {
            'number': 'EXP-STANDARD-002',
            'date': today.isoformat(),
            'expense_account': exp_acc.id,
            'vendor': '',
            'amount': 250.00,
            'gst_rate': 0,
            'paid_through': 'Petty Cash',
            'reference': 'CASH-001',
            'notes': 'Tea and refreshments'
        }, content_type='application/json')
        self.assertEqual(direct_resp.status_code, 201)
        self.assertIsNone(direct_resp.json()['vendor_id'])

        # Test Purchase Order creation
        po_resp = self.client.post('/api/purchase-orders/', {
            'vendor': vendor.id,
            'date': today.isoformat(),
            'delivery_date': (today + timedelta(days=7)).isoformat(),
            'business_location_id': branch.id,
            'tax_pricing_type': 'tax_exclusive',
            'lines': [{'item': self.item.id, 'quantity': 5, 'rate': 800.00, 'gst_rate': 18}]
        }, content_type='application/json')
        self.assertEqual(po_resp.status_code, 201)
        po_id = po_resp.json()['id']
        self.assertEqual(PurchaseOrder.objects.get(pk=po_id).business_location_id, branch.id)
        po_update = self.client.put(f'/api/purchase-orders/{po_id}/', {
            'vendor': vendor.id,
            'date': today.isoformat(),
            'delivery_date': (today + timedelta(days=7)).isoformat(),
            'business_location_id': updated_branch.id,
            'tax_pricing_type': 'tax_exclusive',
            'lines': [{'item': self.item.id, 'quantity': 5, 'rate': 800.00, 'gst_rate': 18}]
        }, content_type='application/json')
        self.assertEqual(po_update.status_code, 200)
        self.assertEqual(self.client.get(f'/api/purchase-orders/{po_id}/').json()['business_location_id'], updated_branch.id)

        # Test Bill creation
        bill_resp = self.client.post('/api/bills/', {
            'number': 'BILL-STANDARD-001',
            'vendor': vendor.id,
            'date': today.isoformat(),
            'due_date': (today + timedelta(days=30)).isoformat(),
            'business_location_id': branch.id,
            'tax_pricing_type': 'tax_exclusive',
            'lines': [{'item': self.item.id, 'quantity': 2, 'rate': 800.00, 'gst_rate': 18}]
        }, content_type='application/json')
        self.assertEqual(bill_resp.status_code, 201)
        bill_id = bill_resp.json()['id']
        self.assertEqual(Bill.objects.get(pk=bill_id).business_location_id, branch.id)
        bill_update = self.client.put(f'/api/bills/{bill_id}/', {
            'number': 'BILL-STANDARD-002',
            'vendor': vendor.id,
            'date': today.isoformat(),
            'due_date': (today + timedelta(days=30)).isoformat(),
            'business_location_id': updated_branch.id,
            'tax_pricing_type': 'tax_exclusive',
            'lines': [{'item': self.item.id, 'quantity': 2, 'rate': 800.00, 'gst_rate': 18}]
        }, content_type='application/json')
        self.assertEqual(bill_update.status_code, 200)
        self.assertEqual(self.client.get(f'/api/bills/{bill_id}/').json()['business_location_id'], updated_branch.id)

        # Test Payment Made creation
        bank_acc = BankAccount.objects.create(name='Kotak Primary', bank_name='Kotak Mahindra', account_number='1234567890', organization=self.org)
        pay_resp = self.client.post('/api/payments-made/', {
            'vendor': vendor.id,
            'date': today.isoformat(),
            'amount': 1888.00,
            'mode': 'bank_transfer',
            'bank_account_id': bank_acc.id,
            'reference': 'UTR-987654321',
            'allocations': [{'bill': bill_id, 'amount': 1888.00}]
        }, content_type='application/json')
        self.assertEqual(pay_resp.status_code, 201)
        self.assertEqual(PaymentMade.objects.filter(pk=pay_resp.json()['id']).count(), 1)

    def test_tax_mode_selector_and_guide_alignment(self):
        """Verify Tax Exclusive / Tax Inclusive dropdown and Guide button are aligned with Item Table heading across forms."""
        from pathlib import Path
        js_path = Path(__file__).resolve().parent / 'static' / 'books' / 'js' / 'forms.js'
        content = js_path.read_text(encoding='utf-8')

        # Invoices: Item Table heading + inv-tax-pricing dropdown + Guide button in one horizontal row
        self.assertIn('id="inv-tax-pricing"', content)
        self.assertIn('data-doc-kind="invoices"', content)
        self.assertIn('id="btn-inv-scan"', content)
        self.assertIn('id="btn-inv-bulk-actions"', content)

        # Quotes: Item Table heading + q-tax-pricing dropdown + Guide button
        self.assertIn('id="q-tax-pricing"', content)
        self.assertIn('data-doc-kind="quotes"', content)
        self.assertIn('id="btn-quote-scan"', content)
        self.assertIn('id="btn-quote-bulk-actions"', content)

        # Sales Orders: Item Table heading + so-tax-pricing dropdown + Guide button
        self.assertIn('id="so-tax-pricing"', content)
        self.assertIn('data-doc-kind="sales-orders"', content)
        self.assertIn('id="btn-so-scan"', content)
        self.assertIn('id="btn-so-bulk-actions"', content)

        # Bills: Item Table heading + bill-tax-pricing dropdown + Guide button
        self.assertIn('id="bill-tax-pricing"', content)
        self.assertIn('data-doc-kind="bills"', content)
        self.assertIn('id="btn-bill-scan"', content)
        self.assertIn('id="btn-bill-bulk-actions"', content)

        # Purchase Orders: Item Table heading + po-tax-pricing dropdown + Guide button
        self.assertIn('id="po-tax-pricing"', content)
        self.assertIn('data-doc-kind="purchase-orders"', content)
        self.assertIn('id="btn-po-scan"', content)
        self.assertIn('id="btn-po-bulk-actions"', content)

        # Recurring Invoices: Item Table heading + rec-tax-pricing dropdown + Guide button
        self.assertIn('id="rec-tax-pricing"', content)
        self.assertIn('data-doc-kind="recurring-invoices"', content)
        self.assertIn('id="btn-rec-scan"', content)
        self.assertIn('id="btn-rec-bulk-actions"', content)

        # Delivery Challans: Item Table heading + dc-tax-pricing dropdown + Guide button
        self.assertIn('id="dc-tax-pricing"', content)
        self.assertIn('data-doc-kind="delivery-challans"', content)
        self.assertIn('id="dc-add-bulk"', content)

        # CSS and styling checks
        self.assertIn('.tax-pricing-select', content)
        self.assertIn('.btn-tax-pricing-info', content)

