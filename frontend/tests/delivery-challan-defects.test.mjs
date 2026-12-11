import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const assets = [
  {
    name: 'frontend',
    forms: new URL('../js/forms.js', import.meta.url),
    pages: new URL('../js/pages.js', import.meta.url),
    styles: new URL('../css/app.css', import.meta.url),
  },
  {
    name: 'Django static',
    forms: new URL('../../books/static/books/js/forms.js', import.meta.url),
    pages: new URL('../../books/static/books/js/pages.js', import.meta.url),
    styles: new URL('../../books/static/books/css/app.css', import.meta.url),
  },
];

for (const asset of assets) {
  test(`Delivery Challan UI and More Actions regressions in ${asset.name}`, async () => {
    const [forms, pages, styles] = await Promise.all([
      readFile(asset.forms, 'utf8'),
      readFile(asset.pages, 'utf8'),
      readFile(asset.styles, 'utf8'),
    ]);

    assert.match(forms, /challan_type:\s*''/);
    assert.match(forms, /<option value="" \${!o\.challan_type \? 'selected' : ''}>Select Challan Type\.\.\.<\/option>/);
    assert.match(forms, /action === 'submit' && !d\.challan_type/);
    assert.match(forms, /api\('\/settings\/taxes\/'\)/);
    assert.match(forms, /\.dc-tax/);
    assert.match(pages, /aria-haspopup="menu"/);
    assert.match(pages, /openToolbarMenu\(pop,\s*moreBtn\)|openToolbarMenu\(popMenu,\s*popBtn\)/);
    assert.match(pages, /event\.key === 'Escape'/);
    assert.match(pages, /closeToolbarMenus\(root\)/);
    assert.match(styles, /\.delivery-challan-form-view \.mf/);
    assert.match(styles, /\.delivery-challan-form-view \.dc-tax/);
  });
}
