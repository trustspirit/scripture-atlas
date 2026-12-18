import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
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

// Fix-wave re-review: two trailing comments run together on one line (`code(); // one // two`) read as one
// sentence; each comment goes on the line it is about.
test('no line carries two trailing comments run together', () => {
  const twice = /\/\/ [^\n]*?[^:/]\/\/ /; // a second `// ` after one (URLs' `://` aside)
  const bad = files.flatMap(f => readFileSync(root + f, 'utf8').split('\n')
    .map((line, i) => (twice.test(line) ? `${f}:${i + 1}` : null)).filter(Boolean));
  assert.deepEqual(bad, []);
});
