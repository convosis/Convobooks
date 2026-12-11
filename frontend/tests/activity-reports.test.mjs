import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const assets = [
  {
    name: 'frontend',
    pages: new URL('../js/pages.js', import.meta.url),
    app: new URL('../js/app.js', import.meta.url),
    styles: new URL('../css/app.css', import.meta.url),
  },
  {
    name: 'Django static',
    pages: new URL('../../books/static/books/js/pages.js', import.meta.url),
    app: new URL('../../books/static/books/js/app.js', import.meta.url),
    styles: new URL('../../books/static/books/css/app.css', import.meta.url),
  },
];

const reportKeys = [
  'system-mails',
  'activity-logs-audit-trail',
  'exception-report',
  'portal-activities',
  'customer-reviews',
  'api-usage',
  'pending-inventory-valuations',
];

for (const asset of assets) {
  test(`Activity reports are routed and usable in ${asset.name}`, async () => {
    const [pages, app, styles] = await Promise.all([
      readFile(asset.pages, 'utf8'),
      readFile(asset.app, 'utf8'),
      readFile(asset.styles, 'utf8'),
    ]);
    const rendererStart = pages.indexOf('async function activityReportPage');
    const rendererEnd = pages.indexOf('async function reportTablePage', rendererStart);
    const renderer = pages.slice(rendererStart, rendererEnd);

    assert.ok(rendererStart >= 0, 'Activity renderer must be present in the served asset');
    assert.ok(rendererEnd > rendererStart);
    for (const key of reportKeys) {
      assert.match(renderer, new RegExp(`'${key}':`));
      assert.match(app, new RegExp(`'reports/${key}': r => activityReportPage\\(r, '${key}'`));
    }
    assert.match(renderer, /data-run-report/);
    assert.match(renderer, /class="activity-report-filter-controls" data-filter-panel hidden/);
    assert.match(renderer, /Date Range/);
    assert.match(renderer, /data-customize-columns/);
    assert.match(renderer, /data-search-available-columns/);
    assert.match(renderer, /data-add-columns/);
    assert.match(renderer, /data-move-column-up/);
    assert.match(renderer, /data-print-preferences/);
    assert.match(renderer, /data-export="xls"/);
    assert.match(renderer, /filterOptions\.user_statuses/);
    assert.match(renderer, /draftFilters/);
    assert.ok(renderer.includes('reports/${reportKey}/?${params.toString()}'));
    assert.match(renderer, /response\.availability === 'unavailable'/);
    assert.match(renderer, /reports\/audit-trail\//);
    assert.match(renderer, /reports\/visits\//);
    assert.match(renderer, /aria-label="Show report activity history"/);
    assert.match(renderer, /report scheduling is unavailable/i);
    assert.match(styles, /\.activity-report-preview[\s\S]*overscroll-behavior:\s*contain/);
    assert.match(styles, /@media \(max-width: 760px\)[\s\S]*\.activity-report-layout/);
  });
}
