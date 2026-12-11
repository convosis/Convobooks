import base64
import io
import json
import re
from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase
from PIL import Image as PILImage
from pypdf import PdfReader
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas as pdf_canvas

from . import api, pdf_templates, services
from .models import (
    Customer, Invoice, Organization, PDFTemplate, PDFTemplateTheme,
    PaymentReceived, Quote, QuoteLine, ReceivedAllocation, RecurringInvoice,
    RetainerInvoice, UserProfile,
)


class PDFTemplateTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.user = user_model.objects.create_user(username='pdf-admin', password='test-password')
        self.organization = Organization.objects.create(name='Template Test Co', base_currency='INR')
        UserProfile.objects.create(
            user=self.user, organization=self.organization, role=UserProfile.ADMIN,
        )
        self.customer = Customer.objects.create(
            organization=self.organization, name='Actual Customer',
            email='customer@example.test', billing_city='Kochi',
            billing_pincode='682001',
        )
        self.quote = Quote.objects.create(
            organization=self.organization,
            customer=self.customer,
            number='QT-PDF-100',
            date=date(2026, 11, 30),
            due_date=date(2026, 12, 30),
            place_of_supply='Kerala',
            subtotal=Decimal('1000.00'),
            cgst=Decimal('90.00'),
            sgst=Decimal('90.00'),
            total=Decimal('1180.00'),
            notes='Actual saved quote note',
            custom_fields_data={'Engagement': 'Saved configuration'},
        )
        QuoteLine.objects.create(
            quote=self.quote,
            description='Database-backed consulting service',
            quantity=Decimal('2.000'),
            rate=Decimal('500.00'),
            discount_percent=Decimal('0.00'),
            discount_amount=Decimal('0.00'),
            gst_rate=Decimal('18.00'),
            taxable=Decimal('1000.00'),
            tax_amount=Decimal('180.00'),
            line_total=Decimal('1180.00'),
        )
        self.client.force_login(self.user)

    def test_module_defaults_are_created_and_isolated(self):
        response = self.client.get('/api/pdf-templates/')
        self.assertEqual(response.status_code, 200)
        templates = response.json()['templates']
        self.assertEqual(len(templates), 14)
        self.assertEqual(
            {template['module_type'] for template in templates},
            {module for module, _label in PDFTemplate.MODULES},
        )
        self.assertTrue(all(template['is_default'] for template in templates))

        quote_templates = self.client.get('/api/pdf-templates/?module=quotes').json()['templates']
        self.assertEqual(len(quote_templates), 1)
        self.assertEqual(quote_templates[0]['module_type'], 'quotes')

    def test_template_crud_default_and_duplicate(self):
        self.client.get('/api/pdf-templates/')
        template = PDFTemplate.objects.get(organization=self.organization, module_type='quotes')
        configuration = pdf_templates.default_configuration()
        configuration['primary_color'] = '#0f766e'
        create = self.client.post('/api/pdf-templates/', data={
            'name': 'Customer Copy',
            'description': 'A separate customer-facing layout',
            'module_type': 'quotes',
            'configuration': configuration,
        }, content_type='application/json')
        self.assertEqual(create.status_code, 201)
        created_id = create.json()['template']['id']

        set_default = self.client.post(f'/api/pdf-templates/{created_id}/default/', data={}, content_type='application/json')
        self.assertEqual(set_default.status_code, 200)
        template.refresh_from_db()
        self.assertFalse(template.is_default)
        self.assertTrue(PDFTemplate.objects.get(pk=created_id).is_default)
        self.assertEqual(PDFTemplate.objects.filter(
            organization=self.organization, module_type='quotes', is_default=True,
        ).count(), 1)

        duplicate = self.client.post(
            f'/api/pdf-templates/{created_id}/duplicate/',
            data={'name': 'Customer Copy - Duplicate'},
            content_type='application/json',
        )
        self.assertEqual(duplicate.status_code, 201)
        self.assertEqual(duplicate.json()['template']['configuration']['primary_color'], '#0f766e')

        update = self.client.patch(
            f'/api/pdf-templates/{created_id}/',
            data={'name': 'Customer Copy Renamed'},
            content_type='application/json',
        )
        self.assertEqual(update.status_code, 200)
        self.assertEqual(update.json()['template']['name'], 'Customer Copy Renamed')

        delete_system = self.client.delete(f'/api/pdf-templates/{template.pk}/')
        self.assertEqual(delete_system.status_code, 409)

    def test_template_status_filter_preserves_an_active_default(self):
        self.client.get('/api/pdf-templates/?module=quotes')
        default = PDFTemplate.objects.get(
            organization=self.organization, module_type='quotes', is_default=True,
        )
        created = self.client.post('/api/pdf-templates/', data={
            'name': 'Inactive Quote',
            'module_type': 'quotes',
            'configuration': pdf_templates.default_configuration(),
        }, content_type='application/json')
        self.assertEqual(created.status_code, 201)
        template_id = created.json()['template']['id']

        updated = self.client.patch(
            f'/api/pdf-templates/{template_id}/',
            data={'is_active': False},
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200)
        self.assertFalse(updated.json()['template']['is_active'])
        self.assertEqual(
            self.client.get('/api/pdf-templates/?module=quotes&status=inactive').json()['templates'][0]['id'],
            template_id,
        )
        self.assertEqual(
            [item['id'] for item in self.client.get(
                '/api/pdf-templates/?module=quotes&status=active',
            ).json()['templates']],
            [default.pk],
        )
        invalid_status = self.client.get('/api/pdf-templates/?status=archived')
        self.assertEqual(invalid_status.status_code, 400)

    def test_deactivating_the_default_promotes_another_active_template(self):
        self.client.get('/api/pdf-templates/?module=quotes')
        original_default = PDFTemplate.objects.get(
            organization=self.organization, module_type='quotes', is_default=True,
        )
        created = self.client.post('/api/pdf-templates/', data={
            'name': 'Replacement Quote',
            'module_type': 'quotes',
            'configuration': pdf_templates.default_configuration(),
        }, content_type='application/json')
        self.assertEqual(created.status_code, 201)
        replacement_id = created.json()['template']['id']
        self.assertEqual(self.client.post(
            f'/api/pdf-templates/{replacement_id}/default/',
            data={},
            content_type='application/json',
        ).status_code, 200)

        deactivated = self.client.patch(
            f'/api/pdf-templates/{replacement_id}/',
            data={'is_active': False},
            content_type='application/json',
        )
        self.assertEqual(deactivated.status_code, 200)
        self.assertFalse(deactivated.json()['template']['is_active'])
        original_default.refresh_from_db()
        self.assertTrue(original_default.is_default)
        self.assertEqual(
            PDFTemplate.objects.filter(
                organization=self.organization, module_type='quotes', is_default=True,
            ).count(),
            1,
        )

    def test_export_filename_settings_resolve_actual_transaction_data(self):
        self.client.get('/api/pdf-templates/?module=quotes')
        settings_data = dict(self.organization.pdf_templates or {})
        settings_data['unrelated'] = 'preserve'
        self.organization.pdf_templates = settings_data
        self.organization.save(update_fields=['pdf_templates'])

        saved = self.client.put(
            '/api/pdf-templates/export-filename/',
            data={
                'module_type': 'quotes',
                'pattern': '{document}-{number}-{customer}',
            },
            content_type='application/json',
        )
        self.assertEqual(saved.status_code, 200)
        self.organization.refresh_from_db()
        self.assertEqual(self.organization.pdf_templates['unrelated'], 'preserve')
        self.assertEqual(
            self.organization.pdf_templates['export_filenames']['quotes'],
            '{document}-{number}-{customer}',
        )
        invalid = self.client.put(
            '/api/pdf-templates/export-filename/',
            data={'module_type': 'quotes', 'pattern': '{unknown}'},
            content_type='application/json',
        )
        self.assertEqual(invalid.status_code, 400)

        rendered = self.client.get(
            f'/api/pdf-templates/quotes/{self.quote.pk}/render/?download=1',
        )
        self.assertEqual(rendered.status_code, 200)
        self.assertIn(
            'filename="quotes-qt-pdf-100-actual-customer.pdf"',
            rendered['Content-Disposition'],
        )

    def test_pdf_endpoint_renders_saved_transaction_and_rejects_cross_module_template(self):
        template = self.client.get('/api/pdf-templates/?module=quotes').json()['templates'][0]
        saved_template = PDFTemplate.objects.get(pk=template['id'])
        saved_template.configuration = pdf_templates.validate_configuration({
            **saved_template.configuration,
            'columns': ['description', 'quantity', 'total'],
            'column_widths': {'description': 50, 'quantity': 20, 'total': 30},
            'column_alignments': {'description': 'left', 'quantity': 'center', 'total': 'right'},
            'heading_size': 16,
            'table_padding': 3,
            'section_spacing_mm': 10,
        })
        saved_template.save(update_fields=['configuration', 'updated_at'])
        response = self.client.get(f'/api/pdf-templates/quotes/{self.quote.pk}/render/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'application/pdf')
        self.assertTrue(response.content.startswith(b'%PDF-'))
        self.assertIn('inline;', response['Content-Disposition'])

        download = self.client.get(
            f'/api/pdf-templates/quotes/{self.quote.pk}/render/?template_id={saved_template.pk}&download=1',
        )
        self.assertEqual(download.status_code, 200)
        self.assertIn('attachment;', download['Content-Disposition'])

        invoice_template = self.client.get('/api/pdf-templates/?module=invoices').json()['templates'][0]
        wrong_module = self.client.get(
            f'/api/pdf-templates/quotes/{self.quote.pk}/render/?template_id={invoice_template["id"]}',
        )
        self.assertEqual(wrong_module.status_code, 404)
        invalid_template = self.client.get(
            f'/api/pdf-templates/quotes/{self.quote.pk}/render/?template_id=invalid',
        )
        self.assertEqual(invalid_template.status_code, 400)

    def test_unsaved_template_preview_renders_without_persisting_configuration(self):
        template_data = self.client.get('/api/pdf-templates/?module=quotes').json()['templates'][0]
        saved = PDFTemplate.objects.get(pk=template_data['id'])
        original_color = saved.configuration['primary_color']
        configuration = {
            **saved.configuration,
            'layout_mode': 'canvas',
            'primary_color': '#123456',
        }
        response = self.client.post(
            f'/api/pdf-templates/quotes/{self.quote.pk}/render/',
            data={'configuration': configuration},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.content.startswith(b'%PDF-'))
        saved.refresh_from_db()
        self.assertEqual(saved.configuration['primary_color'], original_color)
        self.assertEqual(saved.configuration['layout_mode'], 'flow')

        invalid = self.client.post(
            f'/api/pdf-templates/quotes/{self.quote.pk}/render/',
            data={'configuration': {'layout_mode': 'canvas', 'canvas_elements': {'invalid': {}}}},
            content_type='application/json',
        )
        self.assertEqual(invalid.status_code, 400)

    def test_canvas_layout_renders_saved_quote_pdf(self):
        configuration = pdf_templates.default_configuration()
        configuration['layout_mode'] = 'canvas'
        document = pdf_templates.render_document_pdf(
            self.quote,
            'quotes',
            self.organization,
            SimpleNamespace(configuration=configuration),
        )
        self.assertTrue(document.startswith(b'%PDF-'))

    def test_flow_and_canvas_layouts_render_section_header_rows(self):
        QuoteLine.objects.all().delete()
        QuoteLine.objects.create(
            quote=self.quote,
            row_type='header',
            description='Consulting Services',
            quantity=Decimal('0.000'),
            rate=Decimal('0.00'),
            discount_percent=Decimal('0.00'),
            discount_amount=Decimal('0.00'),
            gst_rate=Decimal('0.00'),
            taxable=Decimal('0.00'),
            tax_amount=Decimal('0.00'),
            line_total=Decimal('0.00'),
        )
        QuoteLine.objects.create(
            quote=self.quote,
            row_type='item',
            description='Implementation',
            quantity=Decimal('1.000'),
            rate=Decimal('1000.00'),
            discount_percent=Decimal('0.00'),
            discount_amount=Decimal('0.00'),
            gst_rate=Decimal('18.00'),
            taxable=Decimal('1000.00'),
            tax_amount=Decimal('180.00'),
            line_total=Decimal('1180.00'),
        )

        flow_template = SimpleNamespace(configuration=pdf_templates.default_configuration())
        flow_pdf = pdf_templates.render_document_pdf(
            self.quote, 'quotes', self.organization, flow_template,
        )
        self.assertTrue(flow_pdf.startswith(b'%PDF-'))

        canvas_configuration = pdf_templates.default_configuration()
        canvas_configuration['layout_mode'] = 'canvas'
        canvas_pdf = pdf_templates.render_document_pdf(
            self.quote,
            'quotes',
            self.organization,
            SimpleNamespace(configuration=canvas_configuration),
        )
        self.assertTrue(canvas_pdf.startswith(b'%PDF-'))

    def test_invoice_advanced_tracking_details_are_saved_and_rendered(self):
        tracking_details = {
            'batches': [{
                'batch_reference': 'BATCH-TRACK-01',
                'manufacturer_batch': 'MFG-TRACK-01',
                'manufactured_date': '2026-10-01',
                'expiry_date': '2027-10-01',
                'quantity': '2',
            }],
            'serial_numbers': ['SERIAL-TRACK-01', 'SERIAL-TRACK-02'],
        }
        created = self.client.post(
            '/api/invoices/',
            data={
                'customer': self.customer.pk,
                'number': 'INV-TRACK-100',
                'date': '2026-11-20',
                'due_date': '2026-12-20',
                'place_of_supply': 'Kerala',
                'lines': [{
                    'description': 'Tracked inventory item',
                    'quantity': '2',
                    'rate': '500',
                    'gst_rate': '18',
                    'tracking_details': tracking_details,
                }],
            },
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        invoice = Invoice.objects.get(pk=created.json()['id'])
        parsed = api.parse_lines(
            [{
                'description': 'Tracked inventory item',
                'quantity': '2',
                'rate': '500',
                'tracking_details': tracking_details,
            }],
            org=self.organization,
            allow_tracking_details=True,
        )
        self.assertEqual(parsed[0]['tracking_details'], tracking_details)
        with self.assertRaises(api.ApiError):
            api.parse_lines(
                [{
                    'description': 'Tracked inventory item',
                    'quantity': '1',
                    'rate': '500',
                    'tracking_details': {
                        'batches': [{'quantity': '2'}],
                        'serial_numbers': ['DUPLICATE', 'DUPLICATE'],
                    },
                }],
                org=self.organization,
                allow_tracking_details=True,
            )
        details = self.client.get(f'/api/invoices/{invoice.pk}/').json()
        self.assertEqual(details['lines'][0]['tracking_details'], tracking_details)

        configuration = pdf_templates.default_configuration()
        configuration.update({
            'advanced_tracking_enabled': True,
            'batch_details_enabled': True,
            'serial_details_enabled': True,
            'serial_view': 'grid',
        })
        for layout_mode in ('flow', 'canvas'):
            configuration['layout_mode'] = layout_mode
            rendered = pdf_templates.render_document_pdf(
                invoice,
                'invoices',
                self.organization,
                SimpleNamespace(configuration=configuration),
            )
            text = '\n'.join(page.extract_text() or '' for page in PdfReader(io.BytesIO(rendered)).pages)
            for expected in (
                'Inventory Tracking Details', 'BATCH-TRACK-01', 'MFG-TRACK-01',
                'SERIAL-TRACK-01', 'SERIAL-TRACK-02',
            ):
                self.assertIn(expected, text)

    def test_annexure_content_and_pdf_are_included_in_output(self):
        annexure_stream = io.BytesIO()
        annexure_canvas = pdf_canvas.Canvas(annexure_stream)
        annexure_canvas.drawString(72, 720, 'Uploaded annexure page')
        annexure_canvas.save()
        configuration = pdf_templates.default_configuration()
        configuration.update({
            'annexure_enabled': True,
            'annexure_content': 'Template annexure content for {customer_name} ({number})',
            'annexure_pdf_data': (
                'data:application/pdf;base64,'
                + base64.b64encode(annexure_stream.getvalue()).decode('ascii')
            ),
            'annexure_pdf_filename': 'supporting-annexure.pdf',
        })
        configuration = pdf_templates.validate_configuration(configuration)
        for layout_mode in ('flow', 'canvas'):
            configuration['layout_mode'] = layout_mode
            rendered = pdf_templates.render_document_pdf(
                self.quote,
                'quotes',
                self.organization,
                SimpleNamespace(configuration=configuration),
            )
            reader = PdfReader(io.BytesIO(rendered))
            text = '\n'.join(page.extract_text() or '' for page in reader.pages)
            self.assertGreaterEqual(len(reader.pages), 2)
            self.assertIn('Template annexure content', text)
            self.assertIn('Actual Customer', text)
            self.assertIn('QT-PDF-100', text)
            self.assertIn('Uploaded annexure page', text)

        created = self.client.post(
            '/api/pdf-templates/',
            data={
                'name': 'Annexure Template',
                'module_type': 'quotes',
                'configuration': configuration,
            },
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201)
        template_id = created.json()['template']['id']
        listing = self.client.get('/api/pdf-templates/?module=quotes').json()['templates']
        listed_template = next(item for item in listing if item['id'] == template_id)
        self.assertNotIn('annexure_pdf_data', listed_template['configuration'])
        detail = self.client.get(f'/api/pdf-templates/{template_id}/').json()['template']
        self.assertEqual(
            detail['configuration']['annexure_pdf_data'],
            configuration['annexure_pdf_data'],
        )

    def test_annexure_document_rejects_invalid_pdf_data(self):
        configuration = pdf_templates.default_configuration()
        configuration['annexure_pdf_data'] = 'data:application/pdf;base64,SGVsbG8='
        with self.assertRaises(ValidationError):
            pdf_templates.validate_configuration(configuration)

    def test_received_payment_receipt_uses_real_invoice_allocations_and_summary(self):
        invoice = Invoice.objects.create(
            organization=self.organization,
            customer=self.customer,
            number='INV-PDF-100',
            date=date(2026, 11, 20),
            due_date=date(2026, 12, 20),
            place_of_supply='Kerala',
            status='sent',
            total=Decimal('300.00'),
        )
        payment = PaymentReceived.objects.create(
            organization=self.organization,
            customer=self.customer,
            number='PR-PDF-100',
            date=date(2026, 11, 30),
            amount=Decimal('400.00'),
            reference='UTR-PDF-100',
        )
        ReceivedAllocation.objects.create(
            payment=payment,
            invoice=invoice,
            amount=Decimal('300.00'),
        )

        allocations = pdf_templates._payment_receipt_allocations(payment)
        self.assertEqual(allocations, [{
            'invoice_number': 'INV-PDF-100',
            'invoice_date': date(2026, 11, 20),
            'invoice_amount': Decimal('300.00'),
            'payment_amount': Decimal('300.00'),
        }])
        self.assertEqual(
            pdf_templates._payment_receipt_summary(payment, allocations),
            {
                'received': Decimal('400.00'),
                'applied': Decimal('300.00'),
                'refunded': Decimal('0.00'),
                'excess': Decimal('100.00'),
                'unused': Decimal('100.00'),
            },
        )

        for layout_mode in ('flow', 'canvas'):
            configuration = pdf_templates.default_configuration()
            configuration['layout_mode'] = layout_mode
            rendered = pdf_templates.render_document_pdf(
                payment,
                'payments-received',
                self.organization,
                SimpleNamespace(configuration=configuration),
            )
            self.assertTrue(rendered.startswith(b'%PDF-'), layout_mode)

    def test_received_payment_list_filters_dates_and_detail_contains_customer_contact(self):
        payment = PaymentReceived.objects.create(
            organization=self.organization,
            customer=self.customer,
            number='PR-FILTER-100',
            date=date(2026, 11, 30),
            amount=Decimal('200.00'),
        )
        response = self.client.get(
            '/api/payments-received/?status=paid&date_from=2026-11-30&date_to=2026-11-30&ordering=customer'
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['count'], 1)

        detail = self.client.get(f'/api/payments-received/{payment.pk}/')
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()['customer_email'], 'customer@example.test')
        self.assertEqual(detail.json()['party_details']['name'], 'Actual Customer')
        self.assertEqual(detail.json()['party_details']['city'], 'Kochi')
        self.assertEqual(detail.json()['party_details']['pincode'], '682001')

        invalid = self.client.get('/api/payments-received/?date_from=not-a-date')
        self.assertEqual(invalid.status_code, 400)

    def test_payment_receipt_render_uses_selected_payment_template(self):
        payment = PaymentReceived.objects.create(
            organization=self.organization,
            customer=self.customer,
            number='PR-TEMPLATE-100',
            date=date(2026, 11, 30),
            amount=Decimal('200.00'),
        )
        templates = self.client.get(
            '/api/pdf-templates/?module=payments-received'
        ).json()['templates']
        selected = templates[0]
        with patch(
            'books.api.pdf_template_engine.render_document_pdf',
            return_value=b'%PDF-selected-payment-template',
        ) as render_pdf:
            response = self.client.get(
                f'/api/pdf-templates/payments-received/{payment.pk}/render/?template_id={selected["id"]}'
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, b'%PDF-selected-payment-template')
        self.assertEqual(response['X-Frame-Options'], 'SAMEORIGIN')
        self.assertEqual(render_pdf.call_args.args[0].pk, payment.pk)
        self.assertEqual(render_pdf.call_args.args[1], 'payments-received')
        self.assertEqual(render_pdf.call_args.args[3].pk, selected['id'])

    def test_canvas_renderer_renders_every_supported_module_sample(self):
        configuration = pdf_templates.default_configuration()
        configuration['layout_mode'] = 'canvas'
        template = SimpleNamespace(configuration=configuration)
        for module, _label in PDFTemplate.MODULES:
            if module == 'customer-statements':
                statement = {
                    'customer': {'id': self.customer.pk, 'name': self.customer.name},
                    'start': date(2026, 1, 1),
                    'end': date(2026, 1, 31),
                    'opening_balance': Decimal('100.00'),
                    'closing_balance': Decimal('200.00'),
                    'outstanding_total': Decimal('200.00'),
                    'results': [{
                        'date': date(2026, 1, 15),
                        'type': 'Invoice',
                        'number': 'INV-001',
                        'reference': '',
                        'debit': Decimal('100.00'),
                        'credit': Decimal('0.00'),
                        'balance': Decimal('200.00'),
                    }],
                }
                document = pdf_templates.render_customer_statement_pdf(
                    statement, self.organization, template,
                )
            else:
                document = pdf_templates.render_document_pdf(
                    api._pdf_theme_sample_document(self.organization, module),
                    module,
                    self.organization,
                    template,
                )
            self.assertTrue(document.startswith(b'%PDF-'), module)

    def test_canvas_layout_paginates_long_item_tables(self):
        configuration = pdf_templates.default_configuration()
        configuration['layout_mode'] = 'canvas'
        document_data = api._pdf_theme_sample_document(self.organization, 'quotes')
        document_data.lines_data = [{
            'description': f'Long-table service line {index} with a full-width explanatory description.',
            'quantity': '1',
            'rate': '10.00',
            'tax_amount': '1.80',
            'line_total': '11.80',
        } for index in range(80)]
        rendered = pdf_templates.render_document_pdf(
            document_data,
            'quotes',
            self.organization,
            SimpleNamespace(configuration=configuration),
        )
        self.assertGreater(len(re.findall(rb'/Type\s*/Page\b', rendered)), 1)

    def test_customer_statement_pdf_uses_its_template(self):
        image_bytes = io.BytesIO()
        PILImage.new('RGB', (32, 16), color='blue').save(image_bytes, format='PNG')
        logo_data = 'data:image/png;base64,' + base64.b64encode(image_bytes.getvalue()).decode('ascii')
        configuration = pdf_templates.default_configuration()
        configuration.update({
            'layout_mode': 'canvas',
            'logo_mode': 'custom',
            'logo_data': logo_data,
        })
        created = self.client.post('/api/pdf-templates/', data={
            'name': 'Customer Statement Template',
            'module_type': 'customer-statements',
            'configuration': configuration,
        }, content_type='application/json')
        self.assertEqual(created.status_code, 201)
        template_id = created.json()['template']['id']
        filename_settings = self.client.put(
            '/api/pdf-templates/export-filename/',
            data={
                'module_type': 'customer-statements',
                'pattern': '{document}-{customer}-{start_date}-{end_date}',
            },
            content_type='application/json',
        )
        self.assertEqual(filename_settings.status_code, 200)

        statement_url = (
            f'/api/pdf-templates/customer-statements/{self.customer.pk}/render/'
            '?start=2026-01-01&end=2026-01-31'
        )
        preview = self.client.post(
            statement_url,
            data={'configuration': configuration},
            content_type='application/json',
        )
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(preview['Content-Type'], 'application/pdf')
        self.assertTrue(preview.content.startswith(b'%PDF-'))
        self.assertGreater(len(preview.content), 1000)

        download = self.client.get(
            '/api/reports/customer-statement/'
            f'?customer={self.customer.pk}&start=2026-01-01&end=2026-01-31'
            f'&export=pdf&template_id={template_id}'
        )
        self.assertEqual(download.status_code, 200)
        self.assertEqual(download['Content-Type'], 'application/pdf')
        self.assertIn('attachment;', download['Content-Disposition'])
        self.assertIn(
            'filename="customer-statements-actual-customer-2026-01-01-2026-01-31.pdf"',
            download['Content-Disposition'],
        )
        self.assertTrue(download.content.startswith(b'%PDF-'))
        self.assertGreater(len(download.content), 1000)

    def test_configuration_rejects_invalid_values_and_formats_indian_currency(self):
        with self.assertRaises(ValidationError):
            pdf_templates.validate_configuration({'primary_color': 'blue'})
        config = pdf_templates.validate_configuration({
            'page_size': 'Custom',
            'custom_page_size': {'width': 200, 'height': 300},
            'columns': ['description', 'quantity', 'total'],
            'column_widths': {'description': 50, 'quantity': 20, 'total': 30},
            'column_alignments': {'description': 'center', 'quantity': 'right', 'total': 'left'},
            'heading_size': 18,
            'table_padding': 4,
            'section_spacing_mm': 12,
            'margins': {'top': 10},
        })
        self.assertEqual(config['custom_page_size']['width'], 200)
        self.assertEqual(config['margins']['right'], 14)
        self.assertEqual(config['column_widths']['description'], 50)
        self.assertEqual(config['column_alignments']['quantity'], 'right')
        self.assertEqual(config['heading_size'], 18)

    def test_background_header_footer_and_payment_stub_settings_render(self):
        invoice = Invoice.objects.create(
            organization=self.organization,
            customer=self.customer,
            number='INV-PDF-STUB',
            date=date(2026, 11, 20),
            due_date=date(2026, 12, 20),
            place_of_supply='Kerala',
            status='sent',
            total=Decimal('300.00'),
        )
        image_bytes = io.BytesIO()
        PILImage.new('RGB', (32, 16), color='white').save(image_bytes, format='PNG')
        background_image = 'data:image/png;base64,' + base64.b64encode(
            image_bytes.getvalue(),
        ).decode('ascii')
        configuration = pdf_templates.default_configuration()
        configuration.update({
            'page_background_image': background_image,
            'page_background_image_mode': 'contain',
            'header_text': 'Invoice {number}',
            'header_font_size': 12,
            'header_bold': True,
            'header_page_mode': 'except_first',
            'footer_font_size': 9,
            'footer_alignment': 'center',
            'footer_page_number_format': 'page_of_total',
            'address_format': 'single_line',
            'payment_stub_enabled': True,
        })
        validated = pdf_templates.validate_configuration(configuration)
        self.assertEqual(validated['page_background_image'], background_image)
        self.assertEqual(validated['footer_page_number_format'], 'page_of_total')
        self.assertTrue(validated['payment_stub_enabled'])

        flow_pdf = pdf_templates.render_document_pdf(
            invoice, 'invoices', self.organization,
            SimpleNamespace(configuration=validated),
        )
        canvas_configuration = {**validated, 'layout_mode': 'canvas'}
        canvas_pdf = pdf_templates.render_document_pdf(
            invoice, 'invoices', self.organization,
            SimpleNamespace(configuration=canvas_configuration),
        )
        for rendered in (flow_pdf, canvas_pdf):
            self.assertTrue(rendered.startswith(b'%PDF-'))
            self.assertGreater(len(re.findall(rb'/Type\s*/Page\b', rendered)), 1)
        self.assertEqual(pdf_templates._money(Decimal('1234567.89'), 'INR'), 'INR 12,34,567.89')
        with self.assertRaises(ValidationError):
            pdf_templates.validate_configuration({'column_widths': {'total': 100}})
        with self.assertRaises(ValidationError):
            pdf_templates.validate_configuration({'column_alignments': {'total': 'justify'}})
        self.assertEqual(pdf_templates._label('ml', 'Invoice'), 'ഇൻവോയ്സ്')

    def test_localized_pdf_renders_when_script_font_is_installed(self):
        configuration = pdf_templates.default_configuration()
        configuration['language'] = 'ml'
        template = PDFTemplate.objects.create(
            organization=self.organization,
            name='Malayalam Quote',
            module_type='quotes',
            configuration=configuration,
        )
        try:
            rendered = pdf_templates.render_document_pdf(
                self.quote, 'quotes', self.organization, template,
            )
        except ValidationError as error:
            if 'font is unavailable' in str(error) or 'HarfBuzz shaping' in str(error):
                self.skipTest(str(error))
            raise
        self.assertTrue(rendered.startswith(b'%PDF-'))

    def test_templates_are_scoped_to_the_active_organization(self):
        template = self.client.get('/api/pdf-templates/').json()['templates'][0]
        user_model = get_user_model()
        other_user = user_model.objects.create_user(username='other-pdf-admin', password='test-password')
        other_organization = Organization.objects.create(name='Other Template Co')
        UserProfile.objects.create(
            user=other_user, organization=other_organization, role=UserProfile.ADMIN,
        )
        self.client.force_login(other_user)
        response = self.client.get(f'/api/pdf-templates/{template["id"]}/')
        self.assertEqual(response.status_code, 404)

    def test_theme_gallery_preview_and_application_preserve_template_mapping(self):
        response = self.client.get('/api/pdf-template-themes/')
        self.assertEqual(response.status_code, 200)
        themes = response.json()['themes']
        self.assertEqual(len(themes), 29)
        self.assertTrue(all(theme['is_system'] for theme in themes))
        theme = next(item for item in themes if item['theme_key'] == 'corporate-blue')
        self.assertEqual(theme['category'], 'professional')

        preview = self.client.get(
            f'/api/pdf-template-themes/{theme["id"]}/preview/?module=quotes',
        )
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(preview['Content-Type'], 'application/pdf')
        self.assertTrue(preview.content.startswith(b'%PDF-'))

        template = self.client.get('/api/pdf-templates/?module=quotes').json()['templates'][0]
        saved = PDFTemplate.objects.get(pk=template['id'])
        configuration = dict(saved.configuration)
        configuration['visibility'] = {**configuration['visibility'], 'terms': False}
        configuration['columns'] = ['description', 'quantity', 'total']
        saved.configuration = configuration
        saved.save(update_fields=['configuration', 'updated_at'])

        applied = self.client.post(
            f'/api/pdf-template-themes/{theme["id"]}/apply/',
            data={'module_type': 'quotes', 'template_id': saved.pk},
            content_type='application/json',
        )
        self.assertEqual(applied.status_code, 200)
        saved.refresh_from_db()
        self.assertEqual(saved.theme_id, theme['id'])
        self.assertEqual(saved.configuration['primary_color'], '#1D4ED8')
        self.assertEqual(saved.configuration['columns'], ['description', 'quantity', 'total'])
        self.assertFalse(saved.configuration['visibility']['terms'])

        applied_as_new = self.client.post(
            f'/api/pdf-template-themes/{theme["id"]}/apply/',
            data={
                'module_type': 'quotes',
                'apply_as_new': True,
                'source_template_id': saved.pk,
                'name': 'Corporate Quote',
            },
            content_type='application/json',
        )
        self.assertEqual(applied_as_new.status_code, 201)
        new_template = PDFTemplate.objects.get(pk=applied_as_new.json()['template']['id'])
        self.assertEqual(new_template.configuration['columns'], ['description', 'quantity', 'total'])
        self.assertEqual(new_template.theme_id, theme['id'])

    def test_theme_sample_preview_renders_all_supported_transaction_modules(self):
        theme = self.client.get('/api/pdf-template-themes/').json()['themes'][0]
        for module in ('quotes', 'sales-orders', 'invoices', 'recurring-invoices', 'purchase-orders', 'bills'):
            response = self.client.get(
                f'/api/pdf-template-themes/{theme["id"]}/preview/?module={module}',
            )
            self.assertEqual(response.status_code, 200, module)
            self.assertTrue(response.content.startswith(b'%PDF-'), module)

    def test_convosis_template_and_template_logo_visibility(self):
        themes = self.client.get('/api/pdf-template-themes/').json()['themes']
        convosis = next(theme for theme in themes if theme['theme_key'] == 'convosis-template')
        self.assertEqual(convosis['name'], 'Convosis Template')
        self.assertEqual(convosis['configuration']['layout_variant'], 'convosis_invoice')

        preview = self.client.get(
            f'/api/pdf-template-themes/{convosis["id"]}/preview/?module=invoices',
        )
        self.assertEqual(preview.status_code, 200)
        self.assertTrue(preview.content.startswith(b'%PDF-'))

        self.client.get('/api/pdf-templates/')
        template = PDFTemplate.objects.get(
            organization=self.organization,
            module_type='quotes',
        )
        template.configuration = pdf_templates.validate_configuration({
            **template.configuration,
            'layout_variant': 'convosis_invoice',
            'logo_source': 'organization',
            'show_logo': False,
            'logo_width_mm': 32,
            'logo_height_mm': 18,
            'logo_position': 'top-right',
            'logo_alignment': 'right',
            'logo_offset_x_mm': 5,
            'logo_offset_y_mm': -3,
            'watermark_text': 'PARTIAL',
        })
        template.save(update_fields=['configuration', 'updated_at'])
        live_preview = self.client.post(
            f'/api/pdf-templates/quotes/{self.quote.pk}/render/',
            data={'configuration': template.configuration},
            content_type='application/json',
        )
        self.assertEqual(live_preview.status_code, 200)
        self.assertTrue(live_preview.content.startswith(b'%PDF-'))
        template.refresh_from_db()
        self.assertFalse(template.configuration['show_logo'])
        self.assertEqual(template.configuration['logo_position'], 'top-right')
        self.assertEqual(template.configuration['logo_alignment'], 'right')
        self.assertEqual(template.configuration['logo_width_mm'], 32)
        self.assertEqual(template.configuration['logo_height_mm'], 18)
        self.assertEqual(template.configuration['logo_offset_x_mm'], 5)
        self.assertEqual(template.configuration['logo_offset_y_mm'], -3)

    def test_free_logo_position_is_validated_and_rendered_at_saved_coordinates(self):
        image_buffer = io.BytesIO()
        PILImage.new('RGB', (100, 50), color='blue').save(image_buffer, format='PNG')
        logo_data = 'data:image/png;base64,' + base64.b64encode(image_buffer.getvalue()).decode('ascii')
        configuration = pdf_templates.validate_configuration({
            **pdf_templates.default_configuration(),
            'logo_source': 'custom',
            'logo_data': logo_data,
            'logo_placement_mode': 'free',
            'logo_x_mm': 20,
            'logo_y_mm': 30,
            'logo_width_mm': 32,
            'logo_height_mm': 18,
            'logo_maintain_aspect_ratio': True,
        })
        template = PDFTemplate(
            organization=self.organization,
            name='Freely Positioned Logo',
            module_type='quotes',
            configuration=configuration,
        )
        draw_calls = []
        from reportlab.pdfgen.canvas import Canvas
        original_draw_image = Canvas.drawImage

        def capture_draw_image(canvas, image, x, y, width=None, height=None, **kwargs):
            draw_calls.append((x, y, width, height))
            return original_draw_image(canvas, image, x, y, width, height, **kwargs)

        with patch.object(Canvas, 'drawImage', new=capture_draw_image):
            rendered = pdf_templates.render_document_pdf(
                self.quote, 'quotes', self.organization, template,
            )

        self.assertTrue(rendered.startswith(b'%PDF-'))
        self.assertEqual(len(draw_calls), 1)
        x, y, width, height = draw_calls[0]
        self.assertAlmostEqual(x, 20 * mm)
        self.assertAlmostEqual(width, 32 * mm)
        self.assertAlmostEqual(height, 16 * mm)
        self.assertAlmostEqual(y, (297 - 30 - 16) * mm)
        with self.assertRaises(ValidationError):
            pdf_templates.validate_configuration({
                **configuration,
                'logo_x_mm': 190,
            })

    def test_custom_theme_crud_default_and_organization_isolation(self):
        system = next(
            theme for theme in self.client.get('/api/pdf-template-themes/').json()['themes']
            if theme['theme_key'] == 'corporate-blue'
        )
        created = self.client.post('/api/pdf-template-themes/', data={
            'name': 'My Custom Theme',
            'category': 'modern',
            'description': 'Organization-specific theme',
            'module_compatibility': ['quotes', 'invoices'],
            'configuration': {'primary_color': '#123456', 'footer_style': 'minimal'},
        }, content_type='application/json')
        self.assertEqual(created.status_code, 201)
        theme_id = created.json()['theme']['id']
        self.assertFalse(created.json()['theme']['is_system'])
        self.assertEqual(created.json()['theme']['configuration']['primary_color'], '#123456')

        duplicate = self.client.post(
            f'/api/pdf-template-themes/{theme_id}/duplicate/',
            data={'name': 'My Custom Theme Copy'},
            content_type='application/json',
        )
        self.assertEqual(duplicate.status_code, 201)
        updated = self.client.patch(
            f'/api/pdf-template-themes/{theme_id}/',
            data={'name': 'Updated Theme'},
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200)

        self.client.get('/api/pdf-templates/')
        set_default = self.client.post(
            f'/api/pdf-template-themes/{system["id"]}/default/',
            data={},
            content_type='application/json',
        )
        self.assertEqual(set_default.status_code, 200)
        self.assertTrue(set_default.json()['theme']['is_default'])
        self.assertEqual(
            PDFTemplateTheme.objects.filter(
                organization=self.organization, is_default=True,
            ).count(),
            1,
        )
        default_template = PDFTemplate.objects.get(
            organization=self.organization, module_type='quotes', is_default=True,
        )
        self.assertEqual(default_template.configuration['primary_color'], '#1D4ED8')
        self.assertEqual(default_template.theme_id, set_default.json()['theme']['id'])

        other_user = get_user_model().objects.create_user(
            username='theme-other-admin', password='test-password',
        )
        other_organization = Organization.objects.create(name='Other Theme Co')
        UserProfile.objects.create(
            user=other_user, organization=other_organization, role=UserProfile.ADMIN,
        )
        self.client.force_login(other_user)
        response = self.client.get(f'/api/pdf-template-themes/{theme_id}/')
        self.assertEqual(response.status_code, 404)

    def test_recurring_profile_template_is_inherited_by_generated_invoice(self):
        invoice_template = self.client.get('/api/pdf-templates/?module=invoices').json()['templates'][0]
        template = PDFTemplate.objects.get(pk=invoice_template['id'])
        profile = RecurringInvoice.objects.create(
            organization=self.organization,
            profile_name='Monthly template profile',
            customer=self.customer,
            frequency='monthly',
            start_date=date(2026, 12, 1),
            next_date=date(2026, 12, 1),
            invoice_pdf_template=template,
            subtotal=Decimal('1000.00'),
            total=Decimal('1000.00'),
        )
        update = self.client.put(
            f'/api/recurring-invoices/{profile.pk}/',
            data=json.dumps({'invoice_pdf_template_id': template.pk}),
            content_type='application/json',
        )
        self.assertEqual(update.status_code, 200)
        profile.refresh_from_db()
        self.assertEqual(profile.invoice_pdf_template_id, template.pk)

        invoice = services.generate_invoice_from_recurring_profile(profile, user=self.user)
        self.assertEqual(invoice.pdf_template_id, template.pk)

        with patch('books.api.pdf_template_engine.render_document_pdf', return_value=b'%PDF-test') as render_pdf:
            response = self.client.get(f'/api/pdf-templates/invoices/{invoice.pk}/render/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, b'%PDF-test')
        self.assertEqual(render_pdf.call_args.args[3].pk, template.pk)
