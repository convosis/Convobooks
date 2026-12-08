from decimal import Decimal
from django.test import TestCase
from django.utils import timezone
from django.contrib.auth import get_user_model
from django.db.models import ProtectedError

from books.models import (
    Organization, Warehouse, Item, StockMovement,
    StockTransfer, StockTransferLine, AuditLog, BusinessLocation, UserProfile
)
from books.api import StockTransferResource
from books import services
from books.cleaning import ApiError

User = get_user_model()

class StockTransferTestCase(TestCase):
    def setUp(self):
        self.org = Organization.get()
        self.user = User.objects.create_user(username='testinvuser', password='password123')
        
        # Create two warehouses
        self.wh_source = Warehouse.objects.create(
            organization=self.org,
            name='Central Depot',
            code='WH-CENTRAL',
            active=True
        )
        self.wh_dest = Warehouse.objects.create(
            organization=self.org,
            name='Retail Outlet',
            code='WH-RETAIL',
            active=True
        )
        self.wh_inactive = Warehouse.objects.create(
            organization=self.org,
            name='Closed Warehouse',
            code='WH-CLOSED',
            active=False
        )

        # Create goods item with initial stock in wh_source
        self.item = Item.objects.create(
            organization=self.org,
            name='Industrial Bolt Box',
            sku='SKU-BOLT-01',
            item_type='goods',
            track_inventory=True,
            warehouse=self.wh_source,
            warehouse_code=self.wh_source.code,
            selling_price=Decimal('150.00'),
            purchase_price=Decimal('80.00'),
            stock=Decimal('100.000'),
            unit='box'
        )
        # Create opening movement in wh_source
        StockMovement.objects.create(
            organization=self.org,
            item=self.item,
            date=timezone.localdate(),
            warehouse=self.wh_source,
            warehouse_code=self.wh_source.code,
            kind='opening',
            reference='INIT',
            change=Decimal('100.000'),
            balance_after=Decimal('100.000'),
            created_by=self.user
        )

    def test_warehouse_stock_lookup(self):
        src_stock = services.get_item_warehouse_stock(self.item, self.wh_source.code, org=self.org)
        dst_stock = services.get_item_warehouse_stock(self.item, self.wh_dest.code, org=self.org)
        self.assertEqual(src_stock, Decimal('100.000'))
        self.assertEqual(dst_stock, Decimal('0.000'))

    def test_same_warehouse_transfer_rejected(self):
        data = {
            'source_warehouse': self.wh_source.pk,
            'destination_warehouse': self.wh_source.pk,
            'lines': [{'item': self.item.pk, 'quantity': '10'}]
        }
        with self.assertRaises(ApiError) as cm:
            services.create_stock_transfer(data, self.user)
        self.assertIn('different', str(cm.exception).lower())

    def test_inactive_warehouse_rejected(self):
        data = {
            'source_warehouse': self.wh_source.pk,
            'destination_warehouse': self.wh_inactive.pk,
            'lines': [{'item': self.item.pk, 'quantity': '10'}]
        }
        with self.assertRaises(ApiError) as cm:
            services.create_stock_transfer(data, self.user)
        self.assertIn('inactive', str(cm.exception).lower())

    def test_create_draft_transfer_does_not_affect_stock(self):
        data = {
            'date': timezone.localdate().isoformat(),
            'source_warehouse': self.wh_source.pk,
            'destination_warehouse': self.wh_dest.pk,
            'notes': 'Test internal transfer',
            'lines': [
                {'item': self.item.pk, 'quantity': '25.000', 'unit': 'box', 'batch_number': 'B-99'}
            ]
        }
        transfer = services.create_stock_transfer(data, self.user)
        self.assertEqual(transfer.status, 'draft')
        self.assertEqual(transfer.lines.count(), 1)
        
        # Stock should remain unchanged while in draft
        self.assertEqual(services.get_item_warehouse_stock(self.item, self.wh_source.code, org=self.org), Decimal('100.000'))

    def test_transfer_uses_source_location_and_tags_movements(self):
        UserProfile.objects.create(
            user=self.user, organization=self.org, role=UserProfile.ACCOUNTANT
        )
        location = BusinessLocation.objects.create(
            organization=self.org, name='Central Office'
        )
        location.assigned_users.add(self.user)
        self.wh_source.business_location = location
        self.wh_source.save(update_fields=['business_location'])
        self.wh_dest.business_location = location
        self.wh_dest.save(update_fields=['business_location'])

        transfer = services.create_stock_transfer({
            'date': timezone.localdate().isoformat(),
            'source_warehouse': self.wh_source.pk,
            'destination_warehouse': self.wh_dest.pk,
            'lines': [{'item': self.item.pk, 'quantity': '2.000'}],
        }, self.user)
        self.assertEqual(transfer.business_location_id, location.pk)

        services.confirm_stock_transfer(transfer, self.user)
        movement = StockMovement.objects.get(reference=transfer.number)
        self.assertEqual(movement.business_location_id, location.pk)

    def test_transfer_rejects_unassigned_warehouse_locations(self):
        location = BusinessLocation.objects.create(
            organization=self.org, name='Restricted Office'
        )
        self.wh_source.business_location = location
        self.wh_source.save(update_fields=['business_location'])

        with self.assertRaises(ApiError) as cm:
            services.create_stock_transfer({
                'source_warehouse': self.wh_source.pk,
                'destination_warehouse': self.wh_dest.pk,
                'lines': [{'item': self.item.pk, 'quantity': '2.000'}],
            }, self.user)
        self.assertEqual(cm.exception.status, 403)
        self.assertEqual(services.get_item_warehouse_stock(self.item, self.wh_dest.code, org=self.org), Decimal('0.000'))

    def test_confirm_transfer_exceeding_stock_fails(self):
        data = {
            'source_warehouse': self.wh_source.pk,
            'destination_warehouse': self.wh_dest.pk,
            'lines': [
                {'item': self.item.pk, 'quantity': '150.000', 'unit': 'box'}
            ]
        }
        transfer = services.create_stock_transfer(data, self.user)
        with self.assertRaises(ApiError) as cm:
            services.confirm_stock_transfer(transfer.pk, self.user)
        self.assertIn('insufficient stock', str(cm.exception).lower())

    def test_confirm_transfer_executes_stock_movement_and_audit(self):
        data = {
            'source_warehouse': self.wh_source.pk,
            'destination_warehouse': self.wh_dest.pk,
            'lines': [
                {'item': self.item.pk, 'quantity': '30.000', 'unit': 'box'}
            ]
        }
        transfer = services.create_stock_transfer(data, self.user)
        confirmed = services.confirm_stock_transfer(transfer.pk, self.user)
        
        self.assertEqual(confirmed.status, 'confirmed')
        self.assertIsNotNone(confirmed.confirmed_at)
        self.assertEqual(confirmed.confirmed_by, self.user)

        # Source should have 70, Destination should have 30
        src_stock = services.get_item_warehouse_stock(self.item, self.wh_source.code, org=self.org)
        dst_stock = services.get_item_warehouse_stock(self.item, self.wh_dest.code, org=self.org)
        self.assertEqual(src_stock, Decimal('70.000'))
        self.assertEqual(dst_stock, Decimal('30.000'))

        # Prevent duplicate confirmation
        with self.assertRaises(ApiError):
            services.confirm_stock_transfer(confirmed.pk, self.user)

        # Audit log verification
        audit = AuditLog.objects.filter(entity_type='StockTransfer', entity_id=str(confirmed.pk), action='confirm').first()
        self.assertIsNotNone(audit)
        self.assertEqual(audit.username, 'testinvuser')

    def test_draft_transfer_can_be_deleted_but_confirmed_transfer_is_protected(self):
        data = {
            'source_warehouse': self.wh_source.pk,
            'destination_warehouse': self.wh_dest.pk,
            'lines': [{'item': self.item.pk, 'quantity': '10.000', 'unit': 'box'}]
        }
        transfer = services.create_stock_transfer(data, self.user)
        transfer_id = transfer.pk
        transfer.delete()
        self.assertFalse(StockTransfer.objects.filter(pk=transfer_id).exists())

        transfer = services.create_stock_transfer(data, self.user)
        services.confirm_stock_transfer(transfer.pk, self.user)
        with self.assertRaises(ProtectedError):
            transfer.delete()

    def test_transfer_quantity_precision_and_unit_are_validated_atomically(self):
        baseline = StockTransfer.objects.count()
        invalid_quantities = ['1.5', '1.0001', 'NaN', 'Infinity']
        for quantity in invalid_quantities:
            with self.subTest(quantity=quantity), self.assertRaises(ApiError):
                services.create_stock_transfer({
                    'source_warehouse': self.wh_source.pk,
                    'destination_warehouse': self.wh_dest.pk,
                    'lines': [{'item': self.item.pk, 'quantity': quantity, 'unit': 'box'}],
                }, self.user)
        self.assertEqual(StockTransfer.objects.count(), baseline)

        with self.assertRaises(ApiError):
            services.create_stock_transfer({
                'source_warehouse': self.wh_source.pk,
                'destination_warehouse': self.wh_dest.pk,
                'lines': [{'item': self.item.pk, 'quantity': '1.000', 'unit': 'pcs'}],
            }, self.user)
        self.assertEqual(StockTransfer.objects.count(), baseline)

    def test_transfer_update_rejects_bad_precision_without_replacing_lines(self):
        transfer = services.create_stock_transfer({
            'source_warehouse': self.wh_source.pk,
            'destination_warehouse': self.wh_dest.pk,
            'lines': [{'item': self.item.pk, 'quantity': '4.000', 'unit': 'box'}],
        }, self.user)
        with self.assertRaises(ApiError):
            services.update_stock_transfer(transfer, {
                'lines': [{'item': self.item.pk, 'quantity': '1.25', 'unit': 'box'}],
            }, self.user)
        transfer.refresh_from_db()
        self.assertEqual(transfer.lines.get().quantity, Decimal('4.000'))

    def test_transfer_list_row_uses_serialized_collection_fields(self):
        transfer = services.create_stock_transfer({
            'source_warehouse': self.wh_source.pk,
            'destination_warehouse': self.wh_dest.pk,
            'lines': [{'item': self.item.pk, 'quantity': '12.000', 'unit': 'box'}],
        }, self.user)
        row = StockTransferResource().row(transfer)
        self.assertEqual(row['number'], transfer.number)
        self.assertEqual(row['date'], transfer.date.isoformat())
        self.assertEqual(row['total_qty'], 12.0)
        self.assertIn(self.item.name, row['items_summary'])

    def test_reverse_transfer_restores_stock_and_creates_linked_reversal(self):
        data = {
            'source_warehouse': self.wh_source.pk,
            'destination_warehouse': self.wh_dest.pk,
            'lines': [{'item': self.item.pk, 'quantity': '40.000', 'unit': 'box'}]
        }
        transfer = services.create_stock_transfer(data, self.user)
        services.confirm_stock_transfer(transfer.pk, self.user)

        # Destination stock is 40. Now reverse it.
        reversed_tr = services.reverse_stock_transfer(transfer.pk, self.user, reason='Wrong destination entered')
        self.assertEqual(reversed_tr.status, 'reversed')
        self.assertEqual(reversed_tr.reversal_reason, 'Wrong destination entered')
        self.assertIsNotNone(reversed_tr.reversal_transfer)
        self.assertTrue(reversed_tr.reversal_transfer.is_reversal)

        # Stock should be returned back to source: 100 in source, 0 in dest
        src_stock = services.get_item_warehouse_stock(self.item, self.wh_source.code, org=self.org)
        dst_stock = services.get_item_warehouse_stock(self.item, self.wh_dest.code, org=self.org)
        self.assertEqual(src_stock, Decimal('100.000'))
        self.assertEqual(dst_stock, Decimal('0.000'))

        # Prevent duplicate reversal
        with self.assertRaises(ApiError):
            services.reverse_stock_transfer(transfer.pk, self.user, reason='Second reversal attempt')

    def test_reverse_transfer_prevented_if_destination_stock_consumed(self):
        data = {
            'source_warehouse': self.wh_source.pk,
            'destination_warehouse': self.wh_dest.pk,
            'lines': [{'item': self.item.pk, 'quantity': '50.000', 'unit': 'box'}]
        }
        transfer = services.create_stock_transfer(data, self.user)
        services.confirm_stock_transfer(transfer.pk, self.user)

        # Simulate sale / consumption from destination warehouse of 45 units
        StockMovement.objects.create(
            organization=self.org,
            item=self.item,
            date=timezone.localdate(),
            warehouse=self.wh_dest,
            warehouse_code=self.wh_dest.code,
            kind='sale',
            reference='INV-999',
            change=Decimal('-45.000'),
            balance_after=Decimal('5.000'),
            created_by=self.user
        )

        # Destination warehouse now only has 5 units available. Reversing 50 must fail.
        with self.assertRaises(ApiError) as cm:
            services.reverse_stock_transfer(transfer.pk, self.user, reason='Attempt to reverse after sale')
        self.assertIn('cannot reverse transfer', str(cm.exception).lower())
        self.assertIn('only has', str(cm.exception).lower())

