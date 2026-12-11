import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const pageFiles = [
  new URL('../js/pages.js', import.meta.url),
  new URL('../../books/static/books/js/pages.js', import.meta.url),
];
const cssFiles = [
  new URL('../css/app.css', import.meta.url),
  new URL('../../books/static/books/css/app.css', import.meta.url),
];

test('cash flow report keeps date and branch filters wired to the existing API', async () => {
  for (const pageFile of pageFiles) {
    const pages = await readFile(pageFile, 'utf8');
    const report = pages.slice(pages.indexOf('async function cashFlowPage'), pages.indexOf('function reportsCenterPage'));
    assert.match(report, /id="cf-start"/);
    assert.match(report, /id="cf-end"/);
    assert.match(report, /value="\$\{fiscalStartYear\}-04-01"/);
    assert.match(report, /id="cf-business-location"/);
    assert.match(report, /id="cf-run-btn"/);
    assert.match(report, /start > end/);
    assert.match(report, /new URLSearchParams\(\{ start, end \}\)/);
    assert.match(report, /params\.set\('branch_id', branchId\)/);
    assert.match(report, /reports\/cash-flow\/\?\$\{params\.toString\(\)\}/);
    assert.match(report, /'cash-flow', loadCashFlow/);
    assert.match(report, /cash_flow_\$\{appliedFilters\.start\}_\$\{appliedFilters\.end\}.*branchSuffix/);
    assert.match(report, /res\.cash_receipts_from_customers/);
    assert.match(report, /res\.net_cash_from_operating_activities/);
    assert.match(report, /res\.opening_cash_balance/);
    assert.match(report, /res\.closing_cash_balance/);
    assert.match(report, /res\.exchange_rate_effects/);
    assert.match(report, /res\.unclassified_cash_movements/);
    assert.match(report, /res\.reconciliation_difference/);
    assert.match(report, /res\.warnings/);
    assert.match(report, /res\.net_change_in_cash/);
  }
});

test('cash flow date fields are compact, equal, and responsive', async () => {
  for (const cssFile of cssFiles) {
    const css = await readFile(cssFile, 'utf8');
    assert.match(css, /\.cf-report-date-range\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
    assert.match(css, /\.cf-report-filter-field\s+\.in\s*\{[^}]*max-width:\s*220px/s);
    assert.match(css, /@media\s*\(max-width:\s*480px\)\s*\{[^}]*\.cf-report-date-range\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s);
  }
});
