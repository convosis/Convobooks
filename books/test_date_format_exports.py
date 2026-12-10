import datetime

from django.test import SimpleTestCase, override_settings
from django.test import RequestFactory
from django.utils import timezone
from io import BytesIO
from openpyxl import load_workbook

from .api import _excel_report_value, _report_export_csv_value, _report_export_response


class DateFormatExportTests(SimpleTestCase):
    def test_csv_dates_use_day_month_year(self):
        self.assertEqual(_report_export_csv_value('2026-12-10'), '10/12/2026')
        self.assertEqual(_report_export_csv_value(datetime.date(2024, 2, 29)), '29/02/2024')
        self.assertEqual(_report_export_csv_value('not-a-date'), 'not-a-date')

    def test_excel_dates_remain_native_date_values_with_format_applied_by_exporter(self):
        self.assertEqual(_excel_report_value('2026-12-10'), datetime.date(2026, 12, 10))
        self.assertIsInstance(_excel_report_value('2026-12-10'), datetime.date)
        self.assertEqual(_excel_report_value('not-a-date'), 'not-a-date')

    def test_report_xlsx_keeps_date_cells_native_and_uses_day_month_year_format(self):
        request = RequestFactory().get('/?export=xlsx')
        response = _report_export_response(request, 'test-report', {
            'results': [{'posting_date': '2026-12-10', 'created_at': '2026-12-10T08:05:00Z'}],
        })
        workbook = load_workbook(BytesIO(response.content), data_only=False)
        sheet = workbook.active
        self.assertEqual(sheet['A2'].value, datetime.datetime(2026, 12, 10, 0, 0))
        self.assertEqual(sheet['A2'].number_format, 'dd/mm/yyyy')
        self.assertEqual(sheet['B2'].value, datetime.datetime(2026, 12, 10, 13, 35))
        self.assertEqual(sheet['B2'].number_format, 'dd/mm/yyyy hh:mm')

    @override_settings(USE_TZ=True, TIME_ZONE='UTC')
    def test_iso_datetime_export_uses_configured_local_timezone(self):
        moment = datetime.datetime(2026, 12, 10, 20, 30, tzinfo=datetime.timezone.utc)
        with timezone.override('Asia/Kolkata'):
            self.assertEqual(_report_export_csv_value(moment), '11/12/2026 02:00')
            exported = _excel_report_value(moment)
            self.assertEqual(exported, datetime.datetime(2026, 12, 11, 2, 0))
            self.assertIsNone(exported.tzinfo)
