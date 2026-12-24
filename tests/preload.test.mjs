import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

// index.html lists every module main.js reaches through static imports as <link rel="modulepreload">,
// so the browser fetches them all in parallel instead of one import level at a time (6 levels deep).
// This keeps that list in step with the code: a module added or dropped must be added or dropped there.
const root = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');

function staticGraph(entry) {
  const seen = new Set();
  const walk = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    const src = read(f);
    for (const m of src.matchAll(/^\s*(?:import|export)\s[^'";]*?from\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]/gm)) {
      walk(posix.normalize(posix.join(posix.dirname(f), m[1] || m[2])));
    }
  };
  walk(entry);
  return seen;
}

test('index.html modulepreloads exactly the static module graph of js/main.js', () => {
  const html = read('index.html');
  const listed = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m => m[1]);
  assert.equal(new Set(listed).size, listed.length, 'no duplicates');
  const graph = [...staticGraph('js/main.js')].filter(f => f !== 'js/main.js');
  assert.deepEqual([...listed].sort(), graph.sort());
  // the entry itself still loads through <script type="module">
  assert.match(html, /<script type="module" src="js\/main.js"><\/script>/);
});

test('index.html preloads exactly the data files boot() fetches', async () => {
  const { BOOT_FILES } = await import('../js/core/load.js');
  const html = read('index.html');
  // as="fetch" + crossorigin (anonymous) matches fetch()'s same-origin request, so the preload is reused
  const listed = [...html.matchAll(/<link rel="preload" href="([^"]+)" as="fetch" crossorigin>/g)].map(m => m[1]);
  assert.equal(new Set(listed).size, listed.length, 'no duplicates');
  assert.deepEqual([...listed].sort(), [...BOOT_FILES].sort());
});

test('the F2 / F3 / F4 / F5 views load on first use: not modulepreloaded, but precached for offline (review I2)', async () => {
  const { moduleGraph } = await import('../scripts/lib/precache.mjs');
  const { all, dynamicOnly } = moduleGraph(root);
  const lazy = ['js/core/metrics.js', 'js/ui/profile.js', 'js/ui/temple.js', 'js/map/temples.js', 'js/ui/person.js', 'js/ui/browse/person.js', 'js/map/person.js', 'js/core/closeup.js', 'js/core/timeline.js', 'js/ui/guide.js'];
  assert.deepEqual([...dynamicOnly].sort(), [...lazy].sort());
  const html = read('index.html');
  const listed = new Set([...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m => m[1]));
  for (const f of lazy) assert.ok(!listed.has(f), `${f} is not preloaded`);
  // every module the app can reach, either way, is in the service worker's precache
  const sw = read('sw.js');
  const precache = Object.keys(JSON.parse(sw.match(/const REVISIONS = (\{[\s\S]*?\n\});/)[1].replace(/'/g, '"')));
  for (const f of all) assert.ok(precache.includes(f), `${f} precached`);
  assert.equal(all.length, staticGraph('js/main.js').size + lazy.length);
});
