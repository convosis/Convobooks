import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const appFiles = [
  new URL('../js/app.js', import.meta.url),
  new URL('../../books/static/books/js/app.js', import.meta.url),
];

test('Home label navigates to Dashboard and opens its active submodule', async () => {
  for (const appFile of appFiles) {
    const app = await readFile(appFile, 'utf8');
    assert.match(app, /home:\s*'home\/dashboard'/);
    assert.match(app, /'home\/dashboard':\s*r\s*=>\s*renderDashboard\(r\)/);
    assert.match(app, /'home\/getting-started':\s*gettingStarted/);
    assert.match(app, /'home\/recent-updates':\s*recentUpdates/);

    const homeNavigation = app.match(/if \(k === 'home' && !togG\) \{([\s\S]*?)\n    \}/);
    assert.ok(homeNavigation, 'Home label has a dedicated navigation path');
    assert.match(homeNavigation[1], /openG = \['home'\]/);
    assert.match(homeNavigation[1], /pref\.set\('open', openG\)/);
    assert.match(homeNavigation[1], /document\.body\.classList\.remove\('col', 'mo'\)/);
    assert.match(homeNavigation[1], /if \(curNav === dest\) \{\s*drawNav\(dest\);/);
    assert.match(homeNavigation[1], /location\.hash = '#\/' \+ dest/);
    assert.ok(app.indexOf("if (k === 'home' && !togG)") < app.indexOf('if (hasSub) {', app.indexOf("if (k === 'home' && !togG)")));
  }
});
