import importlib
from datetime import date
from decimal import Decimal

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase

from books.models import (
    AuditLog,
    BankAccount,
    BankTransaction,
    Customer,
    Organization,
    PaymentReceived,
)


class PaymentRefundSchemaRepairTests(TransactionTestCase):
    reset_sequences = True

    def test_repairs_missing_columns_and_backfills_refund_history(self):
        refunded_amount_field = PaymentReceived._meta.get_field('refunded_amount')
        self.assertEqual(refunded_amount_field.max_digits, 14)
        self.assertEqual(refunded_amount_field.decimal_places, 2)
        self.assertEqual(refunded_amount_field.default, Decimal('0.00'))

        organization = Organization.get()
        customer = Customer.objects.create(
            organization=organization,
            name='Refund Migration Test Customer',
            state='Kerala',
        )
        bank_account = BankAccount.objects.create(
            organization=organization,
            name='Refund Migration Test Bank',
            bank_name='Test Bank',
            account_number='REFUND-MIGRATION-TEST',
        )
        partially_refunded = PaymentReceived.objects.create(
            organization=organization,
            customer=customer,
            number='REFUND-MIGRATION-PARTIAL',
            date=date(2026, 1, 1),
            amount=Decimal('1000.00'),
            status='partially_refunded',
            notes='Preserve this receipt',
        )
        fully_refunded = PaymentReceived.objects.create(
            organization=organization,
            customer=customer,
            number='REFUND-MIGRATION-FULL',
            date=date(2026, 1, 1),
            amount=Decimal('50.00'),
            status='refunded',
        )
        audit_backed_payment = PaymentReceived.objects.create(
            organization=organization,
            customer=customer,
            number='REFUND-MIGRATION-AUDIT',
            date=date(2026, 1, 1),
            amount=Decimal('300.00'),
            status='partially_refunded',
        )
        BankTransaction.objects.create(
            organization=organization,
            bank_account=bank_account,
            date=date(2026, 1, 2),
            description='Refund of payment received',
            withdrawal=Decimal('125.50'),
            matched_entity_type='payment_received_refund',
            matched_entity_id=partially_refunded.pk,
        )
        AuditLog.objects.create(
            organization=organization,
            action='refund',
            entity_type='PaymentReceived',
            entity_id=str(audit_backed_payment.pk),
            summary=f'Refunded ₹75.25 on payment {audit_backed_payment.number}',
        )

        with connection.schema_editor() as schema_editor:
            schema_editor.remove_field(
                PaymentReceived,
                PaymentReceived._meta.get_field('refunded_amount'),
            )
            schema_editor.remove_field(
                PaymentReceived,
                PaymentReceived._meta.get_field('description_of_supply'),
            )

        migration = importlib.import_module(
            'books.migrations.0086_repair_payment_received_refund_schema'
        )
        migration_apps = MigrationExecutor(connection).loader.project_state(
            [('books', '0085_bill_gross_total_bill_net_settlement_bill_tcs_amount_and_more')]
        ).apps
        with connection.schema_editor() as schema_editor:
            migration.repair_payment_received_columns(migration_apps, schema_editor)
            migration.backfill_payment_refunds(migration_apps, schema_editor)

        partially_refunded.refresh_from_db()
        fully_refunded.refresh_from_db()
        audit_backed_payment.refresh_from_db()
        self.assertEqual(partially_refunded.refunded_amount, Decimal('125.50'))
        self.assertEqual(partially_refunded.status, 'partially_refunded')
        self.assertEqual(partially_refunded.notes, 'Preserve this receipt')
        self.assertEqual(fully_refunded.refunded_amount, Decimal('50.00'))
        self.assertEqual(fully_refunded.status, 'refunded')
        self.assertEqual(audit_backed_payment.refunded_amount, Decimal('75.25'))
        self.assertEqual(audit_backed_payment.status, 'partially_refunded')
