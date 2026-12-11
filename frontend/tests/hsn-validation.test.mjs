import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const forms = readFileSync(new URL('../js/forms.js', import.meta.url), 'utf8');
const composite = readFileSync(new URL('../../books/static/books/js/compositeItems.js', import.meta.url), 'utf8');

test('HSN inputs preserve description search and enforce 8-digit code entry', () => {
  assert.match(forms, /id="item_hsn"[^>]*aria-describedby="item_hsn_help"/);
  assert.doesNotMatch(forms.match(/id="item_hsn"[^>]*>/)?.[0] || '', /maxlength/);
  assert.match(forms, /class="in l-hsn" type="text" inputmode="numeric"[^>]*maxlength="8"/);
  assert.match(forms, /form\.addEventListener\('paste'/);
  assert.match(forms, /HSN code must contain a maximum of 8 digits\./);
  assert.match(composite, /inputmode="numeric" maxlength="8"/);
});
