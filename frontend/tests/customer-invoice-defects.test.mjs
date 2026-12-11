import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const assets = [
  {
    name: 'frontend',
    forms: new URL('../js/forms.js', import.meta.url),
    pages: new URL('../js/pages.js', import.meta.url),
    settings: new URL('../js/settings.js', import.meta.url),
  },
  {
    name: 'Django static',
    forms: new URL('../../books/static/books/js/forms.js', import.meta.url),
    pages: new URL('../../books/static/books/js/pages.js', import.meta.url),
    settings: new URL('../../books/static/books/js/settings.js', import.meta.url),
  },
];

for (const asset of assets) {
  test(`customer and recurring/retainer defects are fixed in ${asset.name}`, async () => {
    const [forms, pages, settings] = await Promise.all([
      readFile(asset.forms, 'utf8'),
      readFile(asset.pages, 'utf8'),
      readFile(asset.settings, 'utf8'),
    ]);

    assert.match(forms, /function searchableCustomerOptionHtml/);
    assert.match(forms, /customer\.company[\s\S]*customer\.code[\s\S]*customer\.email[\s\S]*customer\.phone/);
    assert.match(forms, /setupSearchableSelect\(recCustomerSelect/);
    assert.match(forms, /setupSearchableSelect\(retCustomerSelect/);
    assert.match(forms, /Please select a branch before saving this recurring profile/);
    assert.match(forms, /const recBusinessLocationId = rec \? String\(rec\.business_location_id \|\| ''\) : ''/);
    assert.match(forms, /party-configured-custom-field/);
    const partyFormStart = forms.indexOf('async function partyForm(');
    const partyFormEnd = forms.indexOf('window._partyFormImpl = partyForm;', partyFormStart);
    const partyForm = forms.slice(partyFormStart, partyFormEnd);
    assert.match(partyForm, /onSubmit:\s*async\s*\(\s*d\s*,\s*action\s*,\s*form\s*\)\s*=>/);
    assert.match(forms, /await onSubmit\(readForm\(form\), e\.submitter \? e\.submitter\.value : acts\[0\]\.value, form\)/);
    assert.match(settings, /\{ key: 'customers', label: 'Customers' \}/);
    assert.match(pages, /custom-fields\/\?module=customers&page_size=100/);
    assert.match(pages, /else location\.hash = '#\/sales\/retainer-invoices'/);
  });
}
