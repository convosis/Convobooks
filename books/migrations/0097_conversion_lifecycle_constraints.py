from django.db import migrations, models
from django.db.models import Count, Q


def fail_if_duplicate_source_links(apps, schema_editor):
    SalesOrder = apps.get_model('books', 'SalesOrder')
    Invoice = apps.get_model('books', 'Invoice')
    db_alias = schema_editor.connection.alias
    sales_orders = SalesOrder.objects.using(db_alias)
    invoices = Invoice.objects.using(db_alias)
    checks = [
        (sales_orders, 'source_quote_id', 'SalesOrder.source_quote'),
        (invoices, 'source_sales_order_id', 'Invoice.source_sales_order'),
    ]
    duplicate_details = []
    for model, field_name, label in checks:
        duplicate_groups = model.exclude(
            **{f'{field_name}__isnull': True}
        ).values(field_name).annotate(total=Count('pk')).filter(total__gt=1)
        for group in duplicate_groups:
            source_id = group[field_name]
            row_ids = list(
                model.filter(**{field_name: source_id})
                .order_by('pk')
                .values_list('pk', flat=True)
            )
            duplicate_details.append(
                f'{label} source #{source_id} has records {row_ids}'
            )

    direct_invoice_groups = invoices.filter(
        source_quote_id__isnull=False,
        source_sales_order_id__isnull=True,
    ).values('source_quote_id').annotate(total=Count('pk')).filter(total__gt=1)
    for group in direct_invoice_groups:
        source_id = group['source_quote_id']
        row_ids = list(
            invoices.filter(
                source_quote_id=source_id,
                source_sales_order_id__isnull=True,
            ).order_by('pk').values_list('pk', flat=True)
        )
        duplicate_details.append(
            f'Invoice direct source_quote #{source_id} has records {row_ids}'
        )

    if duplicate_details:
        raise RuntimeError(
            'Duplicate historical conversion links must be reviewed before '
            'enabling conversion uniqueness constraints. No records were changed: '
            + '; '.join(duplicate_details[:20])
        )


class Migration(migrations.Migration):

    dependencies = [
        ('books', '0096_bankaccount_blank_branch_default'),
    ]

    operations = [
        migrations.AddField(
            model_name='quote',
            name='status_before_conversion',
            field=models.CharField(blank=True, default='', max_length=20),
        ),
        migrations.AddField(
            model_name='salesorder',
            name='status_before_conversion',
            field=models.CharField(blank=True, default='', max_length=20),
        ),
        migrations.RunPython(fail_if_duplicate_source_links, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name='salesorder',
            constraint=models.UniqueConstraint(
                fields=('source_quote',),
                name='uniq_sales_order_source_quote',
            ),
        ),
        migrations.AddConstraint(
            model_name='invoice',
            constraint=models.UniqueConstraint(
                fields=('source_sales_order',),
                name='uniq_invoice_source_sales_order',
            ),
        ),
        migrations.AddConstraint(
            model_name='invoice',
            constraint=models.UniqueConstraint(
                condition=Q(source_quote__isnull=False, source_sales_order__isnull=True),
                fields=('source_quote',),
                name='uniq_invoice_direct_source_quote',
            ),
        ),
    ]
