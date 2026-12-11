import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const assets = [
  {
    name: 'frontend',
    pages: new URL('../js/pages.js', import.meta.url),
    styles: new URL('../css/app.css', import.meta.url),
  },
  {
    name: 'Django static',
    pages: new URL('../../books/static/books/js/pages.js', import.meta.url),
    styles: new URL('../../books/static/books/css/app.css', import.meta.url),
  },
];

for (const asset of assets) {
  const [pages, styles] = await Promise.all([
    readFile(asset.pages, 'utf8'),
    readFile(asset.styles, 'utf8'),
  ]);

  test(`organization email identity is editable and sent by ${asset.name} composer`, () => {
    const composerStart = pages.indexOf('async function openSendEmailModal(');
    const composerEnd = pages.indexOf('\nfunction openSendSmsModal(', composerStart);
    assert.ok(composerStart >= 0 && composerEnd > composerStart);
    const composer = pages.slice(composerStart, composerEnd);
    const fieldOrder = [
      'for="communication-from"',
      'for="communication-reply-to"',
      'for="communication-to"',
      'for="communication-cc"',
      'for="communication-bcc"',
      'for="communication-subject"',
    ].map(field => composer.indexOf(field));

    assert.ok(fieldOrder.every(index => index >= 0));
    assert.deepEqual(fieldOrder, [...fieldOrder].sort((a, b) => a - b));
    assert.match(composer, /data-restore-email="from"/);
    assert.match(composer, /data-restore-email="reply-to"/);
    assert.match(composer, /from_email:\s*emailAddressFromField\(senderField\.value\)/);
    assert.match(composer, /reply_to:\s*replyToField\.value\.trim\(\)/);
    assert.match(composer, /data\.organization\?\.id/);
    assert.doesNotMatch(composer, /data\.from_email\s*\|\|\s*APP\.org\?\.email/);
  });

  test(`customer statement sender defaults are organization-scoped in ${asset.name}`, () => {
    assert.match(pages, /kind:\s*'customer-statements',\s*id\s*\}\)/);
    assert.match(pages, /data-customer-statement-from/);
    assert.match(pages, /data-customer-statement-reply-to/);
    assert.match(pages, /from_email:\s*fromEmail,\s*reply_to:\s*replyTo/);
    assert.match(styles, /\.customer-statement-email-fields\s*\{/);
    assert.match(styles, /\.customer-statement-email-control\s*\{/);
  });
}
