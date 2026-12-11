import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const frontendJs = await readFile(new URL('../js/pages.js', import.meta.url), 'utf8');
const backendJs = await readFile(new URL('../../books/static/books/js/pages.js', import.meta.url), 'utf8');
const frontendCss = await readFile(new URL('../css/document-preview-scroll.css', import.meta.url), 'utf8');
const backendCss = await readFile(new URL('../../books/static/books/css/document-preview-scroll.css', import.meta.url), 'utf8');
const frontendHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const backendHtml = await readFile(new URL('../../books/templates/index.html', import.meta.url), 'utf8');

test('the shared Sales and Purchases document preview uses the scoped split layout in both app shells', () => {
  assert.match(frontendJs, /async function docMasterDetail\([\s\S]*?<div class="split-view-container document-split-view">/);
  assert.match(backendJs, /async function docMasterDetail\([\s\S]*?<div class="split-view-container document-split-view">/);
  assert.match(frontendHtml, /css\/document-preview-scroll\.css/);
  assert.match(backendHtml, /books\/css\/document-preview-scroll\.css/);
  assert.equal(frontendCss, backendCss);
});

test('record list and document canvas have independent bounded vertical scrolling', () => {
  assert.match(frontendCss, /main:has\(> #pg > \.document-split-view\)/);
  assert.match(frontendCss, /#pg > \.document-split-view\s*\{/);
  assert.match(frontendCss, /\.document-split-view > \.master-col > \.master-list-scroll\s*\{[^}]*min-height:\s*0[^}]*overflow-y:\s*auto/s);
  assert.match(frontendCss, /\.document-split-view\.has-selection > \.detail-col\s*\{[^}]*min-height:\s*0[^}]*overflow:\s*hidden/s);
  assert.match(frontendCss, /\.document-split-view \.doc-canvas-scroll\s*\{[^}]*min-height:\s*0[^}]*overflow-y:\s*auto/s);
  assert.match(frontendCss, /\.document-split-view \.doc-preview-toolbar\s*\{[^}]*position:\s*sticky/s);
  assert.match(frontendCss, /overscroll-behavior-y:\s*contain/);
  assert.match(frontendCss, /scrollbar-gutter:\s*stable/);
});

test('item and stock-adjustment previews size the rendered wrapper, card, and content pane', () => {
  assert.match(frontendCss, /#pg:has\(\.customer-detail-page\):not\(\.customer-split-page\)\s*>\s*:first-child\s*>\s*\.card\s*\{[^}]*flex:\s*1 1 0/s);
  assert.match(frontendCss, /#pg:has\(\.customer-detail-page\):not\(\.customer-split-page\)\s*>\s*:first-child\s*>\s*\.card\s*>\s*#lt\s*\{[^}]*min-height:\s*0/s);
  assert.match(frontendCss, /\.customer-detail-content\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(frontendCss, /\.master-list-scroll\s*\{[^}]*overflow-y:\s*auto/s);
});

test('mobile stacking retains both panes and printing is not clipped by screen scrollers', () => {
  assert.match(frontendCss, /@media \(max-width:\s*900px\)[\s\S]*?\.document-split-view\.has-selection > \.master-col\s*\{[^}]*display:\s*flex/s);
  assert.match(frontendCss, /@media print[\s\S]*?overflow:\s*visible/s);
});

test('desktop and zoomed desktop widths retain horizontal document previews', () => {
  assert.match(frontendCss, /@media \(min-width:\s*641px\) and \(max-width:\s*900px\)[\s\S]*?\.document-split-view\s*\{[^}]*flex-direction:\s*row/s);
  assert.match(frontendCss, /@media \(min-width:\s*641px\) and \(max-width:\s*900px\)[\s\S]*?\.document-split-view\.has-selection > \.detail-col\s*\{[^}]*display:\s*flex/s);
});

test('Sales Order whats-next content is restricted to convertible statuses', async () => {
  const pages = await readFile(new URL('../js/pages.js', import.meta.url), 'utf8');
  const staticPages = await readFile(new URL('../../books/static/books/js/pages.js', import.meta.url), 'utf8');
  for (const source of [pages, staticPages]) {
    assert.match(source, /salesOrderCanConvert = \['confirmed', 'open', 'partially_invoiced'\]/);
    assert.match(source, /isSO && salesOrderCanConvert/);
  }
});

test('Sales Order list actions open the shared inline preview', async () => {
  for (const source of [frontendJs, backendJs]) {
    assert.match(source, /if \(a === 'view'\) \{\s*docMasterDetail\(\$\('#pg'\), 'sales-orders', r\.id\);/);
  }
});
