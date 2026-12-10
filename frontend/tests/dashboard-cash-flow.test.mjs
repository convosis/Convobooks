import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const dashboardAssets = [
  new URL('../js/dashboard.js', import.meta.url),
  new URL('../../books/static/books/js/dashboard.js', import.meta.url),
];

for (const asset of dashboardAssets) {
  test(`dashboard cash flow uses FY opening, ledger cumulative positions, and no period heading label (${asset.pathname})`, async () => {
    const dashboard = await readFile(asset, 'utf8');
    assert.match(dashboard, /Cash as on \$\{fd\(data\.cash\?\.fy_start\)\}/);
    assert.match(dashboard, /Array\.isArray\(data\.cash\?\.net_position\)[\s\S]*data\.cash\.net_position\.map\(num\)/);
    assert.match(dashboard, /\['Cash Flow','Incoming',[\s\S]*?fd\(data\.cash\.fy_start\)\} to \$\{fd\(end\)\}/);
    assert.doesNotMatch(dashboard, /dashboard-card-heading"><h3>Cash Flow<\/h3><span class="dashboard-muted">/);
    assert.doesNotMatch(dashboard, /Cash as on \$\{fd\(addDays\(start, -1\)\)\}/);
  });
}
