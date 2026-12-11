from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('books', '0118_journal_round_off'),
    ]

    operations = [
        migrations.AddField(
            model_name='creditnote',
            name='accounts_receivable',
            field=models.CharField(blank=True, default='Accounts Receivable', max_length=120),
        ),
        migrations.AddField(
            model_name='creditnote',
            name='billing_address_data',
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name='creditnote',
            name='custom_fields_data',
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name='creditnote',
            name='shipping_address_data',
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
