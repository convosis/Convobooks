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
  const [pages, styles] = await Promise.all([
    readFile(asset.pages, 'utf8'),
    readFile(asset.styles, 'utf8'),
  ]);

  test(`Stock in Hand filters are compact and responsive in ${asset.name} assets`, () => {
    const reportStart = pages.indexOf('async function stockInHandReportPage(root) {');
    const reportEnd = pages.indexOf('window.stockInHandReportPage = stockInHandReportPage;', reportStart);
    assert.ok(reportStart >= 0 && reportEnd > reportStart);
    const report = pages.slice(reportStart, reportEnd);

    assert.match(report, /class="card stock-in-hand-filter-row"/);
    assert.match(report, /class="stock-in-hand-filter-search">\s*<input class="in" type="search" id="rep-search"[\s\S]*?<\/div>\s*<button class="btn p" id="rep-apply" type="button">Apply Filter/);
    assert.match(report, /r\.product_name[\s\S]*r\.sku[\s\S]*r\.warehouse/);
    assert.match(report, /warehouse=\$\{encodeURIComponent\(wh\)\}/);

    assert.match(styles, /\.stock-in-hand-filter-search\s*{\s*flex:\s*0 1 480px;\s*min-width:\s*220px;\s*max-width:\s*500px;/);
    assert.match(styles, /@media \(max-width: 640px\)\s*{\s*\.stock-in-hand-filter-search\s*{\s*flex:\s*1 1 100%;[\s\S]*max-width:\s*none;/);
  });
}
