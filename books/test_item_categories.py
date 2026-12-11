import json

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.test import TestCase

from .models import Item, ItemCategory, Organization, UserProfile


class ItemCategoryApiTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(name='Category Test Org')
        user_model = get_user_model()
        self.user = user_model.objects.create_user(
            username='category-admin',
            email='category-admin@example.com',
            password='test-password',
        )
        UserProfile.objects.create(
            user=self.user,
            organization=self.organization,
            role=UserProfile.ADMIN,
        )
        self.client.force_login(self.user)

    def request_json(self, method, path, payload=None):
        return getattr(self.client, method)(
            path,
            data=json.dumps(payload or {}),
            content_type='application/json',
        )

    def create_category(self, name='Hardware'):
        response = self.request_json('post', '/api/item-categories/', {'name': name})
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()

    def item_payload(self, name='Test Item', sku='CAT-ITEM-001', category_id=None, category=''):
        return {
            'name': name,
            'sku': sku,
            'item_type': 'goods',
            'category_id': category_id or '',
            'category': category,
            'unit': 'pcs',
            'selling_price': '12.50',
            'purchase_price': '0.00',
            'gst_rate': '18',
            'track_inventory': False,
        }

    def test_create_category_trims_names_and_rejects_case_insensitive_duplicates(self):
        created = self.create_category('  Hardware  ')
        category = ItemCategory.objects.get(pk=created['id'])
        self.assertEqual(category.name, 'Hardware')
        self.assertEqual(category.organization, self.organization)

        duplicate = self.request_json(
            'post',
            '/api/item-categories/',
            {'name': ' hardware '},
        )
        self.assertEqual(duplicate.status_code, 409, duplicate.content)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ItemCategory.objects.create(
                    organization=self.organization,
                    name='HARDWARE',
                )

        empty = self.request_json('post', '/api/item-categories/', {'name': '   '})
        self.assertEqual(empty.status_code, 400, empty.content)

    def test_item_category_id_is_organization_scoped_and_persisted(self):
        category = self.create_category('Services')
        created = self.request_json(
            'post',
            '/api/items/',
            payload=self.item_payload(category_id=category['id'], category='Services'),
        )
        self.assertEqual(created.status_code, 201, created.content)
        item = Item.objects.get(pk=created.json()['id'])
        self.assertEqual(item.category, 'Services')
        self.assertEqual(item.category_ref_id, category['id'])
        self.assertEqual(created.json()['category_id'], category['id'])

        other_org = Organization.objects.create(name='Other Category Org')
        foreign_category = ItemCategory.objects.create(
            organization=other_org,
            name='Private Category',
        )
        rejected = self.request_json(
            'post',
            '/api/items/',
            payload=self.item_payload(
                name='Foreign Category Item',
                sku='CAT-ITEM-002',
                category_id=foreign_category.pk,
                category='Private Category',
            ),
        )
        self.assertEqual(rejected.status_code, 400, rejected.content)
        self.assertFalse(Item.objects.filter(name='Foreign Category Item').exists())

    def test_category_rename_updates_only_same_organization_and_keeps_legacy_labels(self):
        category = self.create_category('Hardware')
        linked_response = self.request_json(
            'post',
            '/api/items/',
            payload=self.item_payload(category_id=category['id'], category='Hardware'),
        )
        self.assertEqual(linked_response.status_code, 201, linked_response.content)
        linked_item = Item.objects.get(pk=linked_response.json()['id'])
        legacy_item = Item.objects.create(
            organization=self.organization,
            name='Legacy item',
            sku='CAT-LEGACY-001',
            category='hardware',
        )

        other_org = Organization.objects.create(name='Other Rename Org')
        other_category = ItemCategory.objects.create(
            organization=other_org,
            name='Hardware',
        )
        other_item = Item.objects.create(
            organization=other_org,
            name='Other org item',
            sku='CAT-OTHER-001',
            category='Hardware',
        )

        renamed = self.request_json(
            'put',
            f"/api/item-categories/{category['id']}/",
            {'name': 'Equipment', 'description': '', 'active': True},
        )
        self.assertEqual(renamed.status_code, 200, renamed.content)
        linked_item.refresh_from_db()
        legacy_item.refresh_from_db()
        other_item.refresh_from_db()
        self.assertEqual(linked_item.category, 'Equipment')
        self.assertEqual(linked_item.category_ref_id, category['id'])
        self.assertEqual(legacy_item.category, 'Equipment')
        self.assertEqual(legacy_item.category_ref_id, category['id'])
        self.assertEqual(other_item.category, 'Hardware')
        self.assertEqual(other_item.category_ref_id, None)
        self.assertEqual(other_category.name, 'Hardware')

    def test_inactive_categories_are_hidden_from_picker_but_preserved_on_existing_items(self):
        category = self.create_category('Archived')
        item_response = self.request_json(
            'post',
            '/api/items/',
            payload=self.item_payload(category_id=category['id'], category='Archived'),
        )
        self.assertEqual(item_response.status_code, 201, item_response.content)
        item_id = item_response.json()['id']

        deactivated = self.request_json(
            'put',
            f"/api/item-categories/{category['id']}/",
            {'name': 'Archived', 'description': '', 'active': False},
        )
        self.assertEqual(deactivated.status_code, 200, deactivated.content)
        active_categories = self.client.get('/api/item-categories/?active=1').json()['results']
        self.assertNotIn(category['id'], [row['id'] for row in active_categories])

        new_item = self.request_json(
            'post',
            '/api/items/',
            payload=self.item_payload(
                name='New archived-category item',
                sku='CAT-ITEM-003',
                category_id=category['id'],
                category='Archived',
            ),
        )
        self.assertEqual(new_item.status_code, 400, new_item.content)

        existing_item = self.request_json(
            'put',
            f'/api/items/{item_id}/',
            payload=self.item_payload(
                name='Test Item',
                sku='CAT-ITEM-001',
                category_id=category['id'],
                category='Archived',
            ),
        )
        self.assertEqual(existing_item.status_code, 200, existing_item.content)
        self.assertEqual(existing_item.json()['category_id'], category['id'])

    def test_service_item_can_be_created_and_edited_with_category(self):
        category = self.create_category('Consulting')
        service_payload = self.item_payload(
            name='Implementation Service',
            sku='CAT-SERVICE-001',
            category_id=category['id'],
            category='Consulting',
        )
        service_payload.update({'item_type': 'service', 'track_inventory': True})
        created = self.request_json('post', '/api/items/', service_payload)
        self.assertEqual(created.status_code, 201, created.content)
        self.assertEqual(created.json()['type'], 'service')
        self.assertEqual(created.json()['category_id'], category['id'])
        self.assertFalse(created.json()['track_inventory'])

        service_payload['name'] = 'Implementation Service (Updated)'
        updated = self.request_json('put', f"/api/items/{created.json()['id']}/", service_payload)
        self.assertEqual(updated.status_code, 200, updated.content)
        self.assertEqual(updated.json()['category'], 'Consulting')
        self.assertEqual(updated.json()['category_id'], category['id'])

    def test_category_deletion_is_blocked_while_items_reference_it(self):
        category = self.create_category('Retained')
        created = self.request_json(
            'post',
            '/api/items/',
            payload=self.item_payload(category_id=category['id'], category='Retained'),
        )
        self.assertEqual(created.status_code, 201, created.content)

        rejected = self.client.delete(f"/api/item-categories/{category['id']}/")
        self.assertEqual(rejected.status_code, 409, rejected.content)
        self.assertTrue(ItemCategory.objects.filter(pk=category['id']).exists())
