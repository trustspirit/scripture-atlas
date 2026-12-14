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
  const { DATA_FILES } = await import('../js/core/load.js');
  const html = read('index.html');
  // as="fetch" + crossorigin (anonymous) matches fetch()'s same-origin request, so the preload is reused
  const listed = [...html.matchAll(/<link rel="preload" href="([^"]+)" as="fetch" crossorigin>/g)].map(m => m[1]);
  assert.equal(new Set(listed).size, listed.length, 'no duplicates');
  assert.deepEqual([...listed].sort(), Object.values(DATA_FILES).flat().sort());
});
