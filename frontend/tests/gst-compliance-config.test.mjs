import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const settingsAssets = [
  {
    name: 'frontend',
    path: new URL('../js/settings.js', import.meta.url),
    pages: new URL('../js/pages.js', import.meta.url),
  },
  {
    name: 'Django static',
    path: new URL('../../books/static/books/js/settings.js', import.meta.url),
    pages: new URL('../../books/static/books/js/pages.js', import.meta.url),
  },
];

for (const asset of settingsAssets) {
  test(`GST provider settings are write-only and fail closed in ${asset.name}`, async () => {
    const [source, pages] = await Promise.all([
      readFile(asset.path, 'utf8'),
      readFile(asset.pages, 'utf8'),
    ]);
    const providerPage = source.slice(
      source.indexOf('async function renderEwayBillsPage(container)'),
      source.indexOf('async function renderMsmePage(container)'),
    );

    assert.match(providerPage, /api\('\/compliance\/provider-configurations\/'\)/);
    assert.match(providerPage, /api\('\/compliance\/turnover-history\/'\)/);
    assert.match(providerPage, /credentials_configured/);
    assert.match(providerPage, /PAN-Level Aggregate Turnover History/);
    assert.match(providerPage, /data-verify-turnover/);
    assert.match(providerPage, /type="password"/);
    assert.match(providerPage, /No authorized provider adapters are installed/);
    assert.match(providerPage, /production-approval/);
    assert.doesNotMatch(providerPage, /org\.general_settings/);
    assert.doesNotMatch(providerPage, /eway_bill\.username|einvoicing\.username/);
    assert.doesNotMatch(providerPage, /client_secret:\s*container\.querySelector/);
    const irnStart = pages.indexOf("if (act === 'irn') {");
    const irnAction = pages.slice(irnStart, pages.indexOf("if (act === 'pay') {", irnStart));
    assert.match(irnAction, /einvoice-applicability/);
    assert.match(irnAction, /statutory_verification !== 'verified'/);
  });
}
