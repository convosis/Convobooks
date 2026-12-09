import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const assets = [
  ['frontend', new URL('../js/settings.js', import.meta.url)],
  ['Django static', new URL('../../books/static/books/js/settings.js', import.meta.url)],
];

for (const [label, assetUrl] of assets) {
  const source = await readFile(assetUrl, 'utf8');

  test(`branch settings include series assigned to other branches in ${label} assets`, () => {
    assert.equal((source.match(/\bavailableSeries = series;/g) || []).length, 2);
    assert.doesNotMatch(source, /!item\.business_location_id\s*\|\|/);
  });
}
