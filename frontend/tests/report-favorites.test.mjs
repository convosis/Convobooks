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
  test(`report favorites are independently actionable and accessible in ${asset.name}`, async () => {
    const [pages, styles] = await Promise.all([
      readFile(asset.pages, 'utf8'),
      readFile(asset.styles, 'utf8'),
    ]);
    const reportCenter = pages.slice(
      pages.indexOf('function reportsCenterPage'),
      pages.indexOf('async function reportTablePage'),
    );

    assert.match(reportCenter, /data-report-favorite="\$\{esc\(report\.key\)\}"/);
    assert.match(reportCenter, /Mark as Favorite/);
    assert.match(reportCenter, /Remove from Favorites/);
    assert.match(reportCenter, /aria-pressed="\$\{!!report\.is_favorite\}/);
    assert.match(reportCenter, /event\.stopPropagation\(\)/);
    assert.match(reportCenter, /api\('reports\/favorites\/'/);
    assert.match(reportCenter, /activeView === 'favorites'/);
    assert.match(reportCenter, /report\.is_favorite/);
    assert.match(styles, /\.reports-favorite-toggle\.is-favorite\s*\{[\s\S]*#f97316/);
    assert.match(styles, /\.reports-favorite-toggle:focus-visible\s*\{/);
  });
}
