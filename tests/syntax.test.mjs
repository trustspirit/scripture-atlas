import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// UI and map modules need a DOM/MapLibre and are not imported by other tests, so a syntax error there
// would only show up in the browser. `node --check` parses each file without running it.
const root = fileURLToPath(new URL('..', import.meta.url));
const files = ['js', 'js/core', 'js/map', 'js/ui'].flatMap(dir =>
  readdirSync(root + dir).filter(f => f.endsWith('.js')).map(f => `${dir}/${f}`));

test('every browser module parses', () => {
  assert.ok(files.some(f => f.startsWith('js/ui/')) && files.some(f => f.startsWith('js/map/')));
  const bad = files.filter(f => {
    try { execFileSync(process.execPath, ['--check', root + f], { stdio: 'pipe' }); return false; } catch (e) {
      console.error(`${f}:\n${e.stderr}`);
      return true;
    }
  });
  assert.deepEqual(bad, []);
});
