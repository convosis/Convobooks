import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const appFiles = [
  new URL('../js/app.js', import.meta.url),
  new URL('../../books/static/books/js/app.js', import.meta.url),
];

test('reports sidebar keeps Reports Center without category headings', async () => {
  for (const appFile of appFiles) {
    const app = await readFile(appFile, 'utf8');
    assert.match(app, /'Reports Center'/);
    assert.match(app, /'reports\/reports-center': r => reportsCenterPage\(r\)/);
    assert.doesNotMatch(app, /Stock & Inventory|Financial & Tax|categoryHeader/);
  }
});
