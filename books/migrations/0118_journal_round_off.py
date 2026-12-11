from decimal import Decimal

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('books', '0117_salesorder_sent_at'),
        ('books', '0036_gst_registration_status_effective_dates'),
    ]

    operations = [
        migrations.AddField(
            model_name='journal',
            name='round_off',
            field=models.DecimalField(decimal_places=2, default=Decimal('0.00'), max_digits=14),
        ),
    ]
