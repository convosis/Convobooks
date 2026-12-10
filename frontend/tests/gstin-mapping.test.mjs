import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const assets = [
  new URL('../js/forms.js', import.meta.url),
  new URL('../../books/static/books/js/forms.js', import.meta.url),
];

for (const asset of assets) {
  test(`party form GSTIN auto-mapping is wired without treating registered state as transaction POS (${asset.pathname})`, async () => {
    const source = await readFile(asset, 'utf8');
    assert.ok(source.includes('compliance/gstin-map/'));
    assert.ok(source.includes('PAN conflicts with the PAN embedded in GSTIN'));
    assert.ok(source.includes('Registration status is not verified'));
    assert.ok(source.includes('billingStateInput.value.trim() === initialBillingState'));
    assert.ok(source.includes('token !== gstinLookupToken'));
    assert.ok(source.includes('billingStateInput.value.trim() === derivedBillingState'));
  });
}
