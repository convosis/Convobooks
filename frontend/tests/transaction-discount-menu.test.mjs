import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

const servedBundle = new URL('../../books/static/books/js/forms.js', import.meta.url);
const source = await readFile(servedBundle, 'utf8');
const previewSource = source.match(/function transactionDiscountPreview\([\s\S]*?(?=\nfunction formatTransactionDiscountCents\()/)?.[0];
assert.ok(previewSource, 'shared transaction discount preview helper exists');
const preview = vm.runInNewContext(`(${previewSource})`);
const formatterSource = source.match(/function formatTransactionDiscountCents\([\s\S]*?(?=\nfunction transactionRowReportingTags\()/)?.[0];
assert.ok(formatterSource, 'exact cents formatter exists');
const formatCents = vm.runInNewContext(`(${formatterSource})`);
const finalizeSource = source.match(/function finalizeTransactionRows\([\s\S]*?(?=\nfunction transactionItemRowData\()/)?.[0];
const finalize = vm.runInNewContext(`(${finalizeSource})`, {
  transactionDiscountPreview: preview,
  transactionItemDetailPayload: row => row.details,
  transactionSectionPayload: (row, position) => ({ row_type: 'header', description: row.description, position }),
  toast: () => {}
});
function savedRow(value, type = 'percent') {
  return {
    classList: { contains: () => false }, matches: () => true,
    details: { row_type: 'item', account_id: 12, reporting_tags: { Location: 3 } },
    querySelector: selector => ({ value: ({ '.l-qty': '5', '.l-rate': '1000', '.l-disc': value, '.l-disc-type': type })[selector] })
  };
}
test('save preserves metadata and header order without calculating header amounts', () => {
  const item = savedRow('10');
  const header = { classList: { contains: () => true }, description: 'Services' };
  const lines = [{ quantity: 5, rate: 1000 }];
  assert.equal(finalize({ children: [header, item], querySelectorAll: () => [item] }, lines, '.item'), true);
  assert.equal(lines[0].row_type, 'header');
  assert.equal(lines[1].position, 1);
  assert.equal(lines[1].account_id, 12);
  assert.equal(lines[1].reporting_tags.Location, 3);
});
test('save rejects invalid discounts without mutating the payload', () => {
  for (const [value, type] of [['101', 'percent'], ['5001', 'amount'], ['-1', 'percent'], ['NaN', 'amount']]) {
    const item = savedRow(value, type);
    const lines = [{ quantity: 5, rate: 1000 }];
    assert.equal(finalize({ children: [item], querySelectorAll: () => [item] }, lines, '.item'), false);
    assert.deepEqual(lines, [{ quantity: 5, rate: 1000 }]);
  }
});
test('discount preview recomputes replacements from gross rather than prior discounts', () => {
  const item = savedRow('10');
  assert.equal(preview(item, 'percentage', '10').netCents, 450000n);
  assert.equal(preview(item, 'percentage', '20').netCents, 400000n);
  assert.equal(preview(item, 'amount', '750').netCents, 425000n);
});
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

test('row menu preserves reference ordering and reuses live discount fields', () => {
  const detailsIndex = source.indexOf("['details', 'fa-list'");
  const discountIndex = source.indexOf("['discount', 'fa-percent', 'Discount']");
  const insertIndex = source.indexOf("['insert-row', 'fa-plus', 'Insert New Row']", detailsIndex);
  const cloneIndex = source.indexOf("['clone', 'fa-copy', 'Clone']", detailsIndex);
  const bulkIndex = source.indexOf("['bulk', 'fa-layer-group', 'Insert Items in Bulk']", detailsIndex);
  const headerIndex = source.indexOf("['insert-header', 'fa-heading', 'Insert New Header']", detailsIndex);
  assert.ok(detailsIndex >= 0 && cloneIndex > detailsIndex && insertIndex > cloneIndex && bulkIndex > insertIndex && headerIndex > bulkIndex && discountIndex > headerIndex);
  assert.match(source, /const discountInput = row\.querySelector\('\.l-disc'\)/);
  assert.match(source, /const discountTypeInput = row\.querySelector\('\.l-disc-type'\)/);
  assert.match(source, /if \(options\.onChange\) options\.onChange\(\)/);
  assert.match(source, /data-discount-remove/);
});
