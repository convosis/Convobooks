import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const appFiles = [
  new URL('../js/app.js', import.meta.url),
  new URL('../../books/static/books/js/app.js', import.meta.url),
];

test('Home parent navigates to Dashboard; its disclosure arrow only toggles', async () => {
  for (const file of appFiles) {
    const app = await readFile(file, 'utf8');
    assert.match(app, /home:\s*'home\/dashboard'/);
    assert.match(app, /'home\/dashboard': r => renderDashboard\(r\)/);
    assert.match(app, /'home\/getting-started': gettingStarted/);
    assert.match(app, /'home\/recent-updates': recentUpdates/);
    assert.match(app, /if \(k === 'home' && !togG\) \{/);
    assert.match(app, /const dest = DEFAULT_ROUTES\.home \|\| 'home\/dashboard'/);
    const handler = app.slice(app.indexOf("  const togG = t.closest('[data-toggle-g]');"), app.indexOf("  if (t.closest('#burger'))"));
    for (const previous of ['sales/customers', 'purchases/vendors', 'banking', 'home/getting-started', 'home/recent-updates', 'home/dashboard']) {
      for (const chevron of [false, true]) {
        let renders = 0;
        const context = {
          t: { closest: selector => selector === '[data-toggle-g]' ? (chevron ? { dataset: { toggleG: 'home' } } : null) : { dataset: { g: 'home' } } },
          location: { hash: '#/' + previous },
          document: { body: { classList: { remove() {} } } },
          NAV: [['Home', 'home', ['Dashboard', 'Getting Started', 'Recent Updates']]],
          DEFAULT_ROUTES: { home: 'home/dashboard' }, openG: [],
          pref: { set() {} }, drawNav() {}, route() { renders++; },
        };
        runInNewContext('(function(){' + handler + '})()', context);
        assert.equal(context.location.hash, '#/' + (chevron ? previous : 'home/dashboard'));
        assert.equal(renders, 0, 'navigation uses hashchange and does not duplicate rendering');
        if (chevron || previous === 'home/dashboard') assert.deepEqual([...context.openG], ['home']);
      }
    }
  }
});
