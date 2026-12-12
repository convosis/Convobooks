import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const assets = [
  ['frontend source', new URL('../js/settings.js', import.meta.url)],
  ['Django-served static asset', new URL('../../books/static/books/js/settings.js', import.meta.url)],
];

for (const [label, assetUrl] of assets) {
  const source = await readFile(assetUrl, 'utf8');

  test(`location type switching updates and restores labels in ${label}`, () => {
    assert.match(source, /const locationType = root\.querySelector\('input\[name="locationType"\]:checked'\)/);
    assert.match(source, /const warehouse = locationType === 'warehouse';/);
    for (const selector of [
      "root.querySelector('h1').textContent",
      "root.querySelector('[data-location-name-prefix-label]').textContent",
      "root.querySelector('[data-location-name-label]').textContent",
      "root.querySelector('#locationName').placeholder",
      "root.querySelector('[data-location-prefix-label]').textContent",
    ]) assert.ok(source.includes(selector), `missing dynamic update for ${selector}`);
    assert.match(source, /warehouse \? 'Warehouse' : 'Branch'/);
    assert.match(source, /input\.addEventListener\('change', \(\) => \{\s*updateLocationTypeFields\(\)/);
    assert.match(source, /locationNameInput\.value/);
  });
}
