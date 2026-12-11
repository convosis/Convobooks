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
  test(`financial dashboard uses live accounting data in ${asset.name}`, async () => {
    const [dashboard, styles] = await Promise.all([
      readFile(asset.dashboard, 'utf8'),
      readFile(asset.styles, 'utf8'),
    ]);

    assert.match(dashboard, /api\('dashboard\/\?/);
    assert.match(dashboard, /receivablesStackedChart/);
    assert.match(dashboard, /cashFlowChart/);
    assert.match(dashboard, /revenueCategoryDonut/);
    assert.match(dashboard, /agingClusteredChart/);
    assert.match(dashboard, /topCustomersStackedChart/);
    assert.doesNotMatch(dashboard, /₹1,44,500|₹1,70,510|59999\.97|144500/);
    assert.match(styles, /\.dashboard-kpi-grid/);
  });
}
