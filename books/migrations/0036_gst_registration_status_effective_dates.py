from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('books', '0117_salesorder_sent_at')]

    operations = [
        migrations.AlterField(
            model_name='gstregistration',
            name='registration_type',
            field=models.CharField(
                choices=[
                    ('regular', 'Registered Business - Regular'),
                    ('composition', 'Registered Business - Composition'),
                    ('isd', 'Input Service Distributor (ISD)'),
                ], max_length=20, default='regular',
            ),
        ),
        migrations.AddField(
            model_name='gstregistration', name='status',
            field=models.CharField(
                choices=[('active', 'Active'), ('suspended', 'Suspended'), ('cancelled', 'Cancelled'), ('inactive', 'Inactive')],
                max_length=20, default='active',
            ),
        ),
        migrations.AddField(
            model_name='gstregistration', name='effective_from',
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='gstregistration', name='effective_to',
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='gstregistration', name='verification_status',
            field=models.CharField(
                choices=[('unverified', 'Unverified'), ('verified', 'Verified'), ('invalid', 'Invalid')],
                max_length=20, default='unverified',
            ),
        ),
    ]
