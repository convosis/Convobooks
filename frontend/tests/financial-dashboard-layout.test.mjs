import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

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
    assert.match(dashboard, /class="act dashboard-header-controls"/);
    assert.doesNotMatch(dashboard, /class="act dashboard-header-controls"[^>]*(?:hidden|aria-hidden="true")/);
    assert.match(dashboard, /id="per"/);
    assert.match(dashboard, /data-dashboard-export="csv"/);
    assert.match(dashboard, /data-dashboard-export="pdf"/);
    assert.match(dashboard, /data-dashboard-reset/);
    assert.match(dashboard, /dashboardPreferenceKey\(\)[\s\S]*APP\.user/);
    assert.match(dashboard, /data\.gst/);
    assert.match(dashboard, /data\.cash_balance/);
    assert.match(dashboard, /data\.top_customers/);

    assert.match(styles, /\.dashboard-kpi-grid\s*\{[\s\S]*grid-template-columns:\s*repeat\(5,/);
    assert.match(styles, /\.dashboard-cash-grid/);
    assert.match(styles, /\.dashboard-header-controls\s*\{\s*display:\s*flex\s*!important;/);
  });

  test(`dashboard controls preserve an applied custom date range in ${asset.name}`, async () => {
    const dashboard = await readFile(asset.dashboard, 'utf8');
    const context = {
      APP: { today: '2026-12-09' },
      PAGE: {},
      location: { hash: '#/home/dashboard' },
      window: { addEventListener() {} },
      pref: { get(_key, fallback) { return fallback; }, set() {} },
    };
    vm.runInNewContext(`${dashboard}\nthis.rangeForUnderTest = rangeFor; this.dashboardStateUnderTest = DASH;`, context);
    context.dashboardStateUnderTest.custom = { s: '2026-10-01', e: '2026-10-31' };
    assert.deepEqual(Array.from(context.rangeForUnderTest('custom')), ['2026-10-01', '2026-10-31']);
  });
}
