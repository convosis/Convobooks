import csv
import io
import json
from decimal import Decimal
from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.utils import timezone
from books import services
from books.models import Account, BankAccount, BankStatementBatch, BankTransaction, Customer, Expense, Invoice, Item, Organization, Project, UserProfile, Vendor

class TestUniversalImport(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username='tester', password='pass1234Secure!')
        UserProfile.objects.create(user=self.user, role=UserProfile.ADMIN)
        self.client = Client()
        self.client.login(username='tester', password='pass1234Secure!')
        Organization.get()

    def test_customer_template_download(self):
        res = self.client.get('/api/customers/?export=template')
        self.assertEqual(res.status_code, 200)
        self.assertIn('text/csv', res['Content-Type'])
        content = res.content.decode('utf-8')
        self.assertIn('Name', content)
        self.assertIn('GSTIN', content)
        for header in ('First Name', 'Last Name', 'Contact Person', 'Customer Type', 'GST Treatment', 'Place of Supply'):
            self.assertIn(header, content)
        header, sample = content.strip().splitlines()[:2]
        self.assertEqual(len(header.split(',')), len(sample.split(',')))
        self.assertEqual(sample.split(',')[5], 'Active')
        self.assertIn('Acme Infotech Ltd', content)

    def test_customer_import_schema_keeps_customer_columns_distinct(self):
        response = self.client.get('/api/customers/?import_schema=1')
        self.assertEqual(response.status_code, 200)
        schema = response.json()
        fields = {field['key']: field for field in schema['fields']}
        for key in ('name', 'company', 'first_name', 'last_name', 'contact_person', 'customer_type', 'gst_treatment', 'place_of_supply'):
            self.assertIn(key, fields)

        from books.api import CustomerResource
        record = CustomerResource().normalize_record({
            'Name': 'Customer Display Name',
            'Company': 'Acme Pvt Ltd',
            'First Name': 'Asha',
            'Last Name': 'Nair',
            'Contact Person': 'Asha Nair',
            'Customer Type': 'Individual',
            'GST Treatment': 'Consumer',
            'State': 'Kerala',
            'Place of Supply': 'KA',
        })
        self.assertEqual(record['name'], 'Customer Display Name')
        self.assertEqual(record['company'], 'Acme Pvt Ltd')
        self.assertEqual(record['first_name'], 'Asha')
        self.assertEqual(record['last_name'], 'Nair')
        self.assertEqual(record['contact_person'], 'Asha Nair')
        self.assertEqual(record['customer_type'], 'individual')
        self.assertEqual(record['gst_treatment'], 'consumer')
        self.assertEqual(record['state'], 'Kerala')
        self.assertEqual(record['place_of_supply'], '[29] Karnataka')

    def test_customer_import_requires_review_for_detected_tax_values(self):
        record = {
            'name': 'Review Client',
            'company': 'Review Client Ltd',
            'state': 'KA',
        }
        preview = self.client.post('/api/customers/', data=json.dumps({
            'import_records': [record],
            'preview_only': True,
        }), content_type='application/json').json()
        self.assertEqual(preview['counts'], {'total': 1, 'valid': 0, 'warning': 1, 'invalid': 0})
        row = preview['rows'][0]
        self.assertEqual(row['record']['customer_type'], 'business')
        self.assertEqual(row['record']['gst_treatment'], 'unregistered')
        self.assertEqual(row['record']['place_of_supply'], '[29] Karnataka')
        self.assertEqual(row['status'], 'warning')

        blocked = self.client.post('/api/customers/', data=json.dumps({
            'import_records': [row['record']],
        }), content_type='application/json').json()
        self.assertEqual(blocked['imported'], 0)
        self.assertEqual(blocked['failed'], 1)
        self.assertFalse(Customer.objects.filter(name='Review Client').exists())

        confirmed_record = dict(row['record'], import_review_confirmed=True)
        imported = self.client.post('/api/customers/', data=json.dumps({
            'import_records': [confirmed_record],
        }), content_type='application/json').json()
        self.assertEqual(imported['imported'], 1)
        customer = Customer.objects.get(name='Review Client')
        self.assertEqual(customer.customer_type, 'business')
        self.assertEqual(customer.gst_treatment, 'unregistered')
        self.assertEqual(customer.place_of_supply, '[29] Karnataka')

    def test_customer_import_rejects_bad_gstin_checksum_pan_and_missing_treatment(self):
        invalid_records = [
            {
                'name': 'Bad Checksum',
                'customer_type': 'Business',
                'gst_treatment': 'Registered Business - Regular',
                'gstin': '29AABCA1234B1Z5',
                'pan': 'AABCA1234B',
                'place_of_supply': 'Karnataka',
            },
            {
                'name': 'PAN Mismatch',
                'customer_type': 'Business',
                'gst_treatment': 'Registered Business - Regular',
                'gstin': '29AABCA1234B1ZD',
                'pan': 'ABCDE1234F',
                'place_of_supply': 'Karnataka',
            },
            {
                'name': 'Missing GST Treatment',
                'customer_type': 'Business',
                'gstin': '29AABCA1234B1ZD',
                'place_of_supply': 'Karnataka',
            },
        ]
        preview = self.client.post('/api/customers/', data=json.dumps({
            'import_records': invalid_records,
            'preview_only': True,
        }), content_type='application/json').json()
        self.assertEqual(preview['counts']['invalid'], 3)
        self.assertTrue(any('checksum' in message.lower() for message in preview['rows'][0]['errors']))
        self.assertTrue(any('PAN does not match' in message for message in preview['rows'][1]['errors']))
        self.assertTrue(any('GST Treatment must be selected' in message for message in preview['rows'][2]['errors']))

    def test_customer_import_flags_conflicting_state_information(self):
        preview = self.client.post('/api/customers/', data=json.dumps({
            'preview_only': True,
            'import_records': [{
                'name': 'State Conflict Client',
                'customer_type': 'Business',
                'gst_treatment': 'Registered Business - Regular',
                'gstin': '29AABCA1234B1ZD',
                'pan': 'AABCA1234B',
                'state': 'MH',
            }],
        }), content_type='application/json').json()
        row = preview['rows'][0]
        self.assertEqual(row['status'], 'warning')
        self.assertEqual(row['record']['place_of_supply'], '[29] Karnataka')
        self.assertTrue(any('GSTIN state differs from billing state' in message for message in row['warnings']))

    def test_customer_gst_treatments_normalize_to_existing_enum_values(self):
        from books.customer_import import normalize_gst_treatment

        treatments = {
            'Registered Business - Regular': 'business_regular',
            'Registered Business - Composition': 'business_composition',
            'Unregistered Business': 'unregistered',
            'Consumer': 'consumer',
            'Overseas': 'overseas',
            'Special Economic Zone': 'sez',
            'Deemed Export': 'deemed_export',
        }
        for label, expected in treatments.items():
            with self.subTest(label=label):
                self.assertEqual(normalize_gst_treatment(label), expected)

    def test_item_template_download(self):
        res = self.client.get('/api/items/?export=template')
        self.assertEqual(res.status_code, 200)
        content = res.content.decode('utf-8')
        self.assertIn('SKU', content)
        self.assertIn('Ergonomic Mesh Chair', content)

    def test_customer_import_and_duplicate_skip(self):
        records = [
            {
                'name': 'Test Client Alpha',
                'email': 'alpha@client.com',
                'phone': '9876543210',
                'gstin': '29AABCA1234B1ZD',
                'pan': 'AABCA1234B',
                'customer_type': 'Business',
                'gst_treatment': 'Registered Business - Regular',
                'place_of_supply': 'KA',
                'payment_terms': '45'
            },
            {
                'name': 'Test Client Beta',
                'email': 'beta@client.com',
                'phone': '9876543211',
                'customer_type': 'Business',
                'gst_treatment': 'Unregistered Business',
                'place_of_supply': 'Karnataka',
                'payment_terms': '30'
            }
        ]
        res = self.client.post('/api/customers/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 2)
        self.assertTrue(Customer.objects.filter(name='Test Client Alpha').exists())

        # Re-import with skip
        res2 = self.client.post('/api/customers/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        data2 = res2.json()
        self.assertEqual(data2['skipped'], 2)
        self.assertEqual(data2['imported'], 0)

    def test_item_import_with_stock_and_tracking(self):
        records = [
            {
                'name': 'Steel Desk Lamp',
                'sku': 'SKU-LAMP-01',
                'type': 'goods',
                'selling_price': '₹1,250.00',
                'purchase_price': '₹750.00',
                'gst_rate': '18%',
                'stock': '15',
                'hsn_sac': '940520'
            }
        ]
        res = self.client.post('/api/items/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['imported'], 1)
        item = Item.objects.get(sku='SKU-LAMP-01')
        self.assertEqual(item.selling_price, Decimal('1250.00'))
        self.assertTrue(item.track_inventory)
        self.assertEqual(item.stock, Decimal('15.000'))

    def test_expense_import_with_name_lookup(self):
        services.ensure_default_accounts()
        records = [
            {
                'number': 'EXP-IMPORT-001',
                'date': '2026-10-25',
                'expense_account': 'Office Supplies',
                'vendor': 'Stationery Hub',
                'amount': '₹3,400.00',
                'paid_through': 'Bank Account'
            }
        ]
        res = self.client.post('/api/expenses/', data=json.dumps({
            'import_records': records
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['imported'], 1)
        exp = Expense.objects.filter(amount=Decimal('3400.00')).first()
        self.assertIsNotNone(exp)
        self.assertEqual(exp.vendor.name, 'Stationery Hub')

    def test_invoice_import_with_party_autocreation_and_lines(self):
        records = [
            {
                'number': 'INV-TEST-900',
                'customer': 'New Global Corp',
                'date': '2026-10-20',
                'item': 'Ergonomic Chair',
                'description': 'Office seating',
                'quantity': '2',
                'rate': '5000.00',
                'gst_rate': '18'
            }
        ]
        res = self.client.post('/api/invoices/', data=json.dumps({
            'import_records': records
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['imported'], 1)
        inv = Invoice.objects.filter(number='INV-TEST-900').first()
        self.assertIsNotNone(inv)
        self.assertEqual(inv.customer.name, 'New Global Corp')
        self.assertEqual(inv.lines.count(), 1)
        self.assertEqual(inv.total, Decimal('11800.00'))

    def test_banking_statement_csv_upload(self):
        org = Organization.get()
        ba = BankAccount.objects.create(
            organization=org,
            name='Test Current', bank_name='Axis Bank',
            account_number='912020001234567', current_balance=Decimal('100000.00')
        )
        csv_data = (
            "Date,Narration,Reference,Withdrawal,Deposit,Balance\n"
            "2026-10-20,NEFT INWARD CLIENT A,REF123456,0.00,50000.00,150000.00\n"
            "2026-10-21,OFFICE RENT DEBIT,REF123457,20000.00,0.00,130000.00\n"
        )
        from django.core.files.uploadedfile import SimpleUploadedFile
        file_obj = SimpleUploadedFile("statement.csv", csv_data.encode('utf-8'), content_type="text/csv")
        res = self.client.post('/api/banking/statement-import/', {
            'file': file_obj,
            'bank_account': ba.pk
        })
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['count'], 2)
        ba.refresh_from_db()
        # Statement imports are observations only and must not alter book balance.
        self.assertEqual(ba.current_balance, Decimal('100000.00'))
        imported = BankTransaction.objects.filter(bank_account=ba).order_by('date')
        self.assertEqual(imported.count(), 2)
        self.assertTrue(all(txn.status == 'unmatched' for txn in imported))
        self.assertTrue(all(txn.source == BankTransaction.SOURCE_STATEMENT for txn in imported))

    def test_import_validation_error_reporting(self):
        records = [
            {
                'name': '',  # missing required name
                'email': 'invalid-email'
            }
        ]
        res = self.client.post('/api/customers/', data=json.dumps({
            'import_records': records
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'failed')
        self.assertEqual(data['failed'], 1)
        self.assertTrue(len(data['errors']) > 0)
        self.assertEqual(data['errors'][0]['row'], 1)
    def test_customer_import_defaults_active_to_true_even_when_blank(self):
        records = [
            {
                'name': 'Active Client Defaults',
                'email': 'activeclient@test.com',
                'active': '',
                'phone': '9876543212',
                'customer_type': 'Business',
                'gst_treatment': 'Unregistered Business',
                'place_of_supply': 'Kerala',
            }
        ]
        res = self.client.post('/api/customers/', data=json.dumps({
            'import_records': records
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        cust = Customer.objects.get(name='Active Client Defaults')
        self.assertTrue(cust.active)

    def test_customer_import_with_composite_first_and_last_name(self):
        records = [
            {
                'first_name': 'Ramesh',
                'last_name': 'Patel',
                'email': 'ramesh.patel@test.com',
                'phone': '9876543213',
                'customer_type': 'Individual',
                'gst_treatment': 'Consumer',
                'place_of_supply': 'Kerala',
            }
        ]
        res = self.client.post('/api/customers/', data=json.dumps({
            'import_records': records
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        cust = Customer.objects.filter(name='Ramesh Patel').first()
        self.assertIsNotNone(cust)
        self.assertTrue(cust.active)

    def test_auth_login_and_signup_flow(self):
        anon_client = Client()
        
        # 1. Signin failure
        res_fail = anon_client.post('/accounts/login/', {
            'action': 'signin',
            'username': 'tester',
            'password': 'wrongpassword'
        })
        self.assertEqual(res_fail.status_code, 200)
        self.assertIn('Authentication failed', res_fail.content.decode('utf-8'))

        # 2. Signin success
        res_succ = anon_client.post('/accounts/login/', {
            'action': 'signin',
            'username': 'tester',
            'password': 'pass1234Secure!'
        })
        self.assertEqual(res_succ.status_code, 302)
        self.assertEqual(res_succ.url, '/')

        # 3. Signup mismatch password
        new_client = Client()
        res_mismatch = new_client.post('/accounts/signup/', {
            'action': 'signup',
            'signup_name': 'Anil Kapoor',
            'signup_username': 'anil_k',
            'signup_email': 'anil@example.com',
            'signup_password': 'Password123!',
            'signup_confirm_password': 'differentpassword'
        })
        self.assertEqual(res_mismatch.status_code, 200)
        self.assertIn('Passwords do not match', res_mismatch.content.decode('utf-8'))

        # 4. Signup success
        res_reg = new_client.post('/accounts/signup/', {
            'action': 'signup',
            'signup_name': 'Anil Kapoor',
            'signup_org': 'Kapoor Enterprises',
            'signup_username': 'anil_k',
            'signup_email': 'anil@example.com',
            'signup_password': 'Password123!',
            'signup_confirm_password': 'Password123!'
        })
        self.assertEqual(res_reg.status_code, 302)
        self.assertEqual(res_reg.url, '/')

        from django.contrib.auth import get_user_model
        User = get_user_model()
        u = User.objects.get(username='anil_k')
        self.assertEqual(u.first_name, 'Anil Kapoor')
        self.assertEqual(u.profile.role, UserProfile.ADMIN)
    def test_customer_import_real_world_edge_cases(self):
        records = [
            {
                'Customer Name': 'Globex Corporation',
                'customer_type': 'Business',
                'opening_balance': '50,000.00',
                'opening_balance_type': 'Debit',
                'GSTIN': '29AABCA1234B1ZD',
                'PAN': 'AABCA1234B',
                'gst_treatment': 'Registered Business - Regular',
                'place_of_supply': 'Karnataka',
            },
            {
                'Customer Name': 'Mr. Rajesh Kumar',
                'customer_type': 'Individual',
                'Phone': '0484-2345678 / 9876543210',
                'Email': 'rajesh@kumar.com, accounts@kumar.com',
                'GSTIN': 'URP',
                'PAN': 'NA',
                'gst_treatment': 'Consumer',
                'place_of_supply': 'Kerala',
            },
            {
                'Company': 'Initech Software',
                'First Name': 'Peter',
                'Last Name': 'Gibbons',
                'customer_type': 'Business',
                'gst_treatment': 'Unregistered Business',
                'place_of_supply': 'KA',
                'payment_terms': 'Net 30',
                'active': 'Yes'
            },
            {
                'Customer Name': 'Store #101 & Deli',
                'contact_person': 'Bill Lumbergh (VP)',
                'Phone': '+91 (80) 2345-6789',
                'GSTIN': 'Unregistered',
                'customer_type': 'Business',
                'gst_treatment': 'Unregistered Business',
                'place_of_supply': 'Karnataka',
            }
        ]
        res = self.client.post('/api/customers/', data=json.dumps({
            'import_records': records
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 4)
        self.assertEqual(data['failed'], 0)
        initech = Customer.objects.get(name='Initech Software')
        self.assertEqual((initech.first_name, initech.last_name), ('Peter', 'Gibbons'))
        self.assertEqual(initech.contact_person, 'Peter Gibbons')

    def test_sales_orders_import(self):
        records = [
            {
                'number': 'SO-IMPORT-001',
                'customer': 'Global Exports Ltd',
                'date': '2026-11-01',
                'item': 'Imported Widget A',
                'quantity': '10',
                'rate': '150.00',
                'gst_rate': '18.00'
            },
            {
                'number': 'SO-IMPORT-001',
                'customer': 'Global Exports Ltd',
                'date': '2026-11-01',
                'item': 'Imported Widget B',
                'quantity': '5',
                'rate': '300.00',
                'gst_rate': '18.00'
            }
        ]
        res = self.client.post('/api/sales-orders/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 1)
        from books.models import SalesOrder
        so = SalesOrder.objects.filter(number='SO-IMPORT-001').first()
        self.assertIsNotNone(so)
        self.assertEqual(so.customer.name, 'Global Exports Ltd')
        self.assertEqual(so.lines.count(), 2)

    def test_purchase_orders_import(self):
        records = [
            {
                'number': 'PO-IMPORT-001',
                'vendor': 'Alpha Steel Supplies',
                'date': '2026-11-02',
                'item': 'Raw Steel Rods',
                'quantity': '20',
                'rate': '250.00',
                'gst_rate': '18.00'
            }
        ]
        res = self.client.post('/api/purchase-orders/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 1)
        from books.models import PurchaseOrder
        po = PurchaseOrder.objects.filter(number='PO-IMPORT-001').first()
        self.assertIsNotNone(po)
        self.assertEqual(po.vendor.name, 'Alpha Steel Supplies')

    def test_projects_import(self):
        Customer.objects.create(
            organization=Organization.get(),
            name='Fintech Alliance',
        )
        records = [
            {
                'name': 'API Gateway Modernization',
                'code': 'PRJ-M-01',
                'customer': 'Fintech Alliance',
                'billing_method': 'hourly_rate',
                'rate_per_hour': '1800.00',
                'budget_hours': '80.00'
            }
        ]
        res = self.client.post('/api/projects/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 1)
        from books.models import Project
        prj = Project.objects.filter(code='PRJ-M-01').first()
        self.assertIsNotNone(prj)
        self.assertEqual(prj.name, 'API Gateway Modernization')
        self.assertEqual(prj.customer.name, 'Fintech Alliance')

    def test_parse_import_file_csv_endpoint(self):
        import io
        from django.core.files.uploadedfile import SimpleUploadedFile
        csv_content = b"Customer Name,Email,Phone,State\nExcel Test Corp,excel@test.com,9876543210,Kerala\nBeta Systems,beta@test.com,9876543211,Karnataka"
        upload = SimpleUploadedFile("clients.csv", csv_content, content_type="text/csv")
        res = self.client.post('/api/import/parse-file/', {'file': upload})
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['total_rows'], 2)
        self.assertIn('Customer Name', data['headers'])
        self.assertEqual(data['records'][0]['Customer Name'], 'Excel Test Corp')

    def test_parse_import_file_xlsx_endpoint(self):
        import io, zipfile
        from django.core.files.uploadedfile import SimpleUploadedFile
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
            strings = ['Customer Name', 'Email', 'Phone', 'Apex Logistics', 'apex@logistics.com', '9876512345']
            sst = ['<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">']
            for s in strings:
                sst.append(f'<si><t>{s}</t></si>')
            sst.append('</sst>')
            z.writestr('xl/sharedStrings.xml', ''.join(sst))
            z.writestr('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>')
            ws = [
                '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>',
                '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>',
                '<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="s"><v>4</v></c><c r="C2" t="s"><v>5</v></c></row>',
                '</sheetData></worksheet>'
            ]
            z.writestr('xl/worksheets/sheet1.xml', ''.join(ws))
        buf.seek(0)
        upload = SimpleUploadedFile("clients.xlsx", buf.getvalue(), content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        res = self.client.post('/api/import/parse-file/', {'file': upload})
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['total_rows'], 1)
        self.assertIn('Customer Name', data['headers'])
        self.assertEqual(data['records'][0]['Customer Name'], 'Apex Logistics')

    def test_direct_multipart_file_upload_import(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        csv_content = (
            b"Name,Email,Phone,Customer Type,GST Treatment,Place of Supply\n"
            b"Direct File Upload Client,direct@upload.com,9876549999,Business,Unregistered Business,Karnataka"
        )
        upload = SimpleUploadedFile("direct_clients.csv", csv_content, content_type="text/csv")
        res = self.client.post('/api/customers/', {'file': upload, 'duplicate_mode': 'skip'})
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 1)
        self.assertTrue(Customer.objects.filter(name='Direct File Upload Client').exists())

    def test_tenant_isolation_in_import(self):
        from django.contrib.auth import get_user_model
        User = get_user_model()
        org_a = Organization.get()
        org_b = Organization.objects.create(name='Tenant Bravo Corp', company_id='TB-001')
        user_b = User.objects.create_user(username='bravo_user', password='pass1234Secure!')
        UserProfile.objects.create(user=user_b, role=UserProfile.ADMIN, organization=org_b)

        # Create client for Org A
        Customer.objects.create(name='Shared Name Client', organization=org_a)

        # User B logs in and imports client with same name for Org B
        client_b = Client()
        client_b.login(username='bravo_user', password='pass1234Secure!')
        records = [{
            'name': 'Shared Name Client',
            'email': 'bravo@shared.com',
            'customer_type': 'Business',
            'gst_treatment': 'Unregistered Business',
            'place_of_supply': 'Karnataka',
        }]
        res = client_b.post('/api/customers/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        # Should be imported under Org B, not skipped because of Org A
        self.assertEqual(data['imported'], 1)
        self.assertEqual(Customer.objects.filter(name='Shared Name Client').count(), 2)

    def test_credit_note_import(self):
        records = [{
            'customer': 'Credit Client Corp',
            'date': '2026-11-01',
            'reason': 'Returned damaged item',
            'item': 'Ergonomic Desk',
            'quantity': '2',
            'rate': '5000.00',
            'gst_rate': '18'
        }]
        res = self.client.post('/api/credit-notes/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 1)
        from books.models import CreditNote
        cn = CreditNote.objects.filter(customer__name='Credit Client Corp').first()
        self.assertIsNotNone(cn)
        self.assertEqual(cn.reason, 'Returned damaged item')

    def test_vendor_credit_import(self):
        records = [{
            'vendor': 'Supplier Direct Ltd',
            'date': '2026-11-02',
            'reason': 'Price revision credit',
            'item': 'Raw Materials',
            'quantity': '1',
            'rate': '3200.00',
            'gst_rate': '18'
        }]
        res = self.client.post('/api/vendor-credits/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 1)
        from books.models import VendorCredit
        vc = VendorCredit.objects.filter(vendor__name='Supplier Direct Ltd').first()
        self.assertIsNotNone(vc)

    def test_delivery_challan_import(self):
        records = [{
            'customer': 'Challan Customer Ltd',
            'date': '2026-11-03',
            'challan_type': 'supply_on_approval',
            'vehicle_number': 'KL-05-AA-1234',
            'item': 'Demo Machines',
            'quantity': '3'
        }]
        res = self.client.post('/api/delivery-challans/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 1)
        from books.models import DeliveryChallan
        dc = DeliveryChallan.objects.filter(customer__name='Challan Customer Ltd').first()
        self.assertIsNotNone(dc)
        self.assertEqual(dc.vehicle_number, 'KL-05-AA-1234')

    def test_recurring_invoice_import(self):
        records = [{
            'profile_name': 'Monthly Retainer Cloud',
            'customer': 'Cloud Services Inc',
            'frequency': 'monthly',
            'start_date': '2026-11-01',
            'rate': '15000.00'
        }]
        res = self.client.post('/api/recurring-invoices/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 1)
        from books.models import RecurringInvoice
        ri = RecurringInvoice.objects.filter(profile_name='Monthly Retainer Cloud').first()
        self.assertIsNotNone(ri)
        self.assertEqual(ri.total, Decimal('15000.00'))

    def test_bank_transaction_import(self):
        ba = BankAccount.objects.create(
            organization=Organization.get(),
            name='Federal Bank Current',
            bank_name='Federal Bank',
            account_number='123456789012',
        )
        records = [{
            'bank_account': str(ba.pk),
            'date': '2026-11-01',
            'description': 'NEFT Inward From Client',
            'reference': 'NEFT99881122',
            'deposit': '45000.00',
            'withdrawal': '0.00'
        }]
        res = self.client.post('/api/bank-transactions/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 1)
        bt = BankTransaction.objects.filter(reference='NEFT99881122').first()
        self.assertIsNotNone(bt)
        self.assertEqual(bt.deposit, Decimal('45000.00'))

    def test_timelogs_alias_import(self):
        organization = Organization.get()
        settings = organization.general_settings or {}
        enterprise = settings.setdefault('enterprise_preferences', {})
        modules = enterprise.setdefault('generalModules', {})
        modules['enableTimesheets'] = True
        organization.general_settings = settings
        organization.save(update_fields=['general_settings'])
        Project.objects.create(
            organization=organization,
            name='Project Phoenix',
        )
        records = [{
            'project': 'Project Phoenix',
            'date': '2026-11-02',
            'task': 'Backend API Optimization',
            'hours': '3.5'
        }]
        res = self.client.post('/api/timelogs/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 1)
        from books.models import TimeLog
        tl = TimeLog.objects.filter(task='Backend API Optimization').first()
        self.assertIsNotNone(tl)
        self.assertEqual(tl.hours, Decimal('3.5'))
        self.assertIsNotNone(tl.organization_id)
        self.assertEqual(tl.project.organization_id, tl.organization_id)

    def test_quotes_import(self):
        records = [
            {
                'number': 'QT-IMPORT-001',
                'customer': 'Zenith Consulting Corp',
                'date': '2026-11-05',
                'expiry_date': '2026-12-05',
                'item': 'Cloud Architecture Advisory',
                'quantity': '2',
                'rate': '15000.00',
                'gst_rate': '18.00',
                'notes': 'Valid for 30 days.'
            },
            {
                'number': 'QT-IMPORT-001',
                'customer': 'Zenith Consulting Corp',
                'date': '2026-11-05',
                'item': 'Security Penetration Testing',
                'quantity': '1',
                'rate': '25000.00',
                'gst_rate': '18.00'
            },
            {
                'number': 'QT-IMPORT-002',
                'customer': 'Zenith Consulting Corp',
                'date': '2026-11-06',
                'item': 'DevOps Pipeline Automation',
                'quantity': '1',
                'rate': '30000.00',
                'gst_rate': '18.00'
            }
        ]
        res = self.client.post('/api/quotes/', data=json.dumps({
            'import_records': records,
            'duplicate_mode': 'skip'
        }), content_type='application/json')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['status'], 'ok')
        self.assertEqual(data['imported'], 2)
        from books.models import Quote
        q1 = Quote.objects.filter(number='QT-IMPORT-001').first()
        self.assertIsNotNone(q1)
        self.assertEqual(q1.customer.name, 'Zenith Consulting Corp')
        self.assertEqual(q1.lines.count(), 2)
        q2 = Quote.objects.filter(number='QT-IMPORT-002').first()
        self.assertIsNotNone(q2)
        self.assertEqual(q2.lines.count(), 1)


class TestBankStatementImportSafety(TestCase):
    def setUp(self):
        import tempfile
        from django.test import override_settings

        User = get_user_model()
        self.organization = Organization.get()
        self.user = User.objects.create_user(username='banking-safety-tester', password='pass1234Secure!')
        UserProfile.objects.create(
            user=self.user,
            role=UserProfile.ADMIN,
            organization=self.organization,
        )
        self.client = Client()
        self.client.login(username='banking-safety-tester', password='pass1234Secure!')
        self.account = BankAccount.objects.create(
            organization=self.organization,
            name='Safety Test Current',
            bank_name='Axis Bank',
            account_number='912020009999999',
            current_balance=Decimal('1000.00'),
        )

        media_dir = tempfile.TemporaryDirectory()
        self.addCleanup(media_dir.cleanup)
        media_settings = override_settings(MEDIA_ROOT=media_dir.name)
        media_settings.enable()
        self.addCleanup(media_settings.disable)

    def statement_file(self, name='statement.csv', content=None, content_type='text/csv'):
        from django.core.files.uploadedfile import SimpleUploadedFile

        if content is None:
            content = (
                b'Date,Narration,Reference,Withdrawal,Deposit,Balance\n'
                b'2025-01-02,Customer receipt,REF-SAFE-1,0.00,100.00,1100.00\n'
            )
        return SimpleUploadedFile(name, content, content_type=content_type)

    def test_import_requires_an_explicit_organization_bank_account(self):
        response = self.client.post('/api/banking/statement-import/', {
            'file': self.statement_file(),
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn('Select a bank account', response.json().get('error', response.json().get('message', '')))

    def test_import_rejects_another_organizations_bank_account(self):
        other_org = Organization.objects.create(name='Other Banking Organization')
        other_account = BankAccount.objects.create(
            organization=other_org,
            name='Other Current',
            bank_name='Other Bank',
            account_number='912020009999998',
        )
        response = self.client.post('/api/banking/statement-import/', {
            'file': self.statement_file(),
            'bank_account': other_account.pk,
        })
        self.assertEqual(response.status_code, 404)
        self.assertFalse(BankStatementBatch.objects.filter(bank_account=other_account).exists())
        self.assertFalse(BankTransaction.objects.filter(bank_account=other_account).exists())

    def test_pdf_and_non_csv_uploads_are_rejected(self):
        pdf_response = self.client.post('/api/banking/statement-import/', {
            'file': self.statement_file('statement.pdf', b'%PDF-1.7\n', 'application/pdf'),
            'bank_account': self.account.pk,
        })
        self.assertEqual(pdf_response.status_code, 400)
        self.assertIn('PDF files are not supported', str(pdf_response.content))

        disguised_pdf_response = self.client.post('/api/banking/statement-import/', {
            'file': self.statement_file('statement.csv', b'%PDF-1.7\n'),
            'bank_account': self.account.pk,
        })
        self.assertEqual(disguised_pdf_response.status_code, 400)
        self.assertIn('PDF files are not supported', str(disguised_pdf_response.content))

        excel_response = self.client.post('/api/banking/statement-import/', {
            'file': self.statement_file('statement.xlsx', b'not a CSV file'),
            'bank_account': self.account.pk,
        })
        self.assertEqual(excel_response.status_code, 400)
        self.assertIn('Unsupported statement format', str(excel_response.content))

    def test_uploaded_statement_is_persisted_and_download_is_organization_scoped(self):
        contents = (
            b'Date,Narration,Reference,Withdrawal,Deposit,Balance\n'
            b'2025-01-02,Customer receipt,REF-SAFE-2,0.00,100.00,1100.00\n'
        )
        response = self.client.post('/api/banking/statement-import/', {
            'file': self.statement_file(content=contents),
            'bank_account': self.account.pk,
        })
        self.assertEqual(response.status_code, 200)
        batch = BankStatementBatch.objects.get(pk=response.json()['batch_id'])
        self.assertTrue(batch.original_file)
        with batch.original_file.open('rb') as stored_file:
            self.assertEqual(stored_file.read(), contents)

        download = self.client.get(f'/api/statement-batches/{batch.pk}/download/')
        self.assertEqual(download.status_code, 200)
        self.assertEqual(b''.join(download.streaming_content), contents)
        self.assertIn('attachment', download['Content-Disposition'])
        self.assertEqual(download['X-Content-Type-Options'], 'nosniff')

        other_org = Organization.objects.create(name='Other Download Organization')
        other_account = BankAccount.objects.create(
            organization=other_org,
            name='Other Download Current',
            bank_name='Other Bank',
            account_number='912020009999997',
        )
        other_batch = BankStatementBatch.objects.create(
            organization=other_org,
            bank_account=other_account,
            batch_number='STMT-OTHER-001',
            filename='private.csv',
        )
        denied_download = self.client.get(f'/api/statement-batches/{other_batch.pk}/download/')
        self.assertEqual(denied_download.status_code, 404)

    def test_invalid_row_does_not_leave_transactions_or_batch(self):
        initial_balance = self.account.current_balance
        content = (
            b'Date,Narration,Reference,Withdrawal,Deposit,Balance\n'
            b'2025-01-02,Customer receipt,REF-SAFE-3,0.00,100.00,1100.00\n'
            b'not-a-date,Invalid row,REF-SAFE-4,0.00,50.00,1150.00\n'
        )
        response = self.client.post('/api/banking/statement-import/', {
            'file': self.statement_file(content=content),
            'bank_account': self.account.pk,
        })
        self.assertEqual(response.status_code, 400)
        self.account.refresh_from_db()
        self.assertEqual(self.account.current_balance, initial_balance)
        self.assertFalse(BankStatementBatch.objects.filter(bank_account=self.account).exists())
        self.assertFalse(BankTransaction.objects.filter(bank_account=self.account).exists())


class TestVendorImport(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username='vendor-import-tester', password='pass1234Secure!')
        UserProfile.objects.create(user=self.user, role=UserProfile.ADMIN)
        self.client = Client()
        self.client.login(username='vendor-import-tester', password='pass1234Secure!')
        self.organization = Organization.get()

    def registered_vendor(self, **overrides):
        record = {
            'name': 'Registered Vendor',
            'company': 'Registered Vendor Ltd',
            'billing_country': 'India',
            'state': 'Karnataka',
            'gstin': '29AABCA1234B1ZD',
            'pan': 'AABCA1234B',
            'gst_treatment': 'Registered Business - Regular',
            'place_of_supply': 'Karnataka',
        }
        record.update(overrides)
        return record

    def test_vendor_template_preserves_legacy_columns_and_adds_five_fields(self):
        response = self.client.get('/api/vendors/?export=template')
        self.assertEqual(response.status_code, 200)
        rows = list(csv.reader(io.StringIO(response.content.decode('utf-8'))))
        self.assertEqual(len(rows[0]), 17)
        self.assertEqual(len(rows[1]), 17)
        self.assertEqual(rows[0][:12], [
            'Name', 'Company', 'Email', 'Phone', 'State', 'GSTIN', 'PAN',
            'Billing Address', 'City', 'Pincode', 'Payment terms (days)', 'Opening Balance',
        ])
        self.assertEqual(rows[0][12:], [
            'First Name', 'Last Name', 'Contact Person', 'GST Treatment', 'Place of Supply',
        ])

        schema = self.client.get('/api/vendors/?import_schema=1').json()
        fields = {field['key']: field for field in schema['fields']}
        for key in ('name', 'company', 'first_name', 'last_name', 'contact_person', 'gst_treatment', 'place_of_supply'):
            self.assertIn(key, fields)
        self.assertNotIn('name', fields['first_name']['aliases'])
        self.assertNotIn('name', fields['last_name']['aliases'])

    def test_legacy_twelve_column_vendor_template_maps_independent_fields(self):
        from books.api import VendorResource

        headers = [
            'Name', 'Company', 'Email', 'Phone', 'State', 'GSTIN', 'PAN',
            'Billing Address', 'City', 'Pincode', 'Payment terms (days)', 'Opening Balance',
        ]
        values = [
            'Reliable Hardware Supplies', 'Reliable Hardware Supplies Ltd',
            'billing@reliablehardware.in', '9812345678', 'Maharashtra',
            '27AABCR5678D1Z2', 'AABCR5678D', '45 Industrial Area', 'Mumbai',
            '400001', '30', '0.00',
        ]
        record = VendorResource().normalize_record(dict(zip(headers, values)))
        self.assertEqual(record['name'], 'Reliable Hardware Supplies')
        self.assertEqual(record['company'], 'Reliable Hardware Supplies Ltd')
        self.assertEqual(record['payment_terms'], 30)
        self.assertEqual(record['opening_balance'], Decimal('0.00'))
        self.assertNotIn('first_name', record)
        self.assertNotIn('last_name', record)

    def test_explicit_regular_composition_and_sez_treatments_are_supported(self):
        treatments = [
            'Registered Business - Regular',
            'Registered Business - Composition',
            'Special Economic Zone',
        ]
        preview = self.client.post('/api/vendors/', data=json.dumps({
            'preview_only': True,
            'import_records': [
                self.registered_vendor(name=f'Vendor {index}', gst_treatment=treatment)
                for index, treatment in enumerate(treatments)
            ],
        }), content_type='application/json').json()
        self.assertEqual(preview['counts'], {'total': 3, 'valid': 3, 'warning': 0, 'invalid': 0})
        self.assertEqual(
            [row['record']['gst_treatment'] for row in preview['rows']],
            ['business_regular', 'business_composition', 'sez'],
        )

    def test_gstin_without_verifiable_treatment_is_not_classified_as_regular(self):
        preview = self.client.post('/api/vendors/', data=json.dumps({
            'preview_only': True,
            'import_records': [self.registered_vendor(gst_treatment='')],
        }), content_type='application/json').json()
        row = preview['rows'][0]
        self.assertEqual(row['status'], 'invalid')
        self.assertEqual(row['record']['gst_treatment'], '')
        self.assertTrue(any('does not identify Regular, Composition, or SEZ' in error for error in row['errors']))

    def test_missing_country_and_gstin_needs_manual_treatment(self):
        preview = self.client.post('/api/vendors/', data=json.dumps({
            'preview_only': True,
            'import_records': [{
                'name': 'Unknown Country Vendor',
                'place_of_supply': 'Karnataka',
            }],
        }), content_type='application/json').json()
        row = preview['rows'][0]
        self.assertEqual(row['status'], 'invalid')
        self.assertEqual(row['record']['gst_treatment'], '')
        self.assertTrue(any('no country or registration status' in error for error in row['errors']))

    def test_overseas_vendor_is_suggested_from_country_and_requires_confirmation(self):
        preview = self.client.post('/api/vendors/', data=json.dumps({
            'preview_only': True,
            'import_records': [{
                'name': 'Overseas Supplier',
                'billing_country': 'Singapore',
            }],
        }), content_type='application/json').json()
        row = preview['rows'][0]
        self.assertEqual(row['status'], 'warning')
        self.assertEqual(row['record']['gst_treatment'], 'overseas')
        self.assertEqual(row['record']['place_of_supply'], 'Singapore')
        confirmed = dict(row['record'], import_review_confirmed=True)
        result = self.client.post('/api/vendors/', data=json.dumps({
            'import_records': [confirmed],
        }), content_type='application/json').json()
        self.assertEqual(result['imported'], 1)
        vendor = Vendor.objects.get(name='Overseas Supplier')
        self.assertEqual(vendor.gst_treatment, 'overseas')
        self.assertEqual(vendor.place_of_supply, 'Singapore')

    def test_invalid_gstin_pan_mismatch_and_cancelled_registration_are_flagged(self):
        records = [
            self.registered_vendor(name='Bad Checksum', gstin='29AABCA1234B1Z5'),
            self.registered_vendor(name='PAN Mismatch', pan='ABCDE1234F'),
            self.registered_vendor(name='Cancelled', gst_registration_status='Cancelled'),
            self.registered_vendor(name='Suspended', gst_registration_status='Suspended'),
        ]
        preview = self.client.post('/api/vendors/', data=json.dumps({
            'preview_only': True,
            'import_records': records,
        }), content_type='application/json').json()
        self.assertEqual(preview['counts']['invalid'], 4)
        self.assertTrue(any('checksum' in message.lower() for message in preview['rows'][0]['errors']))
        self.assertTrue(any('PAN does not match' in message for message in preview['rows'][1]['errors']))
        self.assertTrue(any('cancelled or suspended' in message for message in preview['rows'][2]['errors']))
        self.assertTrue(any('cancelled or suspended' in message for message in preview['rows'][3]['errors']))

    def test_missing_domestic_treatment_requires_review_before_import(self):
        record = {
            'name': 'Domestic Supplier',
            'company': 'Domestic Supplier Ltd',
            'first_name': 'Asha',
            'last_name': 'Nair',
            'contact_person': 'Asha Nair',
            'billing_country': 'India',
            'state': 'KA',
            'payment_terms': '45',
            'opening_balance': '1250.00',
        }
        preview = self.client.post('/api/vendors/', data=json.dumps({
            'preview_only': True,
            'import_records': [record],
        }), content_type='application/json').json()
        row = preview['rows'][0]
        self.assertEqual(row['status'], 'warning')
        self.assertEqual(row['record']['gst_treatment'], 'unregistered')
        self.assertEqual(row['record']['place_of_supply'], '[29] Karnataka')
        self.assertEqual(row['record']['first_name'], 'Asha')
        self.assertEqual(row['record']['last_name'], 'Nair')

        blocked = self.client.post('/api/vendors/', data=json.dumps({
            'import_records': [row['record']],
        }), content_type='application/json').json()
        self.assertEqual(blocked['imported'], 0)
        self.assertEqual(blocked['failed'], 1)
        self.assertFalse(Vendor.objects.filter(name='Domestic Supplier').exists())

        confirmed = dict(row['record'], import_review_confirmed=True)
        imported = self.client.post('/api/vendors/', data=json.dumps({
            'import_records': [confirmed],
        }), content_type='application/json').json()
        self.assertEqual(imported['imported'], 1)
        vendor = Vendor.objects.get(name='Domestic Supplier')
        self.assertEqual(vendor.first_name, 'Asha')
        self.assertEqual(vendor.last_name, 'Nair')
        self.assertEqual(vendor.contact_person, 'Asha Nair')
        self.assertEqual(vendor.gst_treatment, 'unregistered')
        self.assertEqual(vendor.place_of_supply, '[29] Karnataka')
        self.assertEqual(vendor.payment_terms, 45)
        self.assertEqual(vendor.opening_balance, Decimal('1250.00'))
        details = self.client.get(f'/api/vendors/{vendor.pk}/').json()
        self.assertEqual(details['place_of_supply'], '[29] Karnataka')
        self.assertEqual(details['first_name'], 'Asha')

    def test_conflicting_gstin_billing_and_place_states_require_review(self):
        preview = self.client.post('/api/vendors/', data=json.dumps({
            'preview_only': True,
            'import_records': [self.registered_vendor(
                name='Conflicting States',
                state='MH',
                place_of_supply='Maharashtra',
            )],
        }), content_type='application/json').json()
        row = preview['rows'][0]
        self.assertEqual(row['status'], 'warning')
        self.assertTrue(any('GSTIN state differs from billing state' in message for message in row['warnings']))
        self.assertTrue(any('Place of Supply differs from GSTIN state' in message for message in row['warnings']))

    def test_update_import_does_not_replace_existing_values_with_blank_cells(self):
        original = self.registered_vendor(
            name='Preserved Vendor',
            company='Existing Company',
            first_name='Asha',
            last_name='Nair',
            contact_person='Asha Nair',
            email='existing@example.com',
            payment_terms='45',
            opening_balance='123.00',
        )
        updated = self.registered_vendor(
            name='Preserved Vendor',
            company='',
            first_name='',
            last_name='',
            contact_person='',
            email='',
            state='',
            place_of_supply='',
            payment_terms='',
            opening_balance='',
        )
        response = self.client.post('/api/vendors/', data=json.dumps({
            'import_records': [original, updated],
            'duplicate_mode': 'update',
        }), content_type='application/json').json()
        self.assertEqual(response['imported'], 1)
        self.assertEqual(response['updated'], 1)
        vendor = Vendor.objects.get(name='Preserved Vendor')
        self.assertEqual(vendor.company, 'Existing Company')
        self.assertEqual(vendor.first_name, 'Asha')
        self.assertEqual(vendor.last_name, 'Nair')
        self.assertEqual(vendor.contact_person, 'Asha Nair')
        self.assertEqual(vendor.email, 'existing@example.com')
        self.assertEqual(vendor.payment_terms, 45)
        self.assertEqual(vendor.opening_balance, Decimal('123.00'))
        self.assertEqual(vendor.place_of_supply, '[29] Karnataka')

