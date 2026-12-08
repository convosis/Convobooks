import csv
import io
import json
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone

from . import services
from .models import (
    AuditLog,
    AssemblyRecord,
    Brand,
    CompositeItem,
    Customer,
    Invoice,
    InvoiceLine,
    Item,
    Manufacturer,
    Organization,
    StockMovement,
    UserProfile,
)


class CompositeItemApiTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(name='Composite Test Org')
        user_model = get_user_model()
        self.user = user_model.objects.create_user(
            username='composite-admin',
            email='composite-admin@example.com',
            password='test-password',
        )
        UserProfile.objects.create(
            user=self.user,
            organization=self.organization,
            role=UserProfile.ADMIN,
        )
        services.ensure_default_accounts(self.organization)
        self.client.force_login(self.user)
        self.component = Item.objects.create(
            organization=self.organization,
            name='Component A',
            sku='CMP-COMP-A',
            item_type=Item.GOODS,
            track_inventory=True,
            stock=Decimal('12.000'),
            purchase_price=Decimal('20.00'),
            selling_price=Decimal('30.00'),
        )
        StockMovement.objects.create(
            organization=self.organization,
            item=self.component,
            date=timezone.localdate(),
            kind='opening',
            change=Decimal('12.000'),
            balance_after=Decimal('12.000'),
            reference='CMP-OPENING-A',
        )

    def composite_payload(self, **overrides):
        payload = {
            'name': 'Finished Assembly',
            'sku': 'CMP-FINISHED-A',
            'composition_type': 'assembly',
            'unit': 'pcs',
            'selling_price': '55.00',
            'purchase_price': '0',
            'gst_rate': '18',
            'inter_state_gst_rate': '18',
            'tax_preference': 'taxable',
            'components': [{'item_id': self.component.pk, 'quantity': '2'}],
        }
        payload.update(overrides)
        return payload

    def create_composite(self, **overrides):
        response = self.client.post(
            '/api/composite-items/',
            data=json.dumps(self.composite_payload(**overrides)),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()

    def test_create_composite_persists_components_and_custom_attributes(self):
        manufacturer = Manufacturer.objects.create(
            organization=self.organization, name='Northwind Manufacturing',
        )
        brand = Brand.objects.create(organization=self.organization, name='Northwind')
        response = self.create_composite(
            manufacturer_id=manufacturer.pk,
            brand_id=brand.pk,
            returnable=False,
            upc='012345678905',
            purchase_description='Purchase note',
            inventory_tracking='none',
        )
        composite = CompositeItem.objects.get(item_id=response['id'])
        self.assertEqual(composite.composition_type, CompositeItem.ASSEMBLY)
        self.assertEqual(composite.manufacturer, manufacturer)
        self.assertEqual(composite.brand, brand)
        self.assertFalse(composite.returnable)
        self.assertEqual(composite.upc, '012345678905')
        self.assertEqual(composite.components.get().quantity, Decimal('2'))
        self.assertEqual(Decimal(response['components'][0]['selling_price']), Decimal('30.00'))

    def test_composite_create_and_update_are_available_in_audit_history(self):
        created = self.create_composite()
        updated_response = self.client.put(
            f"/api/composite-items/{created['id']}/",
            data=json.dumps(self.composite_payload(name='Updated Assembly')),
            content_type='application/json',
        )
        self.assertEqual(updated_response.status_code, 200, updated_response.content)

        logs = AuditLog.objects.filter(
            organization=self.organization,
            entity_type='CompositeItem',
            entity_id=str(created['id']),
        )
        self.assertEqual(
            list(logs.order_by('action').values_list('action', flat=True)),
            ['create', 'update'],
        )
        history_response = self.client.get(
            f"/api/audit-logs/?entity_type=CompositeItem&q={created['id']}&page_size=100",
        )
        self.assertEqual(history_response.status_code, 200, history_response.content)
        history = history_response.json().get('results', [])
        self.assertEqual(
            {event['action'] for event in history if event['entity_id'] == str(created['id'])},
            {'create', 'update'},
        )

    def test_composite_exports_round_trip_component_definitions(self):
        self.create_composite()

        for export_format, extension in (('csv', 'csv'), ('xlsx', 'xlsx'), ('xls', 'xls')):
            with self.subTest(export_format=export_format):
                response = self.client.get(f'/api/composite-items/?export={export_format}')
                self.assertEqual(response.status_code, 200, response.content)
                self.assertIn(f'composite-items.{extension}', response['Content-Disposition'])
                parsed = services.parse_import_file(
                    io.BytesIO(response.content),
                    f'composite-items.{extension}',
                )
                self.assertEqual(parsed['total_rows'], 1)
                components = json.loads(parsed['records'][0]['Associated Items JSON'])
                self.assertEqual(components, [{
                    'sku': self.component.sku,
                    'name': self.component.name,
                    'quantity': '2.000',
                }])

    def test_composite_csv_import_resolves_associated_items_by_sku(self):
        csv_buffer = io.StringIO()
        writer = csv.writer(csv_buffer)
        writer.writerow([
            'Name', 'Composition Type', 'SKU', 'Selling Price', 'Purchase Price',
            'GST %', 'Inter-state GST %', 'Associated Items JSON', 'Returnable',
        ])
        writer.writerow([
            'Imported Assembly', 'assembly', 'CMP-IMPORTED-A', '55.00', '0',
            '18', '18',
            json.dumps([{'sku': self.component.sku, 'quantity': '2'}]),
            'false',
        ])
        upload = SimpleUploadedFile(
            'composite-items.csv',
            csv_buffer.getvalue().encode('utf-8'),
            content_type='text/csv',
        )

        response = self.client.post(
            '/api/composite-items/',
            {'file': upload, 'duplicate_mode': 'skip'},
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['imported'], 1)
        imported = CompositeItem.objects.get(item__sku='CMP-IMPORTED-A')
        self.assertFalse(imported.returnable)
        self.assertEqual(imported.components.get().component, self.component)

    def test_create_rejects_cross_organization_component_and_self_reference(self):
        other_org = Organization.objects.create(name='Other Composite Org')
        foreign_item = Item.objects.create(
            organization=other_org,
            name='Foreign Component',
            sku='CMP-FOREIGN',
            item_type=Item.GOODS,
            track_inventory=True,
        )
        foreign_response = self.client.post(
            '/api/composite-items/',
            data=json.dumps(self.composite_payload(
                sku='CMP-FOREIGN-TARGET',
                components=[{'item_id': foreign_item.pk, 'quantity': '1'}],
            )),
            content_type='application/json',
        )
        self.assertEqual(foreign_response.status_code, 400, foreign_response.content)

        existing = self.create_composite(sku='CMP-SELF-BASE')
        bad_response = self.client.put(
            f"/api/composite-items/{existing['id']}/",
            data=json.dumps(self.composite_payload(
                name='Self Referencing Assembly',
                sku='CMP-SELF-BASE',
                components=[{'item_id': existing['id'], 'quantity': '1'}],
            )),
            content_type='application/json',
        )
        self.assertEqual(bad_response.status_code, 400, bad_response.content)

    def test_composite_details_are_organization_scoped(self):
        other_org = Organization.objects.create(name='Other Composite Details Org')
        foreign_item = Item.objects.create(
            organization=other_org,
            name='Private Composite',
            sku='CMP-PRIVATE-ORG',
            item_type=Item.GOODS,
            track_inventory=True,
        )
        CompositeItem.objects.create(
            item=foreign_item,
            composition_type=CompositeItem.ASSEMBLY,
        )
        response = self.client.get(f'/api/composite-items/{foreign_item.pk}/')
        self.assertEqual(response.status_code, 404, response.content)

    def test_composite_creation_rejects_bad_quantities_and_accounts(self):
        for index, quantity in enumerate(('0', '-1', '1.0001')):
            response = self.client.post(
                '/api/composite-items/',
                data=json.dumps(self.composite_payload(
                    sku=f'CMP-BAD-QTY-{index}',
                    components=[{'item_id': self.component.pk, 'quantity': quantity}],
                )),
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 400, response.content)
        invalid_account = self.client.post(
            '/api/composite-items/',
            data=json.dumps(self.composite_payload(
                sku='CMP-BAD-ACCOUNT',
                sales_account='Not a real account',
            )),
            content_type='application/json',
        )
        self.assertEqual(invalid_account.status_code, 400, invalid_account.content)

    def test_composite_updates_reject_indirect_cycles(self):
        first = self.create_composite(sku='CMP-CYCLE-A', name='Cycle A')
        second = self.create_composite(sku='CMP-CYCLE-B', name='Cycle B')
        first_update = self.client.put(
            f"/api/composite-items/{first['id']}/",
            data=json.dumps(self.composite_payload(
                sku='CMP-CYCLE-A',
                name='Cycle A',
                components=[{'item_id': second['id'], 'quantity': '1'}],
            )),
            content_type='application/json',
        )
        self.assertEqual(first_update.status_code, 200, first_update.content)
        second_update = self.client.put(
            f"/api/composite-items/{second['id']}/",
            data=json.dumps(self.composite_payload(
                sku='CMP-CYCLE-B',
                name='Cycle B',
                components=[{'item_id': first['id'], 'quantity': '1'}],
            )),
            content_type='application/json',
        )
        self.assertEqual(second_update.status_code, 400, second_update.content)

    def test_assembly_consumes_components_posts_balanced_journal_and_is_idempotent(self):
        composite = self.create_composite()
        payload = {'quantity': '3', 'date': timezone.localdate().isoformat()}
        headers = {'HTTP_IDEMPOTENCY_KEY': 'assemble-finished-a'}
        first = self.client.post(
            f"/api/composite-items/{composite['id']}/assemble/",
            data=json.dumps(payload),
            content_type='application/json',
            **headers,
        )
        self.assertEqual(first.status_code, 200, first.content)
        record_id = first.json()['assembly']['id']
        record = AssemblyRecord.objects.get(pk=record_id)
        self.component.refresh_from_db()
        finished = Item.objects.get(pk=composite['id'])
        self.assertEqual(self.component.stock, Decimal('6.000'))
        self.assertEqual(finished.stock, Decimal('3.000'))
        self.assertEqual(record.total_cost, Decimal('120.00'))
        self.assertTrue(record.journal_id)
        self.assertEqual(
            sum(row.debit for row in record.journal.items.all()),
            sum(row.credit for row in record.journal.items.all()),
        )

        repeated = self.client.post(
            f"/api/composite-items/{composite['id']}/assemble/",
            data=json.dumps(payload),
            content_type='application/json',
            **headers,
        )
        self.assertEqual(repeated.status_code, 200, repeated.content)
        self.assertEqual(AssemblyRecord.objects.filter(composite_id=record.composite_id).count(), 1)
        self.component.refresh_from_db()
        finished.refresh_from_db()
        self.assertEqual(self.component.stock, Decimal('6.000'))
        self.assertEqual(finished.stock, Decimal('3.000'))

        mismatched_retry = self.client.post(
            f"/api/composite-items/{composite['id']}/assemble/",
            data=json.dumps({
                'quantity': '2',
                'date': timezone.localdate().isoformat(),
            }),
            content_type='application/json',
            **headers,
        )
        self.assertEqual(mismatched_retry.status_code, 409)
        self.component.refresh_from_db()
        self.assertEqual(self.component.stock, Decimal('6.000'))

    def test_failed_assembly_rolls_back_all_stock_and_records(self):
        composite = self.create_composite()
        response = self.client.post(
            f"/api/composite-items/{composite['id']}/assemble/",
            data=json.dumps({'quantity': '7', 'date': timezone.localdate().isoformat()}),
            content_type='application/json',
            HTTP_IDEMPOTENCY_KEY='insufficient-components',
        )
        self.assertEqual(response.status_code, 400, response.content)
        self.component.refresh_from_db()
        finished = Item.objects.get(pk=composite['id'])
        self.assertEqual(self.component.stock, Decimal('12.000'))
        self.assertEqual(finished.stock, Decimal('0.000'))
        self.assertFalse(AssemblyRecord.objects.exists())
        self.assertEqual(
            StockMovement.objects.filter(reference__startswith='ASM').count(),
            0,
        )

    def test_assembly_reversal_restores_component_stock_and_journal(self):
        composite = self.create_composite(purchase_price='8.00')
        created = self.client.post(
            f"/api/composite-items/{composite['id']}/assemble/",
            data=json.dumps({'quantity': '2', 'date': timezone.localdate().isoformat()}),
            content_type='application/json',
            HTTP_IDEMPOTENCY_KEY='assembly-to-reverse',
        )
        self.assertEqual(created.status_code, 200, created.content)
        record_id = created.json()['assembly']['id']
        reversed_response = self.client.post(
            f'/api/assemblies/{record_id}/reverse/',
            data=json.dumps({'reason': 'QA reversal'}),
            content_type='application/json',
        )
        self.assertEqual(reversed_response.status_code, 200, reversed_response.content)
        self.component.refresh_from_db()
        finished = Item.objects.get(pk=composite['id'])
        record = AssemblyRecord.objects.get(pk=record_id)
        self.assertEqual(record.status, 'reversed')
        self.assertTrue(record.reversal_journal_id)
        self.assertEqual(self.component.stock, Decimal('12.000'))
        self.assertEqual(finished.stock, Decimal('0.000'))
        self.assertEqual(record.previous_purchase_price, Decimal('8.00'))
        self.assertEqual(finished.purchase_price, Decimal('8.00'))
        second_reversal = self.client.post(
            f'/api/assemblies/{record_id}/reverse/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(second_reversal.status_code, 409)

    def test_kit_availability_and_sale_requirements_expand_to_components(self):
        response = self.create_composite(
            sku='CMP-KIT-A',
            name='Kit A',
            composition_type='kit',
            components=[{'item_id': self.component.pk, 'quantity': '3'}],
        )
        kit_profile = CompositeItem.objects.get(item_id=response['id'])
        kit = Item.objects.get(pk=response['id'])
        self.assertEqual(services.get_composite_available_stock(kit_profile), Decimal('4.000'))

        requirements = services._expand_stock_requirements(kit, Decimal('2'))
        self.assertEqual(
            [(item.pk, quantity) for item, quantity in requirements],
            [(self.component.pk, Decimal('6'))],
        )
        nested_kit = self.create_composite(
            sku='CMP-NESTED-KIT',
            name='Nested Kit',
            composition_type='kit',
            components=[{'item_id': self.component.pk, 'quantity': '1'}],
        )
        outer_kit = self.create_composite(
            sku='CMP-OUTER-KIT',
            name='Outer Kit',
            composition_type='kit',
            components=[
                {'item_id': nested_kit['id'], 'quantity': '1'},
                {'item_id': self.component.pk, 'quantity': '1'},
            ],
        )
        outer_profile = CompositeItem.objects.get(item_id=outer_kit['id'])
        self.assertEqual(services.get_composite_available_stock(outer_profile), Decimal('6.000'))

    def test_assembly_cannot_use_non_stocked_kit_as_component(self):
        kit = self.create_composite(
            sku='CMP-KIT-COMPONENT',
            name='Kit Component',
            composition_type='kit',
        )
        response = self.client.post(
            '/api/composite-items/',
            data=json.dumps(self.composite_payload(
                sku='CMP-ASSEMBLY-WITH-KIT',
                components=[{'item_id': kit['id'], 'quantity': '1'}],
            )),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400, response.content)

    def test_fifo_assembly_is_refused_without_cost_layers(self):
        composite = self.create_composite()
        CompositeItem.objects.filter(item_id=composite['id']).update(valuation_method='fifo')
        response = self.client.post(
            f"/api/composite-items/{composite['id']}/assemble/",
            data=json.dumps({'quantity': '1', 'date': timezone.localdate().isoformat()}),
            content_type='application/json',
            HTTP_IDEMPOTENCY_KEY='unsupported-fifo-assembly',
        )
        self.assertEqual(response.status_code, 409, response.content)
        self.component.refresh_from_db()
        self.assertEqual(self.component.stock, Decimal('12.000'))
        self.assertFalse(AssemblyRecord.objects.exists())

    def test_unsupported_fifo_and_serial_tracking_cannot_be_enabled(self):
        for field, value in (
            ('valuation_method', 'fifo'),
            ('inventory_tracking', 'serial'),
            ('inventory_tracking', 'batch'),
        ):
            payload = self.composite_payload(**{field: value, 'sku': f'CMP-UNSUPPORTED-{value.upper()}-{field}'})
            response = self.client.post(
                '/api/composite-items/',
                data=json.dumps(payload),
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 409, response.content)

    def test_item_valuation_cannot_change_after_stock_transactions(self):
        composite = self.create_composite(opening_stock='1')
        CompositeItem.objects.filter(item_id=composite['id']).update(valuation_method='fifo')
        update = self.composite_payload(valuation_method='weighted_average')
        response = self.client.put(
            f"/api/composite-items/{composite['id']}/",
            data=json.dumps(update),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 409, response.content)

    def test_kit_invoice_journal_posts_component_cost_and_inventory_relief(self):
        kit = self.create_composite(
            sku='CMP-KIT-COGS',
            name='Kit COGS',
            composition_type='kit',
            components=[{'item_id': self.component.pk, 'quantity': '3'}],
        )
        customer = Customer.objects.create(
            organization=self.organization,
            name='Composite Test Customer',
        )
        invoice = Invoice.objects.create(
            organization=self.organization,
            customer=customer,
            number='CMP-INV-COGS-001',
            date=timezone.localdate(),
            due_date=timezone.localdate(),
            place_of_supply='Kerala',
            subtotal=Decimal('100.00'),
            cgst=Decimal('9.00'),
            sgst=Decimal('9.00'),
            total=Decimal('118.00'),
            gross_total=Decimal('118.00'),
        )
        InvoiceLine.objects.create(
            invoice=invoice,
            item_id=kit['id'],
            description='Kit sale',
            quantity=Decimal('2'),
            rate=Decimal('50.00'),
            taxable=Decimal('100.00'),
            tax_amount=Decimal('18.00'),
            line_total=Decimal('118.00'),
        )
        delete_response = self.client.delete(f"/api/composite-items/{kit['id']}/")
        self.assertEqual(delete_response.status_code, 409, delete_response.content)

        services.apply_stock(invoice, -1, 'sale', self.user)
        self.component.refresh_from_db()
        self.assertEqual(self.component.stock, Decimal('6.000'))
        services.apply_stock(invoice, +1, 'sale_void', self.user)
        self.component.refresh_from_db()
        self.assertEqual(self.component.stock, Decimal('12.000'))

        journal = services.post_invoice_journal(invoice, self.user)
        posted = list(journal.items.select_related('account'))
        self.assertEqual(
            sum(line.debit for line in posted),
            sum(line.credit for line in posted),
        )
        cost_line = next(line for line in posted if line.description.startswith('Cost of composite items'))
        inventory_line = next(line for line in posted if line.description.startswith('Composite inventory relieved'))
        self.assertEqual(cost_line.debit, Decimal('120.00'))
        self.assertEqual(inventory_line.credit, Decimal('120.00'))
        self.assertEqual(cost_line.account.account_type, 'expense')
        self.assertEqual(inventory_line.account.account_type, 'asset')
        reversal = services.post_invoice_void_journal(invoice, self.user)
        reversal_lines = list(reversal.items.select_related('account'))
        self.assertEqual(
            sum(line.debit for line in reversal_lines),
            sum(line.credit for line in reversal_lines),
        )
        self.assertTrue(any(
            line.credit == Decimal('120.00') and line.account == cost_line.account
            for line in reversal_lines
        ))
        self.assertTrue(any(
            line.debit == Decimal('120.00') and line.account == inventory_line.account
            for line in reversal_lines
        ))
