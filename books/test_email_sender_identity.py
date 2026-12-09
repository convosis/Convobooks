import json
from email.utils import parseaddr
from io import StringIO
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.conf import settings
from django.core.management import call_command
from django.core import mail
from django.test import SimpleTestCase, override_settings

from . import otp_service, services
from .email_utils import (
    UnauthorizedEmailSender,
    resolve_email_sender,
    resolve_organization_email_identity,
)


class EmailSenderIdentityTests(SimpleTestCase):
    def test_global_display_name_replaces_module_specific_names(self):
        with override_settings(
            EMAIL_FROM_NAME='CONVOBOOKSINFO',
            DEFAULT_FROM_EMAIL='Legacy Name <default@example.com>',
        ):
            address, name, formatted = resolve_email_sender(
                'Gmail Account <verified@example.com>'
            )

        self.assertEqual(address, 'verified@example.com')
        self.assertEqual(name, 'CONVOBOOKSINFO')
        self.assertEqual(formatted, 'CONVOBOOKSINFO <verified@example.com>')

    def test_default_system_senders_use_the_global_display_name(self):
        self.assertEqual(settings.EMAIL_FROM_NAME, 'CONVOBOOKSINFO')
        self.assertEqual(parseaddr(settings.DEFAULT_FROM_EMAIL)[0], 'CONVOBOOKSINFO')
        self.assertEqual(parseaddr(settings.SERVER_EMAIL)[0], 'CONVOBOOKSINFO')

    def test_smtp_uses_organization_name_and_preserves_message_content(self):
        with override_settings(
            EMAIL_FROM_NAME='CONVOBOOKSINFO',
            DEFAULT_FROM_EMAIL='Default Sender <default@example.com>',
            PASSWORD_RESET_EMAIL_CONFIGURED=True,
            BREVO_API_KEY='',
            EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
        ):
            result = services.send_transactional_email(
                subject='Unchanged subject',
                text_body='Unchanged text',
                html_body='<p>Unchanged HTML</p>',
                from_email='Organization Name <verified@example.com>',
                sender_name='Organization Name',
                reply_to='reply@example.com',
                to=['recipient@example.com'],
                attachments=[('document.pdf', b'pdf-content', 'application/pdf')],
            )

        message = mail.outbox[-1]
        self.assertEqual(result['provider'], 'smtp')
        self.assertEqual(message.from_email, 'Organization Name <verified@example.com>')
        self.assertEqual(message.subject, 'Unchanged subject')
        self.assertEqual(message.body, 'Unchanged text')
        self.assertEqual(message.alternatives[0][0], '<p>Unchanged HTML</p>')
        self.assertEqual(message.attachments[0][0], 'document.pdf')
        self.assertEqual(message.reply_to, ['reply@example.com'])

    def test_brevo_transactional_payload_uses_organization_name_and_sender_address(self):
        response = MagicMock()
        response.status = 201
        response.read.return_value = b'{"messageId":"brevo-message"}'
        response.__enter__.return_value = response
        with override_settings(
            EMAIL_FROM_NAME='CONVOBOOKSINFO',
            BREVO_API_KEY='test-api-key',
            DEFAULT_FROM_EMAIL='Default Sender <default@example.com>',
        ):
            with patch('books.services.urllib.request.urlopen', return_value=response) as urlopen:
                result = services.send_transactional_email(
                    subject='Unchanged subject',
                    text_body='Unchanged text',
                    html_body='<p>Unchanged HTML</p>',
                    from_email='Organization Name <verified@example.com>',
                    sender_name='Organization Name',
                    reply_to='reply@example.com',
                    to=['recipient@example.com'],
                    attachments=[('document.pdf', b'pdf-content', 'application/pdf')],
                )

        request = urlopen.call_args.args[0]
        payload = json.loads(request.data.decode('utf-8'))
        self.assertEqual(result['message_id'], 'brevo-message')
        self.assertEqual(
            payload['sender'],
            {'email': 'verified@example.com', 'name': 'Organization Name'},
        )
        self.assertEqual(payload['replyTo'], {'email': 'reply@example.com'})
        self.assertEqual(payload['subject'], 'Unchanged subject')
        self.assertEqual(payload['textContent'], 'Unchanged text')
        self.assertEqual(payload['htmlContent'], '<p>Unchanged HTML</p>')
        self.assertNotIn(b'test-api-key', request.data)

    def test_otp_brevo_payload_ignores_legacy_sender_name_override(self):
        response = MagicMock()
        response.status = 201
        response.__enter__.return_value = response
        with override_settings(
            EMAIL_FROM_NAME='CONVOBOOKSINFO',
            BREVO_SENDER_NAME='Legacy Sender Name',
            BREVO_SENDER_EMAIL='Legacy Sender <verified@example.com>',
            BREVO_API_KEY='test-api-key',
        ):
            with patch('books.otp_service.urllib.request.urlopen', return_value=response) as urlopen:
                result = otp_service.send_brevo_email(
                    'recipient@example.com',
                    'Unchanged OTP subject',
                    '<p>Unchanged OTP</p>',
                    'Unchanged OTP',
                )

        request = urlopen.call_args.args[0]
        payload = json.loads(request.data.decode('utf-8'))
        self.assertTrue(result)
        self.assertEqual(
            payload['sender'],
            {'email': 'verified@example.com', 'name': 'CONVOBOOKSINFO'},
        )

    def test_invalid_sender_address_is_rejected(self):
        with override_settings(
            EMAIL_FROM_NAME='CONVOBOOKSINFO',
            DEFAULT_FROM_EMAIL='default@example.com',
            BREVO_SENDER_EMAIL='fallback@example.com',
        ):
            address, name, formatted = resolve_email_sender('Not an email address')
        self.assertEqual(address, 'fallback@example.com')
        self.assertEqual(name, 'CONVOBOOKSINFO')

    def test_organization_email_is_used_only_when_provider_authorizes_it(self):
        organization = SimpleNamespace(
            name='Northwind Books',
            display_name='Northwind',
            email='accounts@northwind.example',
            email_settings={},
        )
        with override_settings(
            BREVO_API_KEY='',
            DEFAULT_FROM_EMAIL='billing@convosis.example',
            EMAIL_AUTHORIZED_SENDERS=('accounts@northwind.example',),
        ):
            identity = resolve_organization_email_identity(organization)

        self.assertEqual(identity['from_email'], 'accounts@northwind.example')
        self.assertEqual(identity['reply_to'], 'accounts@northwind.example')
        self.assertEqual(identity['sender_name'], 'Northwind Books')

    def test_unverified_organization_email_falls_back_and_other_org_sender_is_denied(self):
        organization = SimpleNamespace(
            name='Northwind Books',
            display_name='Northwind',
            email='accounts@northwind.example',
            email_settings={},
        )
        with override_settings(
            BREVO_API_KEY='',
            DEFAULT_FROM_EMAIL='billing@convosis.example',
            EMAIL_AUTHORIZED_SENDERS=('accounts@other-org.example',),
        ):
            identity = resolve_organization_email_identity(organization)
            self.assertEqual(identity['from_email'], 'billing@convosis.example')
            self.assertEqual(identity['reply_to'], 'accounts@northwind.example')
            with self.assertRaises(UnauthorizedEmailSender):
                resolve_organization_email_identity(
                    organization, from_email='accounts@other-org.example'
                )

    def test_transactional_email_sets_organization_name_and_reply_to_header(self):
        with override_settings(
            EMAIL_FROM_NAME='CONVOBOOKSINFO',
            DEFAULT_FROM_EMAIL='billing@example.com',
            PASSWORD_RESET_EMAIL_CONFIGURED=True,
            BREVO_API_KEY='',
            EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
        ):
            services.send_transactional_email(
                subject='Organization message',
                text_body='Message body',
                from_email='billing@example.com',
                sender_name='Northwind Books',
                reply_to='accounts@northwind.example',
                to=['recipient@example.com'],
            )

        self.assertEqual(mail.outbox[-1].from_email, 'Northwind Books <billing@example.com>')
        self.assertEqual(mail.outbox[-1].reply_to, ['accounts@northwind.example'])

    def test_transactional_email_rejects_reply_to_header_injection(self):
        with self.assertRaises(services.CommunicationDispatchError):
            services.send_transactional_email(
                subject='Organization message',
                text_body='Message body',
                from_email='billing@example.com',
                to=['recipient@example.com'],
                reply_to='accounts@example.com\r\nBcc: other@example.com',
            )

    def test_smtp_diagnostic_does_not_expose_authentication_data(self):
        output = StringIO()
        smtp = MagicMock()
        smtp.starttls.return_value = (220, b'OK')
        smtp.login.return_value = (235, b'OK')
        with override_settings(
            EMAIL_HOST='smtp.example.com',
            EMAIL_PORT=587,
            EMAIL_HOST_USER='private-smtp-login',
            EMAIL_HOST_PASSWORD='private-smtp-password',
            EMAIL_USE_TLS=True,
            EMAIL_USE_SSL=False,
            EMAIL_TIMEOUT=1,
            DEFAULT_FROM_EMAIL='CONVOBOOKSINFO <sender@example.com>',
        ):
            with patch(
                'books.management.commands.test_smtp_delivery.socket.gethostbyname',
                return_value='127.0.0.1',
            ), patch(
                'books.management.commands.test_smtp_delivery.socket.create_connection'
            ), patch(
                'books.management.commands.test_smtp_delivery.smtplib.SMTP',
                return_value=smtp,
            ), patch(
                'books.management.commands.test_smtp_delivery.send_mail',
                return_value=1,
            ):
                call_command(
                    'test_smtp_delivery',
                    recipient='recipient@example.com',
                    verbose=True,
                    stdout=output,
                )

        self.assertNotIn('private-smtp-login', output.getvalue())
        self.assertNotIn('private-smtp-password', output.getvalue())
        self.assertIn('EMAIL_HOST_USER:     [SET]', output.getvalue())
        self.assertIn(
            'Verbose SMTP protocol logging is disabled',
            output.getvalue(),
        )
