// node scripts/build-sw.mjs → first rewrites data/core.json from the data files (scripts/lib/core-data.mjs),
// then the generated block at the top of sw.js (cache version + precache list) from index.html and the
// files it names. Run it after changing any precached file; the site has no
// build step, so sw.js is committed with the result (tests/pwa.test.mjs fails while it is out of date).
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { precacheList, precacheVersion, precacheRevisions } from './lib/precache.mjs';
import { writeCore } from './lib/core-data.mjs';
import { withPrecache } from './lib/site-html.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
console.log(writeCore(root) ? 'data/core.json: rewritten' : 'data/core.json already current');
const list = precacheList(root);
const version = precacheVersion(root, list);
const file = join(root, 'sw.js');
const src = readFileSync(file, 'utf8');
const next = withPrecache(src, { version, revisions: precacheRevisions(root, list.local), remote: list.remote });
if (next === src) console.log(`sw.js already current (${version})`);
else { writeFileSync(file, next); console.log(`sw.js: version ${version}, ${list.local.length} local + ${list.remote.length} remote files`); }
