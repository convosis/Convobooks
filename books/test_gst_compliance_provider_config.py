import json
from unittest.mock import patch

from cryptography.fernet import Fernet
from django.contrib.auth.models import User
from django.test import TestCase, override_settings

from books.models import (
    GSTComplianceProviderConfiguration,
    GSTAggregateTurnoverHistory,
    GSTRegistration,
    Organization,
    UserProfile,
)
from books.compliance.credentials import decrypt_credentials, encrypt_credentials


class GSTComplianceProviderConfigurationTests(TestCase):
    def setUp(self):
        self.encryption_key = Fernet.generate_key().decode('ascii')
        self.settings_override = override_settings(
            COMPLIANCE_CREDENTIAL_ENCRYPTION_KEY=self.encryption_key
        )
        self.settings_override.enable()
        self.addCleanup(self.settings_override.disable)
        self.user = User.objects.create_user(username='gst-admin', password='test-password')
        self.organization = Organization.objects.create(
            name='GST Provider Test Org',
            general_settings={
                'einvoicing': {'enabled': True, 'client_secret': 'legacy-secret'},
                'eway_bill': {'username': 'legacy-user', 'inter_state_threshold': 50000},
            },
        )
        UserProfile.objects.create(
            user=self.user, organization=self.organization, role=UserProfile.ADMIN
        )
        self.registration = GSTRegistration.objects.create(
            organization=self.organization,
            gstin='32AANCC9298C1ZE',
        )
        self.client.force_login(self.user)

    def _configuration_payload(self, **overrides):
        return {
            'registration_id': self.registration.pk,
            'service': 'einvoice',
            'provider': 'example-gsp',
            'environment': 'sandbox',
            'credentials': {
                'api_username': 'sandbox-user',
                'api_password': 'provider-password',
                'client_secret': 'provider-secret',
            },
            **overrides,
        }

    def test_credentials_are_encrypted_and_never_returned(self):
        response = self.client.post(
            '/api/compliance/provider-configurations/',
            data=json.dumps(self._configuration_payload()),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 201, response.content)
        configuration = GSTComplianceProviderConfiguration.objects.get()
        self.assertNotIn('provider-password', configuration.credentials_ciphertext)
        self.assertNotIn('provider-secret', configuration.credentials_ciphertext)
        self.assertEqual(
            decrypt_credentials(configuration.credentials_ciphertext),
            {
                'api_password': 'provider-password',
                'api_username': 'sandbox-user',
                'client_secret': 'provider-secret',
            },
        )
        self.assertTrue(response.json()['credentials_configured'])
        self.assertNotIn('credentials', response.json())
        self.assertNotIn('provider-password', response.content.decode())

        list_response = self.client.get('/api/compliance/provider-configurations/')
        self.assertEqual(list_response.status_code, 200)
        self.assertEqual(len(list_response.json()['configurations']), 1)
        self.assertNotIn('provider-secret', list_response.content.decode())
        self.assertNotIn('client_secret', list_response.content.decode())

    def test_provider_credentials_are_not_in_organization_settings(self):
        response = self.client.get('/api/settings/organization/')

        self.assertEqual(response.status_code, 200)
        serialized = response.json()['general_settings']
        self.assertNotIn('client_secret', serialized['einvoicing'])
        self.assertNotIn('username', serialized['eway_bill'])
        self.assertEqual(serialized['eway_bill']['inter_state_threshold'], 50000)

        legacy_write = self.client.post(
            '/api/settings/organization/',
            data=json.dumps({
                'general_settings': {
                    'einvoicing': {'password': 'new-legacy-password', 'enabled': True},
                },
            }),
            content_type='application/json',
        )
        self.assertEqual(legacy_write.status_code, 400)
        self.organization.refresh_from_db()
        self.assertNotIn('password', self.organization.general_settings['einvoicing'])
        self.assertEqual(
            self.organization.general_settings['einvoicing']['client_secret'],
            'legacy-secret',
        )

    @override_settings(COMPLIANCE_CREDENTIAL_ENCRYPTION_KEY='')
    def test_missing_encryption_key_fails_closed_without_storing_credentials(self):
        response = self.client.post(
            '/api/compliance/provider-configurations/',
            data=json.dumps(self._configuration_payload()),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(GSTComplianceProviderConfiguration.objects.count(), 0)

    def test_unregistered_provider_never_reports_a_successful_test(self):
        configuration = GSTComplianceProviderConfiguration.objects.create(
            organization=self.organization,
            registration=self.registration,
            service='einvoice',
            provider='unregistered-provider',
            environment='sandbox',
            credentials_ciphertext='ciphertext-placeholder',
        )

        response = self.client.post(
            f'/api/compliance/provider-configurations/{configuration.pk}/test/',
            data=json.dumps({}),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 503)
        configuration.refresh_from_db()
        self.assertEqual(configuration.test_status, 'unavailable')
        self.assertFalse(configuration.enabled)
        self.assertNotIn('irn', response.content.decode().lower())

    def test_production_approval_requires_verified_sandbox_and_adapter(self):
        production = GSTComplianceProviderConfiguration.objects.create(
            organization=self.organization,
            registration=self.registration,
            service='einvoice',
            provider='unregistered-provider',
            environment='production',
            credentials_ciphertext='production-ciphertext',
        )
        response = self.client.post(
            f'/api/compliance/provider-configurations/{production.pk}/production-approval/',
            data=json.dumps({'confirm': True}),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 409)
        production.refresh_from_db()
        self.assertIsNone(production.production_approved_at)
        self.assertFalse(production.enabled)

    def test_mocked_sandbox_connection_enables_only_after_verified_test(self):
        created = self.client.post(
            '/api/compliance/provider-configurations/',
            data=json.dumps(self._configuration_payload()),
            content_type='application/json',
        )
        self.assertEqual(created.status_code, 201, created.content)
        configuration_id = created.json()['id']

        class MockSandboxProvider:
            def test_connection(self, credentials, environment):
                self.assert_values = (credentials, environment)
                return {'connected': True}

        provider = MockSandboxProvider()
        with patch('books.api.get_provider', return_value=provider):
            tested = self.client.post(
                f'/api/compliance/provider-configurations/{configuration_id}/test/',
                data=json.dumps({}),
                content_type='application/json',
            )
        self.assertEqual(tested.status_code, 200, tested.content)
        self.assertEqual(provider.assert_values[0]['api_password'], 'provider-password')
        self.assertEqual(provider.assert_values[1], 'sandbox')

        enabled = self.client.post(
            '/api/compliance/provider-configurations/',
            data=json.dumps({
                'registration_id': self.registration.pk,
                'service': 'einvoice',
                'provider': 'example-gsp',
                'environment': 'sandbox',
                'enabled': True,
            }),
            content_type='application/json',
        )
        self.assertEqual(enabled.status_code, 200, enabled.content)
        self.assertTrue(enabled.json()['enabled'])

    def test_production_requires_sandbox_test_and_explicit_confirmation(self):
        credentials = {'client_secret': 'sandbox-secret'}
        sandbox = GSTComplianceProviderConfiguration.objects.create(
            organization=self.organization,
            registration=self.registration,
            service='eway_bill',
            provider='authorized-gsp',
            environment='sandbox',
            credentials_ciphertext=encrypt_credentials(credentials),
            test_status='passed',
        )
        production = GSTComplianceProviderConfiguration.objects.create(
            organization=self.organization,
            registration=self.registration,
            service='eway_bill',
            provider='authorized-gsp',
            environment='production',
            credentials_ciphertext=encrypt_credentials({'client_secret': 'production-secret'}),
        )
        with patch('books.api.get_provider', return_value=object()):
            response = self.client.post(
                f'/api/compliance/provider-configurations/{production.pk}/production-approval/',
                data=json.dumps({'confirm': True}),
                content_type='application/json',
            )

        self.assertEqual(response.status_code, 200, response.content)
        production.refresh_from_db()
        self.assertTrue(production.enabled)
        self.assertEqual(production.production_approved_by_id, self.user.pk)
        self.assertIsNotNone(production.production_approved_at)
        self.assertTrue(
            GSTComplianceProviderConfiguration.objects.filter(
                pk=sandbox.pk, test_status='passed'
            ).exists()
        )

    def test_another_organization_cannot_read_or_delete_configuration(self):
        configuration = GSTComplianceProviderConfiguration.objects.create(
            organization=self.organization,
            registration=self.registration,
            service='eway_bill',
            provider='example-gsp',
            environment='sandbox',
        )
        other_org = Organization.objects.create(name='Other GST Org')
        self.user.profile.organization = other_org
        self.user.profile.save(update_fields=['organization'])

        response = self.client.delete(
            f'/api/compliance/provider-configurations/{configuration.pk}/'
        )

        self.assertEqual(response.status_code, 404)
        self.assertTrue(
            GSTComplianceProviderConfiguration.objects.filter(pk=configuration.pk).exists()
        )

    def test_turnover_history_requires_separate_verification(self):
        year = 2025
        response = self.client.post(
            '/api/compliance/turnover-history/',
            data=json.dumps({
                'registration_id': self.registration.pk,
                'financial_year_start': year,
                'aggregate_turnover': '50000000.00',
                'source_reference': 'Audited financial statement FY 2025-26',
            }),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 201, response.content)
        record = GSTAggregateTurnoverHistory.objects.get()
        self.assertEqual(record.pan, 'AANCC9298C')
        self.assertIsNone(record.verified_at)

        same_user = self.client.post(
            f'/api/compliance/turnover-history/{record.pk}/verify/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(same_user.status_code, 409)

        reviewer = User.objects.create_user(username='gst-reviewer', password='test-password')
        UserProfile.objects.create(
            user=reviewer,
            organization=self.organization,
            role=UserProfile.ACCOUNTANT,
        )
        self.client.force_login(reviewer)
        verified = self.client.post(
            f'/api/compliance/turnover-history/{record.pk}/verify/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(verified.status_code, 200, verified.content)
        record.refresh_from_db()
        self.assertEqual(record.verified_by_id, reviewer.pk)
        self.assertIsNotNone(record.verified_at)

    def test_turnover_history_is_tenant_scoped_and_verified_rows_are_immutable(self):
        record = GSTAggregateTurnoverHistory.objects.create(
            organization=self.organization,
            pan='AANCC9298C',
            financial_year_start=2024,
            aggregate_turnover='12500000.00',
            source_reference='Audited report',
            entered_by=self.user,
        )
        reviewer = User.objects.create_user(username='gst-reviewer-two', password='test-password')
        UserProfile.objects.create(
            user=reviewer,
            organization=self.organization,
            role=UserProfile.ACCOUNTANT,
        )
        self.client.force_login(reviewer)
        self.client.post(
            f'/api/compliance/turnover-history/{record.pk}/verify/',
            data=json.dumps({}),
            content_type='application/json',
        )
        changed = self.client.post(
            '/api/compliance/turnover-history/',
            data=json.dumps({
                'registration_id': self.registration.pk,
                'financial_year_start': 2024,
                'aggregate_turnover': '1.00',
                'source_reference': 'Replacement',
            }),
            content_type='application/json',
        )
        self.assertEqual(changed.status_code, 409)

        other_org = Organization.objects.create(name='Other Turnover Org')
        other_user = User.objects.create_user(username='other-org-admin', password='test-password')
        UserProfile.objects.create(
            user=other_user, organization=other_org, role=UserProfile.ADMIN
        )
        self.client.force_login(other_user)
        other_rows = self.client.get('/api/compliance/turnover-history/')
        self.assertEqual(other_rows.status_code, 200)
        self.assertEqual(other_rows.json()['records'], [])
        cross_tenant_verify = self.client.post(
            f'/api/compliance/turnover-history/{record.pk}/verify/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(cross_tenant_verify.status_code, 404)
