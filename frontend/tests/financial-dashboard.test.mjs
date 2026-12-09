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
  test(`financial dashboard reference arrangement in ${asset.name}`, async () => {
    const [dashboard, styles] = await Promise.all([
      readFile(asset.dashboard, 'utf8'),
      readFile(asset.styles, 'utf8'),
    ]);

    for (const id of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10']) {
      assert.match(dashboard, new RegExp(`['"]${id}['"]`));
    }
    assert.match(dashboard, /Total Revenue/);
    assert.match(dashboard, /Total Expenses/);
    assert.match(dashboard, /Net Profit/);
    assert.match(dashboard, /Sales Growth/);
    assert.match(dashboard, /Inventory Overview/);
    assert.match(dashboard, /Cash and Bank Balance/);
    assert.match(dashboard, /GST Payable \(est\.\)/);
    assert.match(dashboard, /Top Customers/);
    assert.match(dashboard, /Recent Activity/);
    assert.match(dashboard, /dashboard-control-bar/);
    assert.match(dashboard, /financial-activity-grid/);
    assert.match(dashboard, /branch_id/);
    assert.match(styles, /\.financial-kpi-row\s*\{/);
    assert.match(styles, /\.financial-cash-grid\s*\{/);
    assert.match(styles, /\.financial-donut\s*\{/);
  });
}
