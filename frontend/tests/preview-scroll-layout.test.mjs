import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const stylesheets = [
  ['frontend source', new URL('../css/app.css', import.meta.url)],
  ['Django-served stylesheet', new URL('../../books/static/books/css/app.css', import.meta.url)],
];

for (const [label, stylesheetUrl] of stylesheets) {
  const css = await readFile(stylesheetUrl, 'utf8');
  const rule = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`))?.[1] || '';
  };

  test(`split previews use the child content as the vertical scroll owner in ${label}`, () => {
    assert.match(rule('.split-view-container'), /min-height:\s*0/);
    assert.match(rule('.master-col'), /min-height:\s*0/);
    assert.match(rule('.detail-col'), /min-height:\s*0/);
    assert.match(rule('.detail-col'), /overflow-y:\s*hidden/);
    assert.match(rule('.master-list-scroll'), /overflow-y:\s*auto/);
    assert.match(rule('.doc-canvas-scroll'), /overflow-y:\s*auto/);
  });
}
