import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const assets = ['../js/pages.js', '../../books/static/books/js/pages.js'];
for (const asset of assets) {
  test(`Mark as Sent is first in Quote and Sales Order Send menus (${asset})`, () => {
    const source = readFileSync(new URL(asset, import.meta.url), 'utf8');
    const quoteStart = source.indexOf(': isQuote ? `');
    const orderStart = source.indexOf(': isSO ? `', quoteStart);
    const nextStart = source.indexOf(': isPO ? `', orderStart);
    assert.ok(quoteStart >= 0 && orderStart > quoteStart && nextStart > orderStart);
    for (const menu of [source.slice(quoteStart, orderStart), source.slice(orderStart, nextStart)]) {
      const mark = menu.indexOf('data-act="mark-sent"');
      const email = menu.indexOf('data-act="send-email"');
      const sms = menu.indexOf('data-act="send-sms"');
      assert.ok(mark >= 0 && email > mark && sms > email);
      assert.match(menu.slice(mark, email), /fa-check/);
    }
    assert.match(source, /mark-as-sent\//);
    assert.match(source, /Marking as Sent/);
    assert.match(source, /Manually marked as sent/);
  });
}
