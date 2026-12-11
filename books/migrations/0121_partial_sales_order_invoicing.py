from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ('books', '0120_creditnote_communication'),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name='invoice',
            name='uniq_invoice_source_sales_order',
        ),
        migrations.AddField(
            model_name='invoiceline',
            name='source_sales_order_line',
            field=models.ForeignKey(
                blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL,
                related_name='invoice_lines', to='books.salesorderline',
            ),
        ),
    ]
