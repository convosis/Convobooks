import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

const servedBundle = new URL('../../books/static/books/js/forms.js', import.meta.url);
const source = await readFile(servedBundle, 'utf8');
const previewSource = source.match(/function transactionDiscountPreview\([\s\S]*?(?=\nfunction formatTransactionDiscountCents\()/)?.[0];
assert.ok(previewSource, 'shared transaction discount preview helper exists');
const preview = vm.runInNewContext(`(${previewSource})`);
const formatterSource = source.match(/function formatTransactionDiscountCents\([\s\S]*?(?=\nfunction ensureTransactionItemToolsStyles\()/)?.[0];
assert.ok(formatterSource, 'exact cents formatter exists');
const formatCents = vm.runInNewContext(`(${formatterSource})`);
const row = (quantity, rate) => ({
  querySelector(selector) {
    return { value: selector === '.l-qty' ? String(quantity) : String(rate) };
  }
});

test('percentage discount preview uses exact cents and quantity precision', () => {
  const result = preview(row('2', '1000'), 'percentage', '15');
  assert.equal(result.grossCents, 200000n);
  assert.equal(result.discountCents, 30000n);
  assert.equal(result.netCents, 170000n);
});

test('decimal percentage and full discount preview correctly', () => {
  assert.equal(preview(row('1', '1000'), 'percentage', '12.5').discountCents, 12500n);
  const full = preview(row('1', '1000'), 'percentage', '100');
  assert.equal(full.discountCents, 100000n);
  assert.equal(full.netCents, 0n);
});

test('fixed discount is a line-total amount and decimal quantities are supported', () => {
  const result = preview(row('1.5', '100'), 'amount', '50');
  assert.equal(result.grossCents, 15000n);
  assert.equal(result.discountCents, 5000n);
  assert.equal(result.netCents, 10000n);
});

test('discount preview formats large monetary values without floating-point conversion', () => {
  assert.match(formatCents(12345678901234567890n), /₹1,23,45,67,89,01,23,45,678\.90$/);
});

test('row menu exposes Discount immediately below Additional Information and reuses live row fields', () => {
  const detailsIndex = source.indexOf("['details', 'fa-list'");
  const discountIndex = source.indexOf("['discount', 'fa-percent', 'Discount']");
  const insertIndex = source.indexOf("['insert-row', 'fa-plus', 'Insert New Row Below']", detailsIndex);
  assert.ok(detailsIndex >= 0 && discountIndex > detailsIndex && discountIndex < insertIndex);
  assert.match(source, /const discountInput = row\.querySelector\('\.l-disc'\)/);
  assert.match(source, /const discountTypeInput = row\.querySelector\('\.l-disc-type'\)/);
  assert.match(source, /if \(options\.onChange\) options\.onChange\(\)/);
  assert.match(source, /data-discount-remove/);
});
