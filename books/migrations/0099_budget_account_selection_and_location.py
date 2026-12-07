from django.db import migrations, models
import django.db.models.deletion


def backfill_budget_account_ids(apps, schema_editor):
    Budget = apps.get_model('books', 'Budget')
    for budget in Budget.objects.exclude(account_id=None).iterator():
        budget.account_ids = [budget.account_id]
        budget.save(update_fields=['account_ids'])


class Migration(migrations.Migration):

    dependencies = [
        ('books', '0098_communication_event_delivery_states'),
    ]

    operations = [
        migrations.AlterField(
            model_name='lockdate',
            name='lock_date',
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AlterField(
            model_name='budget',
            name='financial_year',
            field=models.CharField(max_length=30),
        ),
        migrations.AddField(
            model_name='budget',
            name='account_ids',
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name='budget',
            name='business_location',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='budgets',
                to='books.branch',
            ),
        ),
        migrations.RunPython(backfill_budget_account_ids, migrations.RunPython.noop),
    ]
