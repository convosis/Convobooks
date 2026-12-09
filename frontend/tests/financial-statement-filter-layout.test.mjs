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

function assertOrder(source, selectors) {
  const positions = selectors.map(selector => source.indexOf(selector));
  assert.ok(positions.every(position => position >= 0), `Missing filter selector in ${selectors.join(', ')}`);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
}

for (const asset of assets) {
  test(`financial statement filters are compact, ordered, and responsive in ${asset.name}`, async () => {
    const [pages, styles] = await Promise.all([
      readFile(asset.pages, 'utf8'),
      readFile(asset.styles, 'utf8'),
    ]);
    const profitAndLoss = pages.slice(pages.indexOf('async function profitAndLossPage'), pages.indexOf('async function balanceSheetPage'));
    const balanceSheet = pages.slice(pages.indexOf('async function balanceSheetPage'), pages.indexOf('async function cashFlowPage'));

    assertOrder(profitAndLoss, ['id="pl-start"', 'id="pl-end"', 'id="pl-business-location"', 'id="pl-format"', 'id="pl-run-btn"']);
    assert.match(profitAndLoss, /type="date" id="pl-start"/);
    assert.match(profitAndLoss, /type="date" id="pl-end"/);
    assert.match(profitAndLoss, /reports\/profit-loss\/\?\$\{params\.toString\(\)\}/);
    assert.match(profitAndLoss, /!startInput\.value\s*\|\|\s*!endInput\.value|!start\s*\|\|\s*!end/);
    assert.match(profitAndLoss, /start > end|startInput\.value > endInput\.value/);
    assert.match(profitAndLoss, /bindFinancialExcelExportMenu/);
    assert.match(profitAndLoss, /exportTableToCsv/);
    assert.match(profitAndLoss, /pl-print-btn/);

    assertOrder(balanceSheet, ['id="bs-date"', 'id="bs-business-location"', 'id="bs-format"', 'id="bs-run-btn"']);
    assert.match(balanceSheet, /type="date" id="bs-date"/);
    assert.doesNotMatch(balanceSheet, /id="bs-start"|id="bs-end"/);
    assert.match(balanceSheet, /reports\/balance-sheet\/\?\$\{params\.toString\(\)\}/);
    assert.match(balanceSheet, /!dateInput\.value/);
    assert.match(balanceSheet, /total_assets/);
    assert.match(balanceSheet, /total_liabilities_and_equity/);

    assert.match(styles, /\.financial-report-filter-row\s*\{[\s\S]*grid-template-columns:/);
    assert.match(styles, /\.financial-report-filter-row--balance\s*\{/);
    assert.match(styles, /@media \(max-width: 900px\)[\s\S]*\.financial-report-filter-row/);
    assert.match(styles, /\.tb\.financial-report-filter-trial-balance input\.in\s*\{[\s\S]*min-width:\s*0/);
  });
}
