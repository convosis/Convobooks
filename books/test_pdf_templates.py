import base64
import io
import json
from datetime import date
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase
from PIL import Image

from . import pdf_templates, services
from .models import (
    Customer, Organization, PDFTemplate, PDFTemplateTheme, Quote, QuoteLine,
    RecurringInvoice, RetainerInvoice, UserProfile,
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
            organization=self.organization, name='Actual Customer', email='customer@example.test',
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
        self.assertEqual(len(templates), 13)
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
        self.assertEqual(pdf_templates._money(Decimal('1234567.89'), 'INR'), 'INR 12,34,567.89')
        with self.assertRaises(ValidationError):
            pdf_templates.validate_configuration({'column_widths': {'total': 100}})
        with self.assertRaises(ValidationError):
            pdf_templates.validate_configuration({'column_alignments': {'total': 'justify'}})
        self.assertEqual(pdf_templates._label('ml', 'Invoice'), 'ഇൻവോയ്സ്')

    def test_custom_logo_is_validated_persisted_and_used_by_pdf_rendering(self):
        image_bytes = io.BytesIO()
        Image.new('RGB', (32, 16), color='blue').save(image_bytes, format='PNG')
        logo_data = 'data:image/png;base64,' + base64.b64encode(image_bytes.getvalue()).decode('ascii')
        configuration = pdf_templates.default_configuration()
        configuration.update({
            'logo_mode': 'custom',
            'logo_data': logo_data,
            'logo_width_mm': 40,
            'logo_height_mm': 20,
            'logo_x_mm': 60,
            'logo_y_mm': 35,
            'logo_placement_mode': 'free',
            'logo_aspect_ratio': 2,
        })
        created = self.client.post('/api/pdf-templates/', data={
            'name': 'Uploaded Logo',
            'module_type': 'quotes',
            'configuration': configuration,
        }, content_type='application/json')
        self.assertEqual(created.status_code, 201)
        template_id = created.json()['template']['id']
        reopened = self.client.get(f'/api/pdf-templates/{template_id}/').json()['template']
        self.assertEqual(reopened['configuration']['logo_data'], logo_data)
        self.assertEqual(reopened['configuration']['logo_x_mm'], 60)
        self.assertEqual(reopened['configuration']['logo_y_mm'], 35)

        rendered = self.client.get(
            f'/api/pdf-templates/quotes/{self.quote.pk}/render/?template_id={template_id}',
        )
        self.assertEqual(rendered.status_code, 200)
        self.assertIn(b'/Subtype /Image', rendered.content)

        configuration['show_logo'] = False
        updated = self.client.patch(
            f'/api/pdf-templates/{template_id}/',
            data={'configuration': configuration},
            content_type='application/json',
        )
        self.assertEqual(updated.status_code, 200)
        hidden = self.client.get(
            f'/api/pdf-templates/quotes/{self.quote.pk}/render/?template_id={template_id}',
        )
        self.assertEqual(hidden.status_code, 200)
        self.assertNotIn(b'/Subtype /Image', hidden.content)

    def test_custom_logo_rejects_invalid_images_and_out_of_page_positions(self):
        configuration = pdf_templates.default_configuration()
        configuration.update({
            'logo_mode': 'custom',
            'logo_data': 'data:image/png;base64,Zm9v',
        })
        with self.assertRaises(ValidationError):
            pdf_templates.validate_configuration(configuration)

        configuration.update({
            'logo_mode': 'organization',
            'logo_data': '',
            'logo_x_mm': 205,
        })
        with self.assertRaises(ValidationError):
            pdf_templates.validate_configuration(configuration)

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
        self.assertEqual(len(themes), 28)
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
        for module, _label in PDFTemplate.MODULES:
            response = self.client.get(
                f'/api/pdf-template-themes/{theme["id"]}/preview/?module={module}',
            )
            self.assertEqual(response.status_code, 200, module)
            self.assertTrue(response.content.startswith(b'%PDF-'), module)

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

    def test_retainer_invoice_email_pdf_uses_its_default_template_when_available(self):
        self.client.get('/api/pdf-templates/')
        retainer = RetainerInvoice.objects.create(
            organization=self.organization,
            customer=self.customer,
            number='RET-PDF-100',
            date=date(2026, 11, 30),
            due_date=date(2026, 12, 30),
            place_of_supply='Kerala',
            subtotal=Decimal('1000.00'),
            total=Decimal('1000.00'),
        )
        with patch('books.pdf_templates.render_document_pdf', return_value=b'%PDF-retainer') as render_pdf:
            result = services.generate_retainer_invoice_pdf(retainer)
        self.assertEqual(result, b'%PDF-retainer')
        self.assertEqual(render_pdf.call_args.args[1], 'retainer-invoices')
