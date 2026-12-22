// MapLibre is served with the site (vendor/maplibre-gl/), not from a CDN: the app, and a new release's install, need no
// other server than the one the page came from.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { headTags, precacheList } from '../scripts/lib/precache.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
const VERSION = '5.24.1';
// of the files in the npm package maplibre-gl@5.24.1 (npm pack checks the package itself): they are kept as published
const SHA256 = {
  'maplibre-gl.js': 'a9c9e2aa36d4d5b63b131f27c1272f1a28883eeecc0eddd1e0dbfae4033bc7c9',
  'maplibre-gl.css': 'ab1e70d59ec40465bae7e7030da2f3ccf28133fd502e62bd598eefbadfd7a732',
};

test('the page loads no script or stylesheet from another server', () => {
  const outside = headTags(read('index.html').toString()).map(t => t.attrs.href || t.attrs.src).filter(u => /^(https?:)?\/\//.test(u || ''));
  assert.deepEqual(outside, []);
  assert.deepEqual(precacheList(new URL('..', import.meta.url).pathname).remote, []);
});

test('the library is the published one, unchanged, with its licence', () => {
  for (const [f, sum] of Object.entries(SHA256)) assert.equal(createHash('sha256').update(read(`vendor/maplibre-gl/${f}`)).digest('hex'), sum, f);
  assert.match(read('vendor/maplibre-gl/LICENSE.txt').toString(), /MapLibre contributors/);
  assert.ok(read('vendor/maplibre-gl/maplibre-gl.js').toString('utf8', 0, 300).includes(`/v${VERSION}/`));
  assert.ok(read('README.md').toString().includes(`[MapLibre GL JS](https://maplibre.org) ${VERSION}`), 'README names the version in use');
});

test('it is loaded before the app and works offline', () => {
  const html = read('index.html').toString();
  assert.ok(html.includes('<script defer src="vendor/maplibre-gl/maplibre-gl.js"></script>'));
  assert.ok(html.indexOf('vendor/maplibre-gl/maplibre-gl.js') < html.indexOf('src="js/main.js"'));
  const { local } = precacheList(new URL('..', import.meta.url).pathname);
  for (const f of Object.keys(SHA256)) assert.ok(local.includes(`vendor/maplibre-gl/${f}`), f);
});
