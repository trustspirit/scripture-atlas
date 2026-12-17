import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// UI and map modules need a DOM/MapLibre and are not imported by other tests, so a syntax error there
// would only show up in the browser. `node --check` parses each file without running it.
const root = fileURLToPath(new URL('..', import.meta.url));
// every .js under js/, folders included (js/ui/schematic/)
const walk = (dir) => readdirSync(root + dir).flatMap(f => {
  const p = `${dir}/${f}`;
  return statSync(root + p).isDirectory() ? walk(p) : f.endsWith('.js') ? [p] : [];
});
const files = walk('js');

test('every browser module parses', () => {
  assert.ok(files.some(f => f.startsWith('js/ui/')) && files.some(f => f.startsWith('js/map/')));
  assert.ok(files.includes('js/ui/schematic/plate.js'), 'modules in subfolders are checked too');
  const bad = files.filter(f => {
    try { execFileSync(process.execPath, ['--check', root + f], { stdio: 'pipe' }); return false; } catch (e) {
      console.error(`${f}:\n${e.stderr}`);
      return true;
    }
  });
  assert.deepEqual(bad, []);
});
