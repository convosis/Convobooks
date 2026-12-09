import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const assets = [
  {
    name: 'frontend',
    dashboard: new URL('../js/dashboard.js', import.meta.url),
    styles: new URL('../css/app.css', import.meta.url),
  },
  {
    name: 'Django static',
    dashboard: new URL('../../books/static/books/js/dashboard.js', import.meta.url),
    styles: new URL('../../books/static/books/css/app.css', import.meta.url),
  },
];

for (const asset of assets) {
  test(`dashboard reference layout is rendered with ten live charts in ${asset.name}`, async () => {
    const [dashboard, styles] = await Promise.all([
      readFile(asset.dashboard, 'utf8'),
      readFile(asset.styles, 'utf8'),
    ]);

    [
      'receivablesStackedChart',
      'payablesStackedChart',
      'cashFlowChart',
      'cashBankStackedChart',
      'gstPayableStackedChart',
      'revenueCategoryDonut',
      'revenueExpensesComboChart',
      'agingClusteredChart',
      'salesPerformanceAreaChart',
      'topCustomersStackedChart',
    ].forEach(id => assert.match(dashboard, new RegExp(id)));

    assert.match(dashboard, /dashboard-kpi-grid/);
    assert.match(dashboard, /dashboard-inventory/);
    assert.match(dashboard, /dashboard-activity-table/);
    assert.match(dashboard, /dashboard-header-controls[\s\S]*hidden/);
    assert.match(dashboard, /data\.gst/);
    assert.match(dashboard, /data\.cash_balance/);
    assert.match(dashboard, /data\.top_customers/);

    assert.match(styles, /\.dashboard-kpi-grid\s*\{[\s\S]*grid-template-columns:\s*repeat\(5,/);
    assert.match(styles, /\.dashboard-cash-grid/);
  });
}
