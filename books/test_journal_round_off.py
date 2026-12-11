import json
from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase

from books.models import Account, Journal, JournalItem, Organization, UserProfile


class JournalRoundOffTests(TestCase):
    def setUp(self):
        user = get_user_model().objects.create_user(username='roundoff-owner', password='secret')
        self.org = Organization.objects.create(name='Round Off Test Org', owner=user, state='Kerala')
        UserProfile.objects.create(user=user, organization=self.org, role=UserProfile.ADMIN)
        self.user = user
        self.debit_account = Account.objects.create(
            organization=self.org, code='RO-EXP', name='Round Off Test Expense', account_type=Account.EXPENSE
        )
        self.credit_account = Account.objects.create(
            organization=self.org, code='RO-PAY', name='Round Off Test Payable', account_type=Account.LIABILITY
        )
        self.client.force_login(user)

    def post_journal(self, *, debit, credit, round_off, status='published'):
        return self.client.post(
            '/api/manual-journals/',
            data=json.dumps({
                'date': '2026-12-01',
                'notes': 'Round off test',
                'status': status,
                'round_off': str(round_off),
                'lines': [
                    {'account': self.debit_account.pk, 'debit': str(debit), 'credit': '0'},
                    {'account': self.credit_account.pk, 'debit': '0', 'credit': str(credit)},
                ],
            }),
            content_type='application/json',
        )

    def test_positive_round_off_posts_debit_to_dedicated_account(self):
        response = self.post_journal(debit='100.00', credit='100.25', round_off='0.25')
        self.assertEqual(response.status_code, 201, response.content)
        journal = Journal.objects.get(pk=response.json()['id'])
        self.assertEqual(journal.round_off, Decimal('0.25'))
        round_line = journal.items.get(description='Round Off')
        self.assertEqual(round_line.account.code, '4210')
        self.assertEqual(round_line.debit, Decimal('0.25'))
        self.assertEqual(round_line.credit, Decimal('0.00'))
        self.assertEqual(sum(i.debit for i in journal.items.all()), sum(i.credit for i in journal.items.all()))

    def test_negative_round_off_posts_credit_to_dedicated_account(self):
        response = self.post_journal(debit='100.48', credit='100.00', round_off='-0.48')
        self.assertEqual(response.status_code, 201, response.content)
        journal = Journal.objects.get(pk=response.json()['id'])
        round_line = journal.items.get(description='Round Off')
        self.assertEqual(round_line.account.code, '4210')
        self.assertEqual(round_line.debit, Decimal('0.00'))
        self.assertEqual(round_line.credit, Decimal('0.48'))
        self.assertEqual(sum(i.debit for i in journal.items.all()), sum(i.credit for i in journal.items.all()))

    def test_zero_round_off_preserves_balanced_lines_without_extra_line(self):
        response = self.post_journal(debit='100.00', credit='100.00', round_off='0.00')
        self.assertEqual(response.status_code, 201, response.content)
        journal = Journal.objects.get(pk=response.json()['id'])
        self.assertEqual(journal.round_off, Decimal('0.00'))
        self.assertFalse(journal.items.filter(description='Round Off').exists())

    def test_api_rejects_manipulated_round_off(self):
        response = self.post_journal(debit='100.00', credit='100.00', round_off='0.25')
        self.assertEqual(response.status_code, 400)
        self.assertIn('Round Off must equal', response.json()['message'])

    def test_draft_round_off_is_persisted_and_published_once(self):
        draft = self.post_journal(debit='100.48', credit='100.00', round_off='-0.48', status='draft')
        self.assertEqual(draft.status_code, 201, draft.content)
        journal_id = draft.json()['id']
        journal = Journal.objects.get(pk=journal_id)
        self.assertEqual(journal.round_off, Decimal('-0.48'))
        publish = self.client.post(f'/api/manual-journals/{journal_id}/publish/', data='{}', content_type='application/json')
        self.assertEqual(publish.status_code, 200, publish.content)
        journal.refresh_from_db()
        self.assertEqual(journal.items.filter(description='Round Off').count(), 1)
        self.assertEqual(sum(i.debit for i in journal.items.all()), sum(i.credit for i in journal.items.all()))
