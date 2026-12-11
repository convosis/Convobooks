from django.db import migrations, models
import django.db.models.deletion


def link_existing_storage_locations(apps, schema_editor):
    Branch = apps.get_model('books', 'Branch')
    Warehouse = apps.get_model('books', 'Warehouse')
    database = schema_editor.connection.alias

    locations = Branch.objects.using(database).filter(
        location_type='warehouse',
    ).order_by('pk')
    for location in locations.iterator():
        matching = models.Q(name__iexact=location.name)
        if location.prefix:
            matching |= models.Q(code__iexact=location.prefix)
        candidates = Warehouse.objects.using(database).filter(
            organization_id=location.organization_id,
            storage_location__isnull=True,
        ).filter(
            models.Q(business_location_id=location.parent_id)
            | models.Q(business_location__isnull=True)
        ).filter(matching).order_by('pk')
        warehouse = candidates.first()
        if warehouse is None:
            base_code = f'WH-LOC-{location.pk}'
            code = base_code
            suffix = 1
            while Warehouse.objects.using(database).filter(
                organization_id=location.organization_id,
                code=code,
            ).exists():
                suffix += 1
                code = f'{base_code[:25]}-{suffix}'
            warehouse = Warehouse.objects.using(database).create(
                organization_id=location.organization_id,
                name=location.name,
                code=code,
                business_location_id=location.parent_id,
                address=location.address,
                city=location.city,
                state=location.state,
                active=location.active,
            )
        else:
            warehouse.name = location.name
            warehouse.business_location_id = location.parent_id
            warehouse.address = location.address
            warehouse.city = location.city
            warehouse.state = location.state
            warehouse.active = location.active
            warehouse.save(update_fields=[
                'name', 'business_location', 'address', 'city', 'state', 'active',
            ])

        location.inventory_warehouse_id = warehouse.pk
        location.save(update_fields=['inventory_warehouse'])


class Migration(migrations.Migration):
    dependencies = [
        ('books', '0110_stockmovement_status'),
    ]

    operations = [
        migrations.AddField(
            model_name='branch',
            name='inventory_warehouse',
            field=models.OneToOneField(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name='storage_location',
                to='books.warehouse',
            ),
        ),
        migrations.AlterField(
            model_name='warehouse',
            name='name',
            field=models.CharField(max_length=120),
        ),
        migrations.RunPython(link_existing_storage_locations, migrations.RunPython.noop),
    ]
