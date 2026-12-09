import base64
import binascii
import re
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from django.utils.html import strip_tags

from books.models import CommunicationEvent
from books import services


class Command(BaseCommand):
    help = 'Send due scheduled communication emails and record provider acceptance.'

    def handle(self, *args, **options):
        stale_before = timezone.now() - timedelta(minutes=10)
        CommunicationEvent.objects.filter(
            channel__in=['email', 'scheduled_email'],
            status='sending',
            updated_at__lt=stale_before,
        ).update(
            status='unknown',
            error_message='Worker stopped while submitting this email. Check provider history before retrying.',
        )

        due_ids = list(CommunicationEvent.objects.filter(
            channel='scheduled_email',
            status='pending',
            scheduled_at__lte=timezone.now(),
        ).order_by('scheduled_at').values_list('pk', flat=True)[:100])

        accepted_count = 0
        failed_count = 0
        for event_id in due_ids:
            with transaction.atomic():
                event = CommunicationEvent.objects.select_for_update().filter(
                    pk=event_id,
                    channel='scheduled_email',
                    status='pending',
                ).first()
                if not event:
                    continue
                event.status = 'sending'
                event.error_message = ''
                event.save(update_fields=['status', 'error_message', 'updated_at'])

            recipients = event.recipients or {}
            to = recipients.get('to') or []
            if not to:
                self._mark_failed(event, 'Scheduled email has no recipient.')
                failed_count += 1
                continue

            try:
                attachments = self._attachments(event.attachments or [])
                sender_identity = services.resolve_organization_email_identity(
                    event.organization,
                    from_email=recipients.get('from_email'),
                    reply_to=recipients.get('reply_to'),
                )
                delivery = services.send_transactional_email(
                    subject=event.subject,
                    text_body=strip_tags(event.body).strip() or event.subject,
                    html_body=event.body,
                    from_email=sender_identity['from_email'],
                    sender_name=sender_identity['sender_name'],
                    reply_to=sender_identity['reply_to'],
                    to=to,
                    cc=recipients.get('cc') or [],
                    bcc=recipients.get('bcc') or [],
                    attachments=attachments,
                )
            except services.CommunicationDispatchError as error:
                event.status = error.status
                event.error_message = str(error)[:4000]
                event.save(update_fields=['status', 'error_message', 'updated_at'])
                failed_count += 1
                continue
            except (ValueError, TypeError, binascii.Error) as error:
                self._mark_failed(event, str(error))
                failed_count += 1
                continue

            event.status = 'sent'
            event.sent_at = timezone.now()
            event.provider_message_id = delivery['message_id']
            event.error_message = ''
            event.save(update_fields=[
                'status', 'sent_at', 'provider_message_id', 'error_message', 'updated_at',
            ])
            accepted_count += 1

        self.stdout.write(self.style.SUCCESS(
            f'Processed due scheduled emails: {accepted_count} accepted, {failed_count} failed or uncertain.'
        ))

    @staticmethod
    def _attachments(items):
        if not isinstance(items, list):
            raise ValueError('Scheduled email attachments must be a list.')
        attachments = []
        total_size = 0
        for item in items:
            if not isinstance(item, dict):
                raise ValueError('Scheduled email attachment metadata is invalid.')
            encoded = item.get('file_data') or ''
            if encoded.startswith('data:'):
                encoded = encoded.split(',', 1)[1] if ',' in encoded else ''
            if not encoded:
                raise ValueError(f'Contents for attachment "{item.get("filename", "file")}" were not saved.')
            try:
                content = base64.b64decode(encoded, validate=True)
            except (binascii.Error, ValueError):
                raise ValueError(f'Attachment "{item.get("filename", "file")}" is invalid.')
            if len(content) > 8 * 1024 * 1024:
                raise ValueError(f'Attachment "{item.get("filename", "file")}" exceeds 8 MB.')
            total_size += len(content)
            if total_size > 20 * 1024 * 1024:
                raise ValueError('Scheduled email attachments exceed 20 MB in total.')
            filename = str(item.get('filename') or '').replace('\\', '/').split('/')[-1]
            filename = re.sub(r'[\r\n]', '', filename)
            if not filename:
                raise ValueError('Scheduled email attachment filename is missing.')
            attachments.append((
                filename[:255],
                content,
                str(item.get('mime_type') or 'application/octet-stream')[:100],
            ))
        return attachments

    @staticmethod
    def _mark_failed(event, message):
        event.status = 'failed'
        event.error_message = str(message)[:4000]
        event.save(update_fields=['status', 'error_message', 'updated_at'])
