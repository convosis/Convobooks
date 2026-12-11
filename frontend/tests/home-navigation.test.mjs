import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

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
    assert.match(app, /if \(hasSub && togG\) \{/);
  }
});
