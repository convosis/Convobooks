import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const assets = [
  path.join(root, 'frontend', 'js', 'pages.js'),
  path.join(root, 'books', 'static', 'books', 'js', 'pages.js'),
];

test('invoice credit-note conversion opens the editable CN and previews after save', () => {
  for (const file of assets) {
    const source = fs.readFileSync(file, 'utf8');
    assert.match(source, /openConvertedCreditNoteEditor/);
    assert.match(source, /docForm\('credit-notes', creditNoteId, null/);
    assert.match(source, /openDocumentPreview\('credit-notes', saved\.id\)/);
    assert.match(source, /creditNoteConversionInFlight/);
    assert.doesNotMatch(source, /toast\(`Credit Note \$\{cn\.number\} created successfully!`/);
  }
});
