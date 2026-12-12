import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const glass = await readFile(new URL('../css/glass.css', import.meta.url), 'utf8');
const app = await readFile(new URL('../css/app.css', import.meta.url), 'utf8');
const forms = await readFile(new URL('../js/forms.js', import.meta.url), 'utf8');
const appJs = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');

test('modals use a viewport-bounded flex layout with an independent body scroller', () => {
  assert.match(glass, /\.mo\s*\{[^}]*overflow:\s*hidden/s);
  assert.match(glass, /\.md\s*\{[^}]*max-height:\s*calc\(100dvh - 32px\)/s);
  assert.match(glass, /\.mb\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(glass, /\.mf\s*\{[^}]*flex:\s*0 0 auto/s);
});

test('on-screen transaction forms have an independent bounded body scroller', () => {
  assert.match(glass, /\.on-screen-form-view\s*\{[^}]*height:\s*calc\(100dvh - 50px\)/s);
  assert.match(glass, /\.on-screen-form-body-wrap\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(glass, /\.on-screen-form-body-wrap\s*>\s*\.on-screen-form-content\s*\{[^}]*overflow:\s*visible/s);
});

test('split, reports, customer, and settings panes declare independent scrolling', () => {
  assert.match(app, /\.split-view-container\s*\{[^}]*height:\s*calc\(100dvh - 50px\)/s);
  assert.match(app, /\.master-list-scroll\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(app, /\.detail-col\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(app, /#pg:has\(\.split-view-container\) \.doc-canvas-scroll[\s\S]*?overflow-y:\s*auto/s);
  assert.match(app, /#pg:has\(\.split-view-container\) \.customer-detail-content[\s\S]*?overflow-y:\s*auto/s);
  assert.match(app, /#pg:has\(\.split-view-container\) \.detail-col[\s\S]*?overflow:\s*hidden/s);
  assert.match(app, /\.reports-list-scroll\s*\{[^}]*overflow:\s*auto/s);
  assert.match(app, /\.settings-sidebar\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(app, /\.settings-main-pane\s*\{[^}]*overflow-y:\s*auto/s);
});

test('modal body locking and route scroll restoration are implemented', () => {
  assert.match(forms, /document\.body\.classList\.add\('modal-open'\)/);
  assert.match(forms, /document\.body\.classList\.remove\('modal-open'\)/);
  assert.match(forms, /unlockModalBody\(\)/);
  assert.match(appJs, /routeScrollPositions\s*=|_routeScrollPositions/);
  assert.match(appJs, /addEventListener\('hashchange'/);
  assert.match(appJs, /window\.scrollTo\(\{ top:/);
});
