from django.db import migrations


def ensure_journal_draft_data_column(apps, schema_editor):
    Journal = apps.get_model('books', 'Journal')
    field = Journal._meta.get_field('draft_data')
    with schema_editor.connection.cursor() as cursor:
        columns = {
            column.name
            for column in schema_editor.connection.introspection.get_table_description(
                cursor, Journal._meta.db_table
            )
        }
    if field.column not in columns:
        schema_editor.add_field(Journal, field)


class Migration(migrations.Migration):
    dependencies = [
        ('books', '0082_alter_paymentreceived_refunded_amount_and_more'),
    ]

    operations = [
        migrations.RunPython(
            ensure_journal_draft_data_column,
            reverse_code=migrations.RunPython.noop,
        ),
    ]
