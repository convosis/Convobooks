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
    assert.ok(source.includes("const registeredStateSelect = $('#' + (isCust ? 'place_of_supply' : 'source_of_supply'), modal.el)"));
    assert.ok(source.includes("String(mapped.state_code || '').padStart(2, '0')"));
    assert.ok(source.includes('registeredStateSelect.value = mappedStateOption'));
    assert.ok(source.includes('registeredStateUserEdited'));
    assert.ok(source.includes('initialRegisteredState !== configuredOrgPlace'));
    assert.ok(source.includes('lookupToken !== gstinLookupToken'));
    assert.ok(source.includes('await mapPartyGstin(res.gstin || gstinVal)'));
  });
}

const settingsAssets = [
  new URL('../js/settings.js', import.meta.url),
  new URL('../../books/static/books/js/settings.js', import.meta.url),
];

for (const asset of settingsAssets) {
  test(`organization profile maps GSTIN to PAN and registered state with stale-response protection (${asset.pathname})`, async () => {
    const source = await readFile(asset, 'utf8');
    assert.ok(source.includes("const profileGstinInput = container.querySelector('#profGstin')"));
    assert.ok(source.includes("const profilePanInput = container.querySelector('#profPan')"));
    assert.ok(source.includes("const profileStateInput = container.querySelector('#profState')"));
    assert.ok(source.includes('profileGstinRequest'));
    assert.ok(source.includes('request !== profileGstinRequest'));
    assert.ok(source.includes('profilePanInput.value = mapped.pan'));
    assert.ok(source.includes('profileStateInput.value = mapped.state'));
  });
}
