import json
import datetime
from datetime import timezone as datetime_timezone

from django.contrib.auth.models import User
from django.test import TestCase

from books.models import (
    AuditLog,
    CommunicationEvent,
    FinancialAnomaly,
    Organization,
    UserInvitation,
    UserProfile,
    UserReportVisit,
)


class ActivityReportsApiTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='activity-report-admin',
            password='test-password',
        )
        self.organization = Organization.objects.create(name='Activity Reports Org')
        UserProfile.objects.create(
            user=self.user,
            organization=self.organization,
            role=UserProfile.ADMIN,
        )
        self.client.force_login(self.user)

    def test_activity_catalog_has_seven_reports_in_reference_order(self):
        response = self.client.get('/api/reports/catalog/')

        self.assertEqual(response.status_code, 200)
        activity_reports = [
            report for report in response.json()['reports']
            if report['category'] == 'Activity'
        ]
        self.assertEqual(
            [report['name'] for report in activity_reports],
            [
                'System Mails',
                'Activity Logs & Audit Trail',
                'Exception Report',
                'Portal Activities',
                'Customer Reviews',
                'API Usage',
                'Pending Inventory Valuations',
            ],
        )

    def test_system_mails_are_organization_scoped_and_do_not_return_private_content(self):
        CommunicationEvent.objects.create(
            organization=self.organization,
            channel='email',
            status='failed',
            resource_type='invoice',
            resource_id=10,
            subject='Invoice delivery failed',
            body='Private message body',
            recipients={'to': ['private@example.com']},
        )
        CommunicationEvent.objects.create(
            organization=self.organization,
            channel='scheduled_email',
            status='pending',
            resource_type='invoice',
            resource_id=11,
            subject='Scheduled invoice email',
        )
        other_org = Organization.objects.create(name='Other Activity Org')
        CommunicationEvent.objects.create(
            organization=other_org,
            channel='email',
            status='delivered',
            resource_type='invoice',
            resource_id=20,
            subject='Other tenant email',
        )

        response = self.client.get('/api/reports/system-mails/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['count'], 2)
        row = next(item for item in response.json()['results'] if item['subject'] == 'Invoice delivery failed')
        self.assertEqual(row['subject'], 'Invoice delivery failed')
        self.assertEqual(row['delivery_status'], 'failed')
        self.assertNotIn('body', row)
        self.assertNotIn('recipients', row)

    def test_activity_date_range_uses_organization_timezone_boundaries(self):
        self.organization.time_zone = '(GMT+5:30) India Standard Time (Asia/Kolkata)'
        self.organization.save(update_fields=['time_zone'])
        start_event = CommunicationEvent.objects.create(
            organization=self.organization,
            channel='email',
            status='sent',
            resource_type='invoice',
            resource_id=31,
            subject='At local-day start',
        )
        end_event = CommunicationEvent.objects.create(
            organization=self.organization,
            channel='email',
            status='sent',
            resource_type='invoice',
            resource_id=32,
            subject='At next local-day start',
        )
        CommunicationEvent.objects.filter(pk=start_event.pk).update(
            created_at=datetime.datetime(2026, 2, 1, 18, 30, tzinfo=datetime_timezone.utc),
        )
        CommunicationEvent.objects.filter(pk=end_event.pk).update(
            created_at=datetime.datetime(2026, 2, 2, 18, 30, tzinfo=datetime_timezone.utc),
        )

        response = self.client.get('/api/reports/system-mails/', {
            'range': 'custom',
            'start': '2026-02-02',
            'end': '2026-02-02',
        })

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['count'], 1)
        self.assertEqual(response.json()['results'][0]['subject'], 'At local-day start')

    def test_audit_report_uses_captured_events_and_applies_validated_filters(self):
        AuditLog.objects.create(
            organization=self.organization,
            user=self.user,
            username=self.user.username,
            action='update',
            entity_type='Customer',
            entity_id='123',
            summary='Updated Northwind contact details',
            previous_values={'email': 'old@example.com'},
            new_values={'email': 'new@example.com'},
        )
        filters = json.dumps([{
            'field': 'operation_type',
            'condition': 'is_in',
            'value': 'update',
        }])

        response = self.client.get(
            '/api/reports/activity-logs-audit-trail/',
            {'filters': filters},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['count'], 1)
        self.assertEqual(
            response.json()['results'][0]['activity_details'],
            'update · Customer',
        )
        self.assertEqual(
            response.json()['results'][0]['description'],
            'Updated Northwind contact details',
        )

    def test_audit_filters_support_multiple_values_and_require_date_column(self):
        AuditLog.objects.create(
            organization=self.organization,
            username='activity-report-admin',
            action='update',
            entity_type='Customer',
            entity_id='123',
            summary='Updated Northwind contact details',
        )
        AuditLog.objects.create(
            organization=self.organization,
            username='activity-report-admin',
            action='create',
            entity_type='Vendor',
            entity_id='456',
            summary='Created Alpine supplier',
        )
        filters = json.dumps([
            {
                'field': 'activity_details',
                'condition': 'is_in',
                'value': ['Northwind', 'Alpine'],
            },
            {
                'field': 'operation_type',
                'condition': 'is_not_in',
                'value': ['delete'],
            },
        ])
        response = self.client.get('/api/reports/activity-logs-audit-trail/', {
            'filters': filters,
        })

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['count'], 2)
        missing_date = self.client.get('/api/reports/activity-logs-audit-trail/', {
            'columns': 'activity_details,description',
        })
        self.assertEqual(missing_date.status_code, 400)

    def test_audit_filter_choices_include_active_invited_inactive_and_historical_users(self):
        active = User.objects.create_user(username='active-auditor')
        UserProfile.objects.create(
            user=active,
            organization=self.organization,
            role=UserProfile.ADMIN,
        )
        inactive = User.objects.create_user(username='inactive-auditor', is_active=False)
        UserProfile.objects.create(
            user=inactive,
            organization=self.organization,
            role=UserProfile.ADMIN,
        )
        AuditLog.objects.create(
            organization=self.organization,
            username='former-auditor',
            action='update',
            entity_type='Customer',
            entity_id='1',
            summary='Updated customer',
        )
        UserInvitation.objects.create(
            organization=self.organization,
            email='invited-auditor@example.com',
            token='activity-report-invite-token',
        )

        response = self.client.get('/api/reports/activity-logs-audit-trail/')

        self.assertEqual(response.status_code, 200)
        statuses = response.json()['filter_options']['user_statuses']
        self.assertEqual(statuses['active-auditor'], 'Active')
        self.assertEqual(statuses['inactive-auditor'], 'Inactive')
        self.assertEqual(statuses['former-auditor'], 'Historical')
        self.assertEqual(statuses['invited-auditor@example.com'], 'Invited')

    def test_activity_report_accepts_date_ranges_longer_than_two_years(self):
        response = self.client.get('/api/reports/system-mails/', {
            'range': 'custom',
            'start': '2000-01-01',
            'end': '2099-12-31',
        })

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['period'], {
            'start': '2000-01-01',
            'end': '2099-12-31',
        })

    def test_audit_exports_support_xls_and_escape_spreadsheet_formulas(self):
        AuditLog.objects.create(
            organization=self.organization,
            username='activity-report-admin',
            action='update',
            entity_type='Customer',
            entity_id='123',
            summary='=HYPERLINK("https://example.invalid","Open")',
        )
        csv_response = self.client.get('/api/reports/activity-logs-audit-trail/', {
            'export': 'csv',
            'columns': 'date,description',
        })
        self.assertEqual(csv_response.status_code, 200)
        self.assertIn(
            "'=HYPERLINK",
            csv_response.content.decode('utf-8'),
        )

        xls_response = self.client.get('/api/reports/activity-logs-audit-trail/', {
            'export': 'xls',
            'columns': 'date,description',
        })
        self.assertEqual(xls_response.status_code, 200)
        self.assertEqual(
            xls_response['Content-Type'],
            'application/vnd.ms-excel',
        )
        self.assertIn(b'.xls"', xls_response['Content-Disposition'].encode())

    def test_activity_export_refuses_to_silently_truncate_large_reports(self):
        created_at = datetime.datetime.now(datetime_timezone.utc)
        CommunicationEvent.objects.bulk_create([
            CommunicationEvent(
                organization=self.organization,
                channel='email',
                status='sent',
                resource_type='invoice',
                resource_id=index,
                subject='Export limit test',
                created_at=created_at,
            )
            for index in range(10001)
        ], batch_size=1000)

        response = self.client.get('/api/reports/system-mails/', {
            'range': 'custom',
            'start': '2000-01-01',
            'end': '2099-12-31',
            'export': 'csv',
        })

        self.assertEqual(response.status_code, 413)
        self.assertIn('limited to 10,000 rows', response.json()['error'])

    def test_rejects_malformed_audit_filters(self):
        response = self.client.get(
            '/api/reports/activity-logs-audit-trail/',
            {'filters': '[{"field":"ip_address","condition":"is_in","value":"1.2.3.4"}]'},
        )

        self.assertEqual(response.status_code, 400)

    def test_audit_filter_rejects_unhashable_field_values(self):
        response = self.client.get('/api/reports/activity-logs-audit-trail/', {
            'filters': json.dumps([{
                'field': [],
                'condition': 'is_in',
                'value': 'customer',
            }]),
        })

        self.assertEqual(response.status_code, 400)

    def test_audit_history_is_ordered_scoped_and_redacts_secret_fields(self):
        first = AuditLog.objects.create(
            organization=self.organization,
            username=self.user.username,
            action='create',
            entity_type='Invoice',
            entity_id='INV-1',
            summary='Created invoice INV-1',
            new_values={
                'status': 'draft',
                'api_token': 'never-return-this',
                'clientSecret': 'also-never-return-this',
            },
        )
        AuditLog.objects.create(
            organization=self.organization,
            username=self.user.username,
            action='update',
            entity_type='Invoice',
            entity_id='INV-1',
            summary='Updated invoice INV-1',
            previous_values={'status': 'draft'},
            new_values={'status': 'sent'},
        )
        other_org = Organization.objects.create(name='Other Audit Org')
        AuditLog.objects.create(
            organization=other_org,
            username='other',
            action='delete',
            entity_type='Invoice',
            entity_id='INV-1',
            summary='Other organization history',
        )

        response = self.client.get(f'/api/reports/audit-trail/{first.pk}/')

        self.assertEqual(response.status_code, 200)
        history = response.json()['revisions']
        self.assertEqual([event['action'] for event in history], ['create', 'update'])
        self.assertEqual(history[0]['new_values']['api_token'], '[REDACTED]')
        self.assertEqual(history[0]['new_values']['clientSecret'], '[REDACTED]')

    def test_audit_history_is_not_available_across_organizations(self):
        other_org = Organization.objects.create(name='Other Audit Org')
        audit = AuditLog.objects.create(
            organization=other_org,
            username='other',
            action='update',
            entity_type='Customer',
            entity_id='1',
            summary='Other organization activity',
        )

        response = self.client.get(f'/api/reports/audit-trail/{audit.pk}/')

        self.assertEqual(response.status_code, 404)

    def test_exception_report_returns_only_recorded_anomalies(self):
        anomaly = FinancialAnomaly.objects.create(
            organization=self.organization,
            title='Possible duplicate supplier bill',
            anomaly_type='duplicate_bill',
            severity='high',
            description='Two recorded bills share the same reference.',
        )

        response = self.client.get('/api/reports/exception-report/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['count'], 1)
        self.assertEqual(response.json()['results'][0]['exception'], anomaly.title)

    def test_missing_activity_sources_are_explicitly_unavailable(self):
        for report_name in (
            'customer-reviews',
            'api-usage',
            'pending-inventory-valuations',
        ):
            with self.subTest(report=report_name):
                response = self.client.get(f'/api/reports/{report_name}/')
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()['availability'], 'unavailable')
                self.assertEqual(response.json()['results'], [])
                self.assertTrue(response.json()['message'])

    def test_activity_reports_require_an_internal_reporting_role(self):
        cashier = User.objects.create_user(username='activity-report-cashier')
        UserProfile.objects.create(
            user=cashier,
            organization=self.organization,
            role=UserProfile.CASHIER,
        )
        self.client.force_login(cashier)

        response = self.client.get('/api/reports/system-mails/')

        self.assertEqual(response.status_code, 403)

    def test_report_visits_are_user_and_organization_scoped(self):
        visit_response = self.client.post(
            '/api/reports/visits/system-mails/',
        )

        self.assertEqual(visit_response.status_code, 201)
        self.assertEqual(UserReportVisit.objects.count(), 1)
        history_response = self.client.get('/api/reports/visits/system-mails/')
        self.assertEqual(history_response.status_code, 200)
        self.assertEqual(len(history_response.json()['visits']), 1)

        catalog_response = self.client.get('/api/reports/catalog/')
        report = next(
            report for report in catalog_response.json()['reports']
            if report['key'] == 'system-mails'
        )
        self.assertIsNotNone(report['last_visited'])
