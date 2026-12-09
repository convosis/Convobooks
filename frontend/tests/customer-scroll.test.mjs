import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const assets = [
  {
    name: 'frontend',
    css: new URL('../css/app.css', import.meta.url),
    glass: new URL('../css/glass.css', import.meta.url),
    pages: new URL('../js/pages.js', import.meta.url),
  },
  {
    name: 'Django static',
    css: new URL('../../books/static/books/css/app.css', import.meta.url),
    glass: new URL('../../books/static/books/css/glass.css', import.meta.url),
    pages: new URL('../../books/static/books/js/pages.js', import.meta.url),
  },
];

for (const asset of assets) {
  test(`Customer table and preview use independent native scrolling in ${asset.name}`, async () => {
    const [css, glass, pages] = await Promise.all([
      readFile(asset.css, 'utf8'),
      readFile(asset.glass, 'utf8'),
      readFile(asset.pages, 'utf8'),
    ]);

    assert.match(css, /#pg\.customer-split-page\s*\{[\s\S]*height:\s*calc\(100dvh - 50px\)/);
    assert.match(css, /\.customer-split-page \.master-list-scroll\s*\{[\s\S]*overflow-y:\s*auto/);
    assert.match(css, /\.customer-split-page \.customer-detail-content\s*\{[\s\S]*overflow-y:\s*auto/);
    assert.match(css, /\.customer-split-page \.customer-full-table-body\s*\{[\s\S]*overflow-y:\s*auto/);
    assert.match(css, /\.customer-split-page \.customer-full-table-body thead th\s*\{[\s\S]*position:\s*sticky/);
    assert.match(css, /#pg:has\(\.customer-detail-page\)\s+\.customer-detail-content\s*\{[\s\S]*overflow-y:\s*auto/);
    assert.match(css, /#pg:has\(\.customer-full-table-body\)\s+\.customer-full-table-body\s*\{[\s\S]*overflow-y:\s*auto/);
    assert.match(css, /#pg:has\(\.customer-detail-page\)\s+>?\s*#lt[\s\S]*height:\s*calc\(100dvh - 50px\)/);
    assert.match(glass, /#side, aside\.sidebar\s*\{[\s\S]*overflow-y:\s*auto[\s\S]*overscroll-behavior:\s*contain/);
    assert.match(pages, /content\.scrollTop\s*=\s*0;/);
  });
}
