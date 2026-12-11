from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('books', '0080_merge_payment_migration_heads'),
    ]

    operations = [
        migrations.AddField(
            model_name='paymentreceived',
            name='refunded_amount',
            field=models.DecimalField(decimal_places=2, default=0, max_digits=18),
        ),
        migrations.AlterField(
            model_name='paymentreceived',
            name='status',
            field=models.CharField(
                choices=[
                    ('draft', 'Draft'), ('paid', 'Paid'), ('void', 'Void'),
                    ('refunded', 'Refunded'), ('partially_refunded', 'Partially Refunded'),
                ],
                default='paid',
                max_length=24,
            ),
        ),
    ]
