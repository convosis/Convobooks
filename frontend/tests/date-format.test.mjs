import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const runtimeFiles = [
  new URL('../js/dateFormat.js', import.meta.url),
  new URL('../../books/static/books/js/dateFormat.js', import.meta.url),
];

for (const file of runtimeFiles) {
  test(`central date formatter handles date-only values and timestamps (${file.pathname})`, async () => {
    const source = await readFile(file, 'utf8');
    const window = {};
    vm.runInNewContext(source, { window, Intl, Date, MutationObserver: undefined });
    assert.equal(window.formatDate('2026-12-10'), '10/12/2026');
    assert.equal(window.formatDate('29/02/2024'), '29/02/2024');
    assert.equal(window.formatDate('29/02/2025'), '—');
    assert.equal(window.formatDate('2026-02-30'), '—');
    assert.equal(window.formatDate(null), '—');
    assert.equal(window.formatDate('not a date'), '—');
    assert.equal(window.toISODate('10/12/2026'), '2026-12-10');
    assert.equal(window.toISODate('29/02/2024'), '2024-02-29');
    assert.equal(window.toISODate('29/02/2025'), '');
    assert.match(window.formatDateTime('2026-12-10T08:05:00Z', { timeZone: 'UTC' }), /^10\/12\/2026 08:05$/);
  });
}

test('both app shells load the shared formatter before application scripts', async () => {
  for (const shell of [
    new URL('../index.html', import.meta.url),
    new URL('../../books/templates/index.html', import.meta.url),
  ]) {
    const html = await readFile(shell, 'utf8');
    const dateScript = html.indexOf('dateFormat.js');
    const coreScript = html.indexOf('core.js');
    assert.ok(dateScript >= 0 && dateScript < coreScript, `${shell.pathname} loads date utilities first`);
  }
});

test('date picker inputs request British day/month display without changing app language', async () => {
  for (const file of runtimeFiles) {
    const source = await readFile(file, 'utf8');
    const input = { attributes: {}, setAttribute(key, value) { this.attributes[key] = value; } };
    const documentElement = { lang: 'hi' };
    const document = {
      readyState: 'complete',
      documentElement,
      querySelectorAll: selector => selector === 'input[type="date"]' ? [input] : [],
      addEventListener() {},
    };
    vm.runInNewContext(source, { window: {}, document, Intl, Date, MutationObserver: undefined });
    assert.equal(input.attributes.lang, 'en-GB');
    assert.equal(documentElement.lang, 'hi');
  }
});
