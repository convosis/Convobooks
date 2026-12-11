import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const settings = await readFile(new URL('../js/settings.js', import.meta.url), 'utf8');
const staticSettings = await readFile(
  new URL('../../books/static/books/js/settings.js', import.meta.url),
  'utf8',
);

for (const source of [settings, staticSettings]) {
  test(`user management controls are wired in ${source === settings ? 'frontend' : 'Django static'} assets`, () => {
    assert.match(source, /data-user-search/);
    assert.match(source, /data-user-status-filter/);
    assert.match(source, /data-user-role-filter/);
    assert.match(source, /URLSearchParams\(Object\.entries\(filters\)/);
    assert.match(source, /resendUserInvitation/);
    assert.match(source, /revokeUserInvitation/);
    assert.match(source, /reactivateUser/);
    assert.match(source, /emailInput\.checkValidity\(\)/);
  });
}
