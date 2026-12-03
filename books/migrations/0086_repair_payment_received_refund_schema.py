import re
from decimal import Decimal

from django.db import migrations
from django.db.models import Sum


def repair_payment_received_columns(apps, schema_editor):
    PaymentReceived = apps.get_model('books', 'PaymentReceived')
    table = PaymentReceived._meta.db_table
    with schema_editor.connection.cursor() as cursor:
        columns = {
            column.name
            for column in schema_editor.connection.introspection.get_table_description(
                cursor, table
            )
        }

    for field_name in ('refunded_amount', 'description_of_supply'):
        field = PaymentReceived._meta.get_field(field_name)
        if field.column not in columns:
            schema_editor.add_field(PaymentReceived, field)
            columns.add(field.column)

    status_field = PaymentReceived._meta.get_field('status')
    if status_field.column not in columns:
        raise RuntimeError('PaymentReceived.status is missing from the database schema.')

    if schema_editor.connection.vendor != 'postgresql':
        return

    refunded_field = PaymentReceived._meta.get_field('refunded_amount')
    quoted_table = schema_editor.quote_name(table)
    with schema_editor.connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT column_name, data_type, character_maximum_length,
                   numeric_precision, numeric_scale, is_nullable
            FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = %s
              AND column_name IN (%s, %s)
            """,
            [table, refunded_field.column, status_field.column],
        )
        column_info = {row[0]: row[1:] for row in cursor.fetchall()}

        refund_info = column_info.get(refunded_field.column)
        if not refund_info or refund_info[0] not in ('numeric', 'decimal'):
            raise RuntimeError(
                'PaymentReceived.refunded_amount must use a PostgreSQL numeric type.'
            )
        precision, scale, nullable = refund_info[2], refund_info[3], refund_info[4]
        if precision != refunded_field.max_digits or scale != refunded_field.decimal_places:
            cursor.execute(
                f"""
                SELECT 1 FROM {quoted_table}
                WHERE {schema_editor.quote_name(refunded_field.column)} IS NOT NULL
                  AND ABS({schema_editor.quote_name(refunded_field.column)}) >= %s
                LIMIT 1
                """,
                [Decimal(10) ** (refunded_field.max_digits - refunded_field.decimal_places)],
            )
            if cursor.fetchone():
                raise RuntimeError(
                    'PaymentReceived.refunded_amount contains values that do not fit '
                    'the required DecimalField(14, 2).'
                )
            cursor.execute(
                f"""
                SELECT 1 FROM {quoted_table}
                WHERE {schema_editor.quote_name(refunded_field.column)} IS NOT NULL
                  AND {schema_editor.quote_name(refunded_field.column)}
                      <> ROUND(
                          {schema_editor.quote_name(refunded_field.column)},
                          %s
                      )
                LIMIT 1
                """,
                [refunded_field.decimal_places],
            )
            if cursor.fetchone():
                raise RuntimeError(
                    'PaymentReceived.refunded_amount contains values with excess '
                    'decimal places; automatic rounding was refused.'
                )
            cursor.execute(
                f"""
                ALTER TABLE {quoted_table}
                ALTER COLUMN {schema_editor.quote_name(refunded_field.column)}
                TYPE NUMERIC({refunded_field.max_digits}, {refunded_field.decimal_places})
                USING COALESCE(
                    {schema_editor.quote_name(refunded_field.column)}, 0
                )::NUMERIC({refunded_field.max_digits}, {refunded_field.decimal_places})
                """
            )
        elif nullable == 'YES':
            cursor.execute(
                f"""
                UPDATE {quoted_table}
                SET {schema_editor.quote_name(refunded_field.column)} = 0
                WHERE {schema_editor.quote_name(refunded_field.column)} IS NULL
                """
            )
        if nullable == 'YES':
            cursor.execute(
                f"""
                ALTER TABLE {quoted_table}
                ALTER COLUMN {schema_editor.quote_name(refunded_field.column)} SET NOT NULL
                """
            )

        status_info = column_info.get(status_field.column)
        if not status_info:
            raise RuntimeError('PaymentReceived.status is missing after schema repair.')
        status_type, status_length = status_info[0], status_info[1]
        if status_type in ('character varying', 'character') and (
            status_length is None or status_length < status_field.max_length
        ):
            cursor.execute(
                f"""
                ALTER TABLE {quoted_table}
                ALTER COLUMN {schema_editor.quote_name(status_field.column)}
                TYPE VARCHAR({status_field.max_length})
                """
            )
        elif status_type not in ('character varying', 'character', 'text'):
            raise RuntimeError(
                'PaymentReceived.status must use a PostgreSQL character type.'
            )


def backfill_payment_refunds(apps, schema_editor):
    alias = schema_editor.connection.alias
    PaymentReceived = apps.get_model('books', 'PaymentReceived')
    BankTransaction = apps.get_model('books', 'BankTransaction')
    AuditLog = apps.get_model('books', 'AuditLog')
    Journal = apps.get_model('books', 'Journal')

    bank_refunds = {
        row['matched_entity_id']: row['total'] or Decimal('0.00')
        for row in BankTransaction.objects.using(alias).filter(
            matched_entity_type='payment_received_refund',
            matched_entity_id__isnull=False,
        ).values('matched_entity_id').annotate(total=Sum('withdrawal'))
    }

    audited_refunds = {}
    refund_pattern = re.compile(
        r'^Refunded\s+₹\s*([\d,]+(?:\.\d{1,2})?)\s+on payment\b'
    )
    for event in AuditLog.objects.using(alias).filter(
        action='refund',
        entity_type='PaymentReceived',
    ).values('entity_id', 'summary'):
        match = refund_pattern.search(event['summary'] or '')
        if not match:
            continue
        try:
            payment_id = int(event['entity_id'])
            amount = Decimal(match.group(1).replace(',', ''))
        except (TypeError, ValueError):
            continue
        audited_refunds[payment_id] = (
            audited_refunds.get(payment_id, Decimal('0.00')) + amount
        )

    journal_refunds = {
        row['reference']: row['total'] or Decimal('0.00')
        for row in Journal.objects.using(alias).filter(
            entry_type='payment_in_refund',
            items__account__code='1200',
        ).values('reference').annotate(total=Sum('items__debit'))
    }

    for payment in PaymentReceived.objects.using(alias).all().iterator():
        cash_received = payment.amount
        if payment.payment_type == 'customer_advance':
            cash_received += payment.tax_amount
        recorded_refunds = max(
            bank_refunds.get(payment.pk, Decimal('0.00')),
            audited_refunds.get(payment.pk, Decimal('0.00')),
            journal_refunds.get(payment.number, Decimal('0.00')),
            payment.refunded_amount or Decimal('0.00'),
        )
        if payment.status == 'refunded' and recorded_refunds <= 0:
            recorded_refunds = cash_received
        recorded_refunds = min(max(recorded_refunds, Decimal('0.00')), cash_received)

        updates = {}
        if recorded_refunds != payment.refunded_amount:
            updates['refunded_amount'] = recorded_refunds
        if recorded_refunds > 0 and payment.status not in ('draft', 'void'):
            status = 'refunded' if recorded_refunds >= cash_received else 'partially_refunded'
            if payment.status != status:
                updates['status'] = status
        if updates:
            PaymentReceived.objects.using(alias).filter(pk=payment.pk).update(**updates)


class Migration(migrations.Migration):

    dependencies = [
        ('books', '0085_bill_gross_total_bill_net_settlement_bill_tcs_amount_and_more'),
    ]

    operations = [
        migrations.RunPython(
            repair_payment_received_columns,
            reverse_code=migrations.RunPython.noop,
        ),
        migrations.RunPython(
            backfill_payment_refunds,
            reverse_code=migrations.RunPython.noop,
        ),
    ]
