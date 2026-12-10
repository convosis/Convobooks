import json

from django.contrib.auth.models import User
from django.test import Client, TestCase

from books.models import (
    Organization,
    OrganizationMembership,
    UserProfile,
    UserReportFavorite,
)


class ReportFavoritesApiTests(TestCase):
    favorites_url = '/api/reports/favorites/'
    catalog_url = '/api/reports/catalog/'

    def setUp(self):
        self.user = User.objects.create_user(
            username='report-favorites-user',
            password='testpassword123',
        )
        self.org = Organization.objects.create(name='Favorites Org')
        UserProfile.objects.create(
            user=self.user,
            organization=self.org,
            role=UserProfile.ADMIN,
        )
        self.client.force_login(self.user)

    def _set_report_enabled(self, enabled):
        self.org.general_settings = {
            'enterprise_preferences': {
                'generalModules': {'enableReportProfitLoss': enabled},
            },
        }
        self.org.save(update_fields=['general_settings'])

    def test_add_remove_catalog_status_and_favorites_are_idempotent(self):
        catalog = self.client.get(self.catalog_url)
        self.assertEqual(catalog.status_code, 200)
        profit_loss = next(
            report for report in catalog.json()['reports']
            if report['key'] == 'profit-loss'
        )
        self.assertFalse(profit_loss['is_favorite'])

        payload = json.dumps({'report_key': 'profit-loss'})
        added = self.client.post(
            self.favorites_url,
            data=payload,
            content_type='application/json',
        )
        self.assertEqual(added.status_code, 201, added.content)
        self.assertTrue(added.json()['is_favorite'])

        repeated_add = self.client.post(
            self.favorites_url,
            data=payload,
            content_type='application/json',
        )
        self.assertEqual(repeated_add.status_code, 200, repeated_add.content)
        self.assertEqual(
            UserReportFavorite.objects.filter(
                user=self.user,
                organization=self.org,
                report_key='profit-loss',
            ).count(),
            1,
        )

        catalog = self.client.get(self.catalog_url)
        profit_loss = next(
            report for report in catalog.json()['reports']
            if report['key'] == 'profit-loss'
        )
        self.assertTrue(profit_loss['is_favorite'])

        favorites = self.client.get(self.favorites_url)
        self.assertEqual(favorites.status_code, 200)
        self.assertEqual(favorites.json()['count'], 1)
        self.assertEqual(
            [report['key'] for report in favorites.json()['favorites']],
            ['profit-loss'],
        )

        self.client.logout()
        self.client.force_login(self.user)
        persisted = self.client.get(self.favorites_url)
        self.assertEqual(persisted.status_code, 200)
        self.assertEqual(persisted.json()['count'], 1)

        removed = self.client.delete(
            self.favorites_url,
            data=payload,
            content_type='application/json',
        )
        self.assertEqual(removed.status_code, 200, removed.content)
        self.assertFalse(removed.json()['is_favorite'])
        repeated_remove = self.client.delete(
            self.favorites_url,
            data=payload,
            content_type='application/json',
        )
        self.assertEqual(repeated_remove.status_code, 200)
        self.assertFalse(
            UserReportFavorite.objects.filter(
                user=self.user,
                organization=self.org,
                report_key='profit-loss',
            ).exists()
        )

    def test_disabled_report_is_hidden_without_losing_favorite(self):
        response = self.client.post(
            self.favorites_url,
            data=json.dumps({'report_key': 'profit-loss'}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201)

        self._set_report_enabled(False)
        catalog = self.client.get(self.catalog_url)
        self.assertNotIn(
            'profit-loss',
            {report['key'] for report in catalog.json()['reports']},
        )
        favorites = self.client.get(self.favorites_url)
        self.assertEqual(favorites.json()['count'], 0)
        self.assertTrue(UserReportFavorite.objects.filter(
            user=self.user,
            organization=self.org,
            report_key='profit-loss',
        ).exists())

        self._set_report_enabled(True)
        catalog = self.client.get(self.catalog_url)
        profit_loss = next(
            report for report in catalog.json()['reports']
            if report['key'] == 'profit-loss'
        )
        self.assertTrue(profit_loss['is_favorite'])

    def test_favorites_are_scoped_by_user_and_active_organization(self):
        response = self.client.post(
            self.favorites_url,
            data=json.dumps({'report_key': 'profit-loss'}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201)

        other_user = User.objects.create_user(
            username='other-report-favorites-user',
            password='testpassword123',
        )
        UserProfile.objects.create(
            user=other_user,
            organization=self.org,
            role=UserProfile.ADMIN,
        )
        other_client = Client()
        other_client.force_login(other_user)
        self.assertEqual(other_client.get(self.favorites_url).json()['count'], 0)

        other_org = Organization.objects.create(name='Other Favorites Org')
        OrganizationMembership.objects.create(
            user=self.user,
            organization=other_org,
            role=UserProfile.ADMIN,
            status='active',
        )
        switched = self.client.post(
            self.favorites_url,
            data=json.dumps({'report_key': 'profit-loss'}),
            content_type='application/json',
            HTTP_X_ORGANIZATION_ID=str(other_org.pk),
        )
        self.assertEqual(switched.status_code, 201, switched.content)
        self.assertEqual(
            self.client.get(self.favorites_url).json()['count'],
            1,
        )
        self.assertEqual(
            self.client.get(
                self.favorites_url,
                HTTP_X_ORGANIZATION_ID=str(other_org.pk),
            ).json()['count'],
            1,
        )
        self.assertEqual(
            UserReportFavorite.objects.filter(user=self.user).count(),
            2,
        )

    def test_rejects_unknown_or_disabled_report_keys(self):
        unknown = self.client.post(
            self.favorites_url,
            data=json.dumps({'report_key': 'not-a-report'}),
            content_type='application/json',
        )
        self.assertEqual(unknown.status_code, 400)

        self._set_report_enabled(False)
        disabled = self.client.post(
            self.favorites_url,
            data=json.dumps({'report_key': 'profit-loss'}),
            content_type='application/json',
        )
        self.assertEqual(disabled.status_code, 404)

    def test_requires_authentication_and_csrf_protection_for_changes(self):
        unauthenticated = Client().get(self.favorites_url)
        self.assertEqual(unauthenticated.status_code, 401)

        csrf_client = Client(enforce_csrf_checks=True)
        csrf_client.force_login(self.user)
        response = csrf_client.post(
            self.favorites_url,
            data=json.dumps({'report_key': 'profit-loss'}),
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 403)
        self.assertFalse(UserReportFavorite.objects.exists())
