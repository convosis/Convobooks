import json

from django.contrib.auth import get_user_model
from django.test import TestCase

from books.cleaning import is_valid_phone_number, phone_region_for_country
from books.models import Organization, UserProfile


User = get_user_model()


class PhoneNumberValidationTestCase(TestCase):
    def test_phone_number_validation_uses_country_region(self):
        self.assertTrue(is_valid_phone_number('9876543210', 'IN'))
        self.assertTrue(is_valid_phone_number('+1 650-253-0000', None))
        self.assertFalse(is_valid_phone_number('1234567', 'IN'))
        self.assertFalse(is_valid_phone_number('call me', 'IN'))
        self.assertEqual(phone_region_for_country('United Kingdom'), 'GB')

    def setUp(self):
        self.organization = Organization.objects.create(name='Phone Validation Org', is_active=True)
        self.user = User.objects.create_user(
            username='phone_validation_user',
            email='phone-validation@example.com',
            password='Password123!',
        )
        UserProfile.objects.create(
            user=self.user,
            organization=self.organization,
            role=UserProfile.ADMIN,
        )
        self.client.force_login(self.user)

    def post_customer(self, payload):
        return self.client.post(
            '/api/customers/',
            data=json.dumps(payload),
            content_type='application/json',
        )

    def test_rejects_invalid_primary_phone(self):
        response = self.post_customer({'name': 'Invalid Phone Customer', 'phone': '1234567'})

        self.assertEqual(response.status_code, 400)
        self.assertIn('phone', response.json().get('errors', {}))

    def test_rejects_invalid_shipping_phone(self):
        response = self.post_customer({
            'name': 'Invalid Shipping Phone Customer',
            'shipping_country': 'United Kingdom',
            'shipping_phone': '1234567',
        })

        self.assertEqual(response.status_code, 400)
        self.assertIn('shipping_phone', response.json().get('errors', {}))

    def test_rejects_invalid_nested_contact_phone_fields(self):
        response = self.post_customer({
            'name': 'Invalid Contact Customer',
            'contact_persons_data': [{
                'first_name': 'Alex',
                'phone': '1234567',
                'mobile': 'not a phone',
            }],
        })

        self.assertEqual(response.status_code, 400)
        errors = response.json().get('errors', {})
        self.assertIn('contact_phone_0', errors)
        self.assertIn('contact_mobile_0', errors)

    def test_accepts_valid_indian_and_international_phone_numbers(self):
        response = self.post_customer({
            'name': 'Valid Phone Customer',
            'phone': '+91 98765 43210',
            'billing_phone': '9876543210',
            'shipping_country': 'United Kingdom',
            'shipping_phone': '+44 20 7946 0958',
            'contact_persons_data': [{
                'first_name': 'Alex',
                'phone': '9876543210',
                'mobile': '+91 98765 43210',
            }],
        })

        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()['phone'], '+91 98765 43210')
