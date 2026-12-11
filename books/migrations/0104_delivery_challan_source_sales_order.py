from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('books', '0103_bill_adjustment_creditnote_adjustment_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='deliverychallan',
            name='source_sales_order',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='delivery_challans',
                to='books.salesorder',
            ),
        ),
    ]
