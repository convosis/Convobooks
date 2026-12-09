import json
import threading
import time
from decimal import Decimal
from django.test import TransactionTestCase, Client
from django.contrib.auth import get_user_model
from books.models import (
    Organization, UserProfile, TransactionSeries, DocumentNumberSeries, BusinessLocation,
    Invoice, Quote, SalesOrder, Bill, PurchaseOrder, RetainerInvoice,
    CreditNote, VendorCredit, DeliveryChallan, StockTransfer, StockMovement,
    PaymentReceived, PaymentMade, Customer, Item, DocumentNumberAllocation,
    DocumentNumberSeriesCounter, BankAccount, BankTransaction, Account, Warehouse,
    RecurringInvoice
)
from books import services

User = get_user_model()

def to_str(val):
    if isinstance(val, dict):
        return val.get('formatted') or val.get('next_number') or ''
    return str(val)

class TransactionNumberSeriesIntegrationTests(TransactionTestCase):
    def setUp(self):
        self.org_name = "Test Series Org Automated Test"
        self.org = Organization.objects.filter(name=self.org_name).first()
        if not self.org:
            self.org = Organization.objects.create(name=self.org_name, legal_name=self.org_name, state="Kerala")

        self.user = User.objects.filter(username="test_series_tester").first()
        if not self.user:
            self.user = User.objects.create_user(username="test_series_tester", email="tester@convosis.com", password="Password123!")

        self.profile, _ = UserProfile.objects.get_or_create(user=self.user, defaults={'organization': self.org, 'role': UserProfile.ADMIN})
        self.profile.organization = self.org
        self.profile.role = UserProfile.ADMIN
        self.profile.save()

        self.client = Client()
        self.client.force_login(self.user)

    def test_preview_uses_document_type_when_series_and_group_id_are_provided(self):
        group = TransactionSeries.objects.create(
            organization=self.org,
            name='Preview Isolation Series',
            is_active=True,
        )
        DocumentNumberSeries.objects.create(
            organization=self.org,
            series_group=group,
            name=group.name,
            document_type='invoices',
            prefix='INV/${FY}/',
            next_number=20,
            padding=5,
            active=True,
        )
        DocumentNumberSeries.objects.create(
            organization=self.org,
            series_group=group,
            name=group.name,
            document_type='sales_orders',
            prefix='CON-SO-',
            next_number=2621,
            padding=6,
            active=True,
        )

        invoice_preview = services.preview_document_number(
            'INV', org=self.org, series=group.name, series_id=group.pk
        )
        sales_order_preview = services.preview_document_number(
            'SO', org=self.org, series=group.name, series_id=group.pk
        )

        self.assertEqual(
            invoice_preview['formatted'],
            f"INV/{services.get_financial_year(org=self.org)}/00020",
        )
        self.assertEqual(sales_order_preview['formatted'], 'CON-SO-002621')

    def test_shared_branch_series_uses_one_counter_concurrently(self):
        north = BusinessLocation.objects.create(
            organization=self.org,
            name='Shared Series North',
            prefix='NORTH',
            location_type=BusinessLocation.LOCATION_TYPE_BUSINESS,
            active=True,
        )
        south = BusinessLocation.objects.create(
            organization=self.org,
            name='Shared Series South',
            prefix='SOUTH',
            location_type=BusinessLocation.LOCATION_TYPE_BUSINESS,
            active=True,
        )
        series = DocumentNumberSeries.objects.create(
            organization=self.org,
            name='Shared Branch Numbering Series',
            document_type='invoices',
            business_location=north,
            prefix='SH-',
            starting_number=1,
            next_number=1,
            padding=5,
            reset_annually=False,
            active=True,
        )
        north.transaction_series.add(series)

        first_number = services.next_document_number(
            'INV', org=self.org, date='2026-11-15', series_id=series.pk,
            branch=north.name, business_location_id=north.pk,
        )
        self.assertEqual(to_str(first_number), 'SH-00001')

        south.transaction_series.add(series)
        south.default_transaction_series = series
        south.save(update_fields=['default_transaction_series', 'updated_at'])
        series.branch = north.name
        series.save(update_fields=['branch', 'updated_at'])
        self.assertEqual(
            services._select_document_number_series(
                'INV',
                org=self.org,
                date='2026-11-15',
                branch=south.name,
                business_location_id=south.pk,
            ).pk,
            series.pk,
        )
        second_number = services.next_document_number(
            'INV', org=self.org, date='2026-11-15', series_id=series.pk,
            branch=south.name, business_location_id=south.pk,
        )
        self.assertEqual(to_str(second_number), 'SH-00002')

        from django.db import IntegrityError, OperationalError, connection
        concurrent_numbers = []
        allocation_errors = []
        lock = threading.Lock()
        branch_args = [
            (north.pk, north.name),
            (south.pk, south.name),
        ]

        def allocate_worker(index):
            connection.close()
            branch_id, branch_name = branch_args[index % len(branch_args)]
            for attempt in range(15):
                try:
                    number = services.next_document_number(
                        'INV',
                        org=Organization.objects.get(pk=self.org.pk),
                        date='2026-11-15',
                        series_id=series.pk,
                        branch=branch_name,
                        business_location_id=branch_id,
                    )
                    with lock:
                        concurrent_numbers.append(to_str(number))
                    break
                except (IntegrityError, OperationalError) as error:
                    with lock:
                        allocation_errors.append(f'{type(error).__name__}: {error}')
                    time.sleep(0.05 * (attempt + 1))
                finally:
                    connection.close()

        threads = [
            threading.Thread(target=allocate_worker, args=(index,))
            for index in range(10)
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        self.assertEqual(
            len(concurrent_numbers),
            10,
            f'Allocated {len(concurrent_numbers)} numbers; database retries: {allocation_errors}',
        )
        self.assertEqual(len(set(concurrent_numbers)), 10, concurrent_numbers)
        self.assertEqual(
            DocumentNumberSeriesCounter.objects.filter(
                series=series,
                financial_year='*',
                branch_prefix='',
                customer_type_prefix='',
            ).get().next_number,
            13,
        )
        self.assertFalse(DocumentNumberSeriesCounter.objects.filter(
            series=series, financial_year='*', branch_prefix='SOUTH'
        ).exists())
        south.default_transaction_series = None
        south.save(update_fields=['default_transaction_series', 'updated_at'])
        south.transaction_series.remove(series)
        after_unsharing = services.next_document_number(
            'INV', org=self.org, date='2026-11-15', series_id=series.pk,
            branch=north.name, business_location_id=north.pk,
        )
        self.assertEqual(to_str(after_unsharing), 'SH-00013')

    def test_all_18_cases(self):
        org = self.org
        client = self.client
        test_user = self.user

        # Clean prior test state
        DocumentNumberAllocation.objects.filter(organization=org).delete()
        DocumentNumberSeries.objects.filter(organization=org, name='Kerala Branch Series').delete()
        TransactionSeries.objects.filter(organization=org, name='Kerala Branch Series').delete()
        Invoice.objects.filter(organization=org).delete()
        Quote.objects.filter(organization=org).delete()
        SalesOrder.objects.filter(organization=org).delete()

        # Case 1: Series Creation Verification
        res = client.post('/api/settings/transaction-series/', data=json.dumps({
            'name': 'Kerala Branch Series',
            'branch': 'Kochi',
            'location': 'Kochi Warehouse',
            'is_default': False,
            'is_active': True,
            'items': [
                {'document_type': 'invoices', 'prefix': 'KER-INV-', 'next_number': '000001'},
                {'document_type': 'recurring_invoices', 'prefix': 'KER-REC-', 'next_number': '000001'}
            ]
        }), content_type='application/json')
        self.assertEqual(res.status_code, 201)

        prev = services.preview_document_number('INV', org=org, series='Kerala Branch Series')
        self.assertEqual(prev['formatted'], 'KER-INV-000001')

        # Case 2: Prefix Modification
        ts = TransactionSeries.objects.get(organization=org, name='Kerala Branch Series')
        res = client.put(f'/api/settings/transaction-series/{ts.id}/', data=json.dumps({
            'name': 'Kerala Branch Series',
            'branch': 'Kochi',
            'location': 'Kochi Warehouse',
            'is_default': False,
            'is_active': True,
            'items': [
                {'document_type': 'invoices', 'prefix': 'KL-INV-', 'next_number': '000001'}
            ]
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)

        prev = services.preview_document_number('INV', org=org, series='Kerala Branch Series')
        self.assertEqual(prev['formatted'], 'KL-INV-000001')

        # Case 3: Next Number Modification
        res = client.put(f'/api/settings/transaction-series/{ts.id}/', data=json.dumps({
            'name': 'Kerala Branch Series',
            'branch': 'Kochi',
            'location': 'Kochi Warehouse',
            'is_default': False,
            'is_active': True,
            'items': [
                {'document_type': 'invoices', 'prefix': 'KL-INV-', 'next_number': '000500'}
            ]
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)

        prev = services.preview_document_number('INV', org=org, series='Kerala Branch Series')
        self.assertEqual(prev['formatted'], 'KL-INV-000500')

        # Case 4: Default Series Change
        res = client.put(f'/api/settings/transaction-series/{ts.id}/', data=json.dumps({
            'name': 'Kerala Branch Series',
            'branch': 'Kochi',
            'location': 'Kochi Warehouse',
            'is_default': True,
            'is_active': True
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)

        prev = services.preview_document_number('INV', org=org)
        self.assertEqual(prev['formatted'], 'KL-INV-000500')

        # Restore default series back to Head Office
        ho_ts, _ = TransactionSeries.objects.get_or_create(organization=org, name='Head Office', defaults={'is_default': True, 'is_active': True})
        TransactionSeries.objects.filter(organization=org).exclude(pk=ho_ts.pk).update(is_default=False)
        DocumentNumberSeries.objects.filter(organization=org).exclude(series_group=ho_ts).update(is_default=False)
        ho_ts.is_default = True
        ho_ts.save()

        # Case 5: Multi-Series Verification
        ho_inv_series, _ = DocumentNumberSeries.objects.get_or_create(
            organization=org, series_group=ho_ts, document_type='invoices',
            defaults={'prefix': 'HO-INV-', 'next_number': 100, 'padding': 4}
        )
        ho_inv_series.prefix = 'HO-INV-'
        ho_inv_series.next_number = 100
        ho_inv_series.padding = 4
        ho_inv_series.save()

        prev_ho = services.preview_document_number('INV', org=org, series='Head Office')
        prev_kl = services.preview_document_number('INV', org=org, series='Kerala Branch Series')
        self.assertEqual(prev_ho['formatted'], 'HO-INV-0100')
        self.assertEqual(prev_kl['formatted'], 'KL-INV-000500')

        # Case 6: Sequential Invoice Generation
        allocated = []
        for _ in range(5):
            num_res = services.next_document_number('INV', org=org, series='Kerala Branch Series')
            allocated.append(to_str(num_res))
        expected = ['KL-INV-000500', 'KL-INV-000501', 'KL-INV-000502', 'KL-INV-000503', 'KL-INV-000504']
        self.assertEqual(allocated, expected)

        # Case 7: Module Independence
        so_num = to_str(services.next_document_number('SO', org=org, series='Kerala Branch Series'))
        inv_num = to_str(services.next_document_number('INV', org=org, series='Kerala Branch Series'))
        self.assertNotEqual(so_num, inv_num)
        self.assertEqual(inv_num, 'KL-INV-000505')

        # Case 8: Document Conversion Numbering
        cust, _ = Customer.objects.get_or_create(organization=org, name="Test Customer Automated", defaults={'currency': 'INR'})
        q = Quote.objects.create(
            organization=org, customer=cust, date='2026-11-15', due_date='2026-11-15',
            place_of_supply='Kerala', number="TEST-QT-001", total=Decimal('100.00'),
            status='open', transaction_series='Kerala Branch Series'
        )
        res = client.post(f'/api/quotes/{q.id}/convert-to-sales-order/', data='{}', content_type='application/json')
        self.assertEqual(res.status_code, 200)
        so_rec = SalesOrder.objects.filter(source_quote=q).first()
        self.assertIsNotNone(so_rec)
        self.assertTrue(so_rec.number.startswith('SO-') or so_rec.number.startswith('KL-SO-'))

        # Case 9: Recurring Invoice Generation
        rec_prof = RecurringInvoice.objects.create(
            organization=org, customer=cust, profile_name="Monthly Support",
            start_date='2026-11-15', next_date='2026-11-15', frequency='monthly', status='active', total=Decimal('500.00'),
            branch='Kochi'
        )
        inv_from_rec = services.generate_invoice_from_recurring_profile(rec_prof)
        self.assertIsNotNone(inv_from_rec)
        self.assertTrue(inv_from_rec.number.startswith('KER-REC-'), inv_from_rec.number)

        # Case 10: Document Cloning
        base_inv = Invoice.objects.create(
            organization=org, customer=cust, date='2026-11-15', due_date='2026-11-15',
            place_of_supply='Kerala', number="KL-INV-000777", total=Decimal('100.00'),
            transaction_series='Kerala Branch Series'
        )
        res = client.post(f'/api/invoices/{base_inv.id}/clone/', data='{}', content_type='application/json')
        self.assertEqual(res.status_code, 200)
        cloned_data = json.loads(res.content)
        self.assertNotEqual(cloned_data['number'], base_inv.number)

        # Case 11: Manual Numbering & Duplicate Validation
        Invoice.objects.create(
            organization=org, customer=cust, date='2026-11-15', due_date='2026-11-15',
            place_of_supply='Kerala', number="MANUAL-INV-001", total=Decimal('100.00')
        )
        res = client.post('/api/invoices/', data=json.dumps({
            'customer': cust.id,
            'number': 'MANUAL-INV-001',
            'date': '2026-11-15',
            'due_date': '2026-11-15',
            'place_of_supply': 'Kerala',
            'lines': [{'description': 'Line 1', 'quantity': 1, 'rate': 100}]
        }), content_type='application/json')
        self.assertEqual(res.status_code, 400)

        # Advance counter on manual higher number
        services.sync_series_counter_from_manual_number(org, 'invoices', 'KL-INV-000999', series='Kerala Branch Series')
        prev_after_manual = services.preview_document_number('INV', org=org, series='Kerala Branch Series')
        self.assertEqual(prev_after_manual['formatted'], 'KL-INV-001000')

        # Case 12: Document Deletion Behavior
        num_to_delete = to_str(services.next_document_number('INV', org=org, series='Kerala Branch Series'))
        del_inv = Invoice.objects.create(
            organization=org, customer=cust, date='2026-11-15', due_date='2026-11-15',
            place_of_supply='Kerala', number=num_to_delete, total=Decimal('100.00'),
            transaction_series='Kerala Branch Series'
        )
        del_inv.delete()
        next_after_del = services.preview_document_number('INV', org=org, series='Kerala Branch Series')['formatted']
        self.assertGreater(next_after_del, num_to_delete)

        # Case 13: Concurrency Test
        import time
        from django.db import IntegrityError, OperationalError, connection
        concurrent_numbers = []
        allocation_errors = []
        lock = threading.Lock()
        def allocate_worker():
            from django.db import connection
            connection.close()
            for attempt in range(15):
                try:
                    n = to_str(services.next_document_number('INV', org=org, series='Kerala Branch Series'))
                    with lock:
                        concurrent_numbers.append(n)
                    break
                except (IntegrityError, OperationalError) as error:
                    with lock:
                        allocation_errors.append(f'{type(error).__name__}: {error}')
                    time.sleep(0.05 * (attempt + 1))
                finally:
                    connection.close()

        threads = [threading.Thread(target=allocate_worker) for _ in range(10)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        self.assertEqual(
            len(concurrent_numbers), 10,
            f'Allocated {len(concurrent_numbers)} numbers; database retries: {allocation_errors}'
        )
        self.assertEqual(len(set(concurrent_numbers)), 10, concurrent_numbers)

        # Case 14: Organization Isolation
        other_org = Organization.objects.filter(name="Other Test Org Automated").first()
        if not other_org:
            other_org = Organization.objects.create(name="Other Test Org Automated", legal_name="Other Test Org Automated")
        services.ensure_default_transaction_series(other_org)

        prev_org1 = services.preview_document_number('INV', org=org, series='Head Office')['formatted']
        prev_org2 = services.preview_document_number('INV', org=other_org, series='Head Office')['formatted']

        services.next_document_number('INV', org=org, series='Head Office')
        prev_org1_after = services.preview_document_number('INV', org=org, series='Head Office')['formatted']
        prev_org2_after = services.preview_document_number('INV', org=other_org, series='Head Office')['formatted']

        self.assertNotEqual(prev_org1_after, prev_org1)
        self.assertEqual(prev_org2_after, prev_org2)

        # Case 15: Branch / Location Auto-Selection
        resolved_series = services._select_document_number_series('invoices', org=org, branch='Kochi')
        self.assertEqual(resolved_series.series_group.name, 'Kerala Branch Series')

        # Case 16: Deactivated Series
        ts.is_active = False
        ts.save()
        active_series = services.get_active_transaction_series(org)
        self.assertFalse(any(s.id == ts.id for s in active_series))
        ts.is_active = True
        ts.save()

        # Case 17: Configuration Persistence Across Reloads
        dns_item = DocumentNumberSeries.objects.filter(series_group=ts, document_type='invoices').first()
        dns_item.prefix = 'KL-PERSIST-'
        dns_item.next_number = 8888
        dns_item.padding = 6
        dns_item.save()
        counter = DocumentNumberSeriesCounter.objects.get(
            series=dns_item,
            financial_year='*',
            branch_prefix='',
            customer_type_prefix='',
        )
        counter.next_number = 8888
        counter.save(update_fields=['next_number'])

        reloaded = DocumentNumberSeries.objects.get(pk=dns_item.pk)
        self.assertEqual(reloaded.prefix, 'KL-PERSIST-')
        self.assertEqual(reloaded.next_number, 8888)
        self.assertEqual(reloaded.padding, 6)
        prev_persisted = services.preview_document_number('INV', org=org, series=ts.name)
        self.assertEqual(prev_persisted['formatted'], 'KL-PERSIST-008888')

        # Verify allocation and preview parity for every supported series.
        for item in services.SUPPORTED_TRANSACTION_TYPES:
            alias = item['pfx']
            p = services.preview_document_number(alias, org=org, series='Head Office')
            n = to_str(services.next_document_number(alias, org=org, series='Head Office'))
            self.assertTrue(bool(n), f"Failed allocation for {alias}")
            self.assertEqual(n, p['formatted'], f"Preview did not match allocation for {alias}")

    def test_settings_table_reflects_saved_prefix_preview_and_next_number(self):
        group = TransactionSeries.objects.create(
            organization=self.org,
            name='Settings Table Verification',
            is_active=True,
        )
        DocumentNumberSeries.objects.create(
            organization=self.org,
            series_group=group,
            name=group.name,
            document_type='invoices',
            prefix='AUDIT/%FY%/',
            next_number=7,
            padding=5,
            active=True,
        )

        response = self.client.get(f'/api/settings/transaction-series/?series_id={group.pk}')
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        invoice = next(item for item in payload['items'] if item['document_type'] == 'invoices')
        self.assertEqual(invoice['prefix'], 'AUDIT/%FY%/')
        self.assertEqual(invoice['next_number'], 7)
        self.assertEqual(
            invoice['sample_preview'],
            f"AUDIT/{services.get_financial_year(org=self.org)}/00007",
        )
        types = [item['document_type'] for item in payload['items']]
        self.assertEqual(len(types), len(set(types)))
        self.assertIn('customers', types)
        self.assertIn('bank_transfers', types)
        self.assertIn('accounts', types)
        self.assertIn('warehouses', types)

        invalid_prefix = self.client.put(
            f'/api/settings/transaction-series/{group.pk}/',
            data=json.dumps({'items': [{'document_type': 'invoices', 'prefix': ''}]}),
            content_type='application/json',
        )
        self.assertEqual(invalid_prefix.status_code, 400)
        invalid_next = self.client.put(
            f'/api/settings/transaction-series/{group.pk}/',
            data=json.dumps({'items': [{'document_type': 'invoices', 'next_number': -1}]}),
            content_type='application/json',
        )
        self.assertEqual(invalid_next.status_code, 400)

        update = self.client.put(
            f'/api/settings/transaction-series/{group.pk}/',
            data=json.dumps({
                'items': [{
                    'document_type': 'invoices',
                    'prefix': 'UPDATED/%FY%/',
                    'next_number': '000012',
                    'padding': 6,
                }]
            }),
            content_type='application/json',
        )
        self.assertEqual(update.status_code, 200)
        reloaded = self.client.get(f'/api/settings/transaction-series/?series_id={group.pk}').json()
        invoice = next(item for item in reloaded['items'] if item['document_type'] == 'invoices')
        self.assertEqual(invoice['prefix'], 'UPDATED/%FY%/')
        self.assertEqual(invoice['next_number'], 12)
        self.assertEqual(
            invoice['sample_preview'],
            f"UPDATED/{services.get_financial_year(org=self.org)}/000012",
        )

        generated = services.next_document_number('INV', org=self.org, series=group.name)
        self.assertEqual(generated, invoice['sample_preview'])
        following = self.client.get(f'/api/settings/transaction-series/?series_id={group.pk}').json()
        invoice = next(item for item in following['items'] if item['document_type'] == 'invoices')
        self.assertEqual(invoice['next_number'], 13)
        self.assertEqual(
            invoice['sample_preview'],
            f"UPDATED/{services.get_financial_year(org=self.org)}/000013",
        )

    def test_financial_year_counter_resets_and_failed_transaction_rolls_back(self):
        group = TransactionSeries.objects.create(
            organization=self.org,
            name='Financial Year Counter Verification',
            is_active=True,
        )
        DocumentNumberSeries.objects.create(
            organization=self.org,
            series_group=group,
            name=group.name,
            document_type='invoices',
            prefix='FY/%FY%/',
            next_number=1,
            starting_number=1,
            padding=5,
            active=True,
            reset_annually=True,
        )
        first = services.next_document_number('INV', org=self.org, date='2026-10-15', series=group.name)
        next_year = services.next_document_number('INV', org=self.org, date='2027-05-15', series=group.name)
        self.assertTrue(first.endswith('/00001'))
        self.assertTrue(next_year.endswith('/00001'))

        future_org = Organization.objects.create(
            name='Rollback Numbering Org',
            legal_name='Rollback Numbering Org',
            state='Kerala',
        )
        services.ensure_default_transaction_series(future_org)
        preview = services.preview_document_number('INV', org=future_org)
        from django.db import transaction
        with self.assertRaises(RuntimeError):
            with transaction.atomic():
                services.next_document_number('INV', org=future_org)
                raise RuntimeError('force transaction rollback')
        self.assertEqual(
            services.preview_document_number('INV', org=future_org)['formatted'],
            preview['formatted'],
        )

    def test_bank_documents_use_their_configured_series(self):
        source = BankAccount.objects.create(
            organization=self.org,
            name='Series Source Bank',
            bank_name='Test Bank',
            account_number='SERIES-SOURCE',
            opening_balance=Decimal('500.00'),
            current_balance=Decimal('500.00'),
        )
        destination = BankAccount.objects.create(
            organization=self.org,
            name='Series Destination Bank',
            bank_name='Test Bank',
            account_number='SERIES-DESTINATION',
            current_balance=Decimal('50.00'),
        )
        deposit_preview = services.preview_document_number('DEP', org=self.org)['formatted']
        deposit = services.record_bank_deposit({
            'bank_account': source.pk,
            'amount': '25.00',
            'date': '2026-11-15',
        }, user=self.user)
        self.assertEqual(deposit['number'], deposit_preview)

        transfer_preview = services.preview_document_number('TXF', org=self.org)['formatted']
        transfer = services.record_bank_transfer({
            'from_account': source.pk,
            'to_account': destination.pk,
            'amount': '10.00',
            'date': '2026-11-15',
        }, user=self.user, org=self.org)
        self.assertEqual(transfer['number'], transfer_preview)

        reconciliation_preview = services.preview_document_number('RECON', org=self.org)['formatted']
        cleared_transaction_ids = list(
            BankTransaction.objects.filter(bank_account=source).values_list('pk', flat=True)
        )
        reconciliation = services.complete_bank_reconciliation({
            'bank_account_id': source.pk,
            'statement_date': '2026-11-15',
            'statement_ending_balance': '515.00',
            'cleared_transaction_ids': cleared_transaction_ids,
        }, user=self.user)
        self.assertEqual(reconciliation['number'], reconciliation_preview)

    def test_account_and_warehouse_codes_use_their_configured_series(self):
        transfer_number = services.next_document_number('ST', org=self.org)
        movement_reference = services.next_document_number('TRF', org=self.org)
        transfer_allocation = DocumentNumberAllocation.objects.get(number=transfer_number)
        movement_allocation = DocumentNumberAllocation.objects.get(number=movement_reference)
        self.assertNotEqual(transfer_number, movement_reference)
        self.assertEqual(transfer_allocation.series_id, movement_allocation.series_id)

        account_number = services.preview_document_number('ACC', org=self.org)['formatted']
        self.assertEqual(
            services.next_document_number('ACC', org=self.org),
            account_number,
        )
        account = Account.objects.create(
            organization=self.org,
            code=account_number,
            name='Numbered Test Account',
            account_type=Account.EXPENSE,
        )
        self.assertEqual(account.code, account_number)

        warehouse_number = services.preview_document_number('WH', org=self.org)['formatted']
        self.assertEqual(
            services.next_document_number('WH', org=self.org),
            warehouse_number,
        )
        warehouse = Warehouse.objects.create(
            organization=self.org,
            name='Numbered Test Warehouse',
            code=warehouse_number,
        )
        self.assertEqual(warehouse.code, warehouse_number)

