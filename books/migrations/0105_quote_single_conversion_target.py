from django.db import migrations, models
from django.db.models import Q


def fail_if_quotes_have_multiple_conversion_targets(apps, schema_editor):
    Quote = apps.get_model('books', 'Quote')
    db_alias = schema_editor.connection.alias
    conflicting_quotes = list(
        Quote.objects.using(db_alias).filter(
            converted_to_invoice_id__isnull=False,
            converted_to_sales_order_id__isnull=False,
        ).order_by('pk').values_list('pk', 'organization_id', 'number')[:20]
    )
    if conflicting_quotes:
        details = ', '.join(
            f'Quote #{quote_id} ({number}, organization #{organization_id})'
            for quote_id, organization_id, number in conflicting_quotes
        )
        raise RuntimeError(
            'Quotes with multiple conversion targets must be reviewed before '
            'enabling the database constraint. No records were changed: '
            + details
        )


class Migration(migrations.Migration):

    dependencies = [
        ('books', '0104_delivery_challan_source_sales_order'),
    ]

    operations = [
        migrations.RunPython(
            fail_if_quotes_have_multiple_conversion_targets,
            migrations.RunPython.noop,
        ),
        migrations.AddConstraint(
            model_name='quote',
            constraint=models.CheckConstraint(
                condition=(
                    Q(converted_to_invoice__isnull=True)
                    | Q(converted_to_sales_order__isnull=True)
                ),
                name='quote_single_conversion_target',
            ),
        ),
    ]
