import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const assets = [
  {
    name: 'frontend',
    pages: new URL('../js/pages.js', import.meta.url),
    styles: new URL('../css/app.css', import.meta.url),
  },
  {
    name: 'Django static',
    pages: new URL('../../books/static/books/js/pages.js', import.meta.url),
    styles: new URL('../../books/static/books/css/app.css', import.meta.url),
  },
];

for (const asset of assets) {
  test(`Sales Summary date filter is compact and responsive in ${asset.name}`, async () => {
    const [pages, styles] = await Promise.all([
      readFile(asset.pages, 'utf8'),
      readFile(asset.styles, 'utf8'),
    ]);

    const start = pages.indexOf('async function reportTablePage');
    const end = pages.indexOf('async function previewOpeningStockModal', start);
    assert.ok(start >= 0 && end > start);
    const report = pages.slice(start, end);

    assert.match(report, /class="card rt-report-filter-card"/);
    assert.match(report, /class="rt-report-date-range"/);
    assert.match(report, /id="rt-start"/);
    assert.match(report, /id="rt-end"/);
    assert.match(report, /id="rt-run-btn">Run Report/);
    assert.match(report, /start > end/);
    assert.match(report, /new URLSearchParams\(\{ start, end \}\)/);

    assert.match(styles, /\.rt-report-date-range\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(180px,\s*200px\)\)/s);
    assert.match(styles, /\.rt-report-filter-field\s+\.in\s*\{[^}]*width:\s*200px[\s\S]*height:\s*38px/s);
    assert.match(styles, /@media \(max-width: 480px\)\s*\{[\s\S]*\.rt-report-date-range\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s);
  });
}
