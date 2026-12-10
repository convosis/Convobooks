import os
from django.test import SimpleTestCase

class DuplicateCustomerFormsTestCase(SimpleTestCase):
    def setUp(self):
        self.base_dir = os.path.dirname(os.path.abspath(__file__))
        self.static_forms_js = os.path.join(self.base_dir, 'static', 'books', 'js', 'forms.js')
        self.static_pages_js = os.path.join(self.base_dir, 'static', 'books', 'js', 'pages.js')
        self.static_core_js = os.path.join(self.base_dir, 'static', 'books', 'js', 'core.js')
        self.static_app_js = os.path.join(self.base_dir, 'static', 'books', 'js', 'app.js')
        self.template_index = os.path.join(self.base_dir, 'templates', 'index.html')
        self.frontend_forms_js = os.path.normpath(os.path.join(self.base_dir, '..', 'frontend', 'js', 'forms.js'))
        self.frontend_pages_js = os.path.normpath(os.path.join(self.base_dir, '..', 'frontend', 'js', 'pages.js'))
        self.frontend_core_js = os.path.normpath(os.path.join(self.base_dir, '..', 'frontend', 'js', 'core.js'))
        self.frontend_app_js = os.path.normpath(os.path.join(self.base_dir, '..', 'frontend', 'js', 'app.js'))
        self.frontend_index = os.path.normpath(os.path.join(self.base_dir, '..', 'frontend', 'index.html'))

    def test_party_form_dialog_single_form_only(self):
        """partyForm and itemForm must use dialog: Boolean(onDone) to ensure ONLY sticky form renders when not in popup context."""
        with open(self.static_forms_js, 'r', encoding='utf-8') as f:
            content = f.read()

        # Modal.count() > 0 must not be used to switch standalone forms to dialog popups
        self.assertNotIn("dialog: Boolean(onDone || Modal.count() > 0)", content)
        self.assertIn("dialog: Boolean(onDone)", content)

    def test_party_form_deduping_guard(self):
        """partyForm must have concurrency guard and prevent duplicate on-screen forms."""
        with open(self.static_forms_js, 'r', encoding='utf-8') as f:
            content = f.read()

        self.assertIn("if (partyForm._opening) return;", content)
        self.assertIn("const existing = document.querySelector('.on-screen-form-view');", content)
        self.assertIn("partyForm._opening = true;", content)
        self.assertIn("partyForm._opening = false;", content)

    def test_item_form_deduping_guard(self):
        """itemForm must have concurrency guard and prevent duplicate on-screen forms."""
        with open(self.static_forms_js, 'r', encoding='utf-8') as f:
            content = f.read()

        self.assertIn("if (itemForm._opening) return;", content)
        self.assertIn("itemForm._opening = true;", content)
        self.assertIn("itemForm._opening = false;", content)

    def test_modal_open_duplicate_suppression(self):
        """Modal.open must clean up existing on-screen form views and suppress duplicate modal popups."""
        with open(self.static_forms_js, 'r', encoding='utf-8') as f:
            content = f.read()

        self.assertIn("const existing = pg.querySelector('.on-screen-form-view');", content)
        self.assertIn("if (!renderOnScreen && pg && pg.querySelector('.on-screen-form-view') && !dialog)", content)

    def test_debounce_add_new_actions(self):
        """Double clicking Add New Customer/Vendor/Item buttons must be debounced."""
        with open(self.static_pages_js, 'r', encoding='utf-8') as f:
            pages_content = f.read()
        self.assertIn("if (x._busy) return;", pages_content)
        self.assertIn("x._busy = true;", pages_content)

        with open(self.static_app_js, 'r', encoding='utf-8') as f:
            app_content = f.read()
        self.assertIn("if (q._busy) return;", app_content)
        self.assertIn("if (navAdd._busy) return;", app_content)

    def test_party_form_global_resilience(self):
        """partyForm and partyDetail must resolve safely in core.js, forms.js, pages.js, and app.js."""
        with open(self.static_core_js, 'r', encoding='utf-8') as f:
            core_content = f.read()
        self.assertIn("window.partyForm = partyForm;", core_content)
        self.assertIn("window.partyDetail = partyDetail;", core_content)

        with open(self.static_forms_js, 'r', encoding='utf-8') as f:
            forms_content = f.read()
        self.assertIn("window._partyFormImpl = partyForm;", forms_content)
        self.assertIn("window.partyForm = partyForm;", forms_content)

        with open(self.static_pages_js, 'r', encoding='utf-8') as f:
            pages_content = f.read()
        self.assertIn("function partyForm(kind, id, onDone, onCancel)", pages_content)

        with open(self.static_app_js, 'r', encoding='utf-8') as f:
            app_content = f.read()
        self.assertIn("function partyForm(kind, id, onDone, onCancel)", app_content)

    def test_reference_split_detail_interactions(self):
        with open(self.static_pages_js, 'r', encoding='utf-8') as f:
            content = f.read()
        self.assertIn("splitDetail: { label: 'Customer'", content)
        self.assertIn("splitDetail: { label: 'Item'", content)
        self.assertIn("splitDetail: { label: 'Adjustment'", content)
        self.assertIn("async function itemMasterDetail(root, id, splitMode = false)", content)
        self.assertIn("async function stockAdjustmentMasterDetail(root, id, splitMode = false)", content)
        self.assertIn("root.addEventListener('click', async e =>", content)
        self.assertIn("data-customer-delete", content)
        self.assertIn("customer-master-table", content)

    def test_unified_communication_composer(self):
        with open(self.static_pages_js, 'r', encoding='utf-8') as f:
            content = f.read()
        self.assertIn("async function openSendEmailModal", content)
        self.assertIn("Schedule Email", content)
        self.assertIn("communication-editor-toolbar", content)
        self.assertIn("communication-character-count", content)
        with open(self.template_index, 'r', encoding='utf-8') as f:
            template = f.read()
        self.assertIn("pages.js' %}?v=2.4.54", template)

    def test_customer_white_preview_and_full_table(self):
        with open(self.static_pages_js, 'r', encoding='utf-8') as f:
            content = f.read()
        self.assertIn("customer-full-table", content)
        self.assertIn("data-customer-import", content)
        self.assertIn("data-customer-table-view", content)
        self.assertIn("data-customer-new-transaction", content)
        self.assertIn("data-customer-more", content)
        self.assertIn("Customer Information", content)
        self.assertIn("Activity Timeline", content)
        with open(os.path.join(self.base_dir, 'static', 'books', 'css', 'app.css'), 'r', encoding='utf-8') as f:
            css = f.read()
        self.assertIn("background: #ffffff;", css)
        self.assertIn(".customer-overview-grid", css)

    def test_sales_purchase_three_card_layout(self):
        with open(self.static_forms_js, 'r', encoding='utf-8') as f:
            content = f.read()
        sales_start = content.index("async function salesOrderForm")
        sales_end = content.index("async function billForm", sales_start)
        sales_form = content[sales_start:sales_end]
        self.assertIn("<!-- Card 1: Transaction Details -->", sales_form)
        self.assertIn("<!-- Card 2: Branch and Additional Details -->", sales_form)
        self.assertIn("<!-- Card 3: Custom Fields ONLY -->", sales_form)
        self.assertLess(sales_form.index('id="so-series"'), sales_form.index('id="so-number"'))
        self.assertLess(sales_form.index('id="so-number"'), sales_form.index('id="so-date"'))
        self.assertLess(sales_form.index('id="so-date"'), sales_form.index('id="so-ship-date"'))
        self.assertLess(sales_form.index('id="so-ship-date"'), sales_form.index('id="so-reference"'))
        self.assertNotIn("transaction-two-cards-grid", sales_form)

        payment_start = content.index("async function paymentMadeForm")
        payment_end = content.index("async function", payment_start + len("async function"))
        payment_form = content[payment_start:payment_end]
        self.assertIn("<!-- Card 1: Transaction Details -->", payment_form)
        self.assertIn("<!-- Card 2: Branch and Payment Details -->", payment_form)
        self.assertIn("<!-- Card 3: Custom Fields ONLY -->", payment_form)
        self.assertLess(payment_form.index('id="paym-series"'), payment_form.index('id="paym-number"'))
        self.assertLess(payment_form.index('id="paym-number"'), payment_form.index('id="paym-date"'))
        self.assertLess(payment_form.index('id="paym-date"'), payment_form.index('id="paym-reference"'))
        self.assertNotIn("transaction-two-cards-grid", payment_form)

    def test_cache_busting_versions(self):
        """Template index.html and frontend index.html must have bumped versions."""
        with open(self.template_index, 'r', encoding='utf-8') as f:
            t_content = f.read()
        self.assertIn("dateFormat.js' %}?v=1.0.0", t_content)
        self.assertIn("core.js' %}?v=2.2.9", t_content)
        self.assertIn("glass.css' %}?v=2.2.14", t_content)
        self.assertIn("forms.js' %}?v=2.3.46", t_content)
        self.assertIn("app.css' %}?v=2.4.31", t_content)
        self.assertIn("pages.js' %}?v=2.4.54", t_content)
        self.assertIn("settings.js' %}?v=2.4.10", t_content)
        self.assertIn("pdfTemplates.js' %}?v=1.1.9", t_content)
        self.assertIn("app.js' %}?v=2.3.17", t_content)

        with open(self.frontend_index, 'r', encoding='utf-8') as f:
            fe_content = f.read()
        self.assertIn("dateFormat.js?v=1.0.0", fe_content)
        self.assertIn("core.js?v=2.2.9", fe_content)
        self.assertIn("glass.css?v=2.2.14", fe_content)
        self.assertIn("forms.js?v=2.3.46", fe_content)
        self.assertIn("app.css?v=2.4.29", fe_content)
        self.assertIn("pages.js?v=2.4.51", fe_content)
        self.assertIn("settings.js?v=2.4.10", fe_content)
        self.assertIn("pdfTemplates.js?v=1.1.8", fe_content)
        self.assertIn("app.js?v=2.3.15", fe_content)
