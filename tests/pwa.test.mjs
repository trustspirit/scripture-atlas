import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import { precacheList, precacheVersion } from '../scripts/lib/precache.mjs';

// Installable PWA: manifest.webmanifest, its icons and screenshots, and the head tags that point at them.
const root = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');

/** [width, height] from a PNG's IHDR chunk. */
function pngSize(f) {
  const b = readFileSync(root + f);
  assert.equal(b.subarray(1, 4).toString('latin1'), 'PNG', `${f} is a PNG`);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test('manifest is valid JSON with the install fields, scoped to the site sub-path', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.name, '경전 지도 · Scripture Atlas');
  assert.equal(m.short_name, '경전 지도');
  assert.equal(m.lang, 'ko');
  // relative, so it works under /scripture-atlas/ on GitHub Pages and at any local path
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  assert.equal(m.display, 'standalone');
  assert.deepEqual(m.categories, ['education', 'books']);
  assert.match(m.description, /[가-힣]/);
  // d1 plate paper, the same token as css/style.css --paper
  const paper = read('css/style.css').match(/--paper:\s*(#[0-9A-Fa-f]{6})/)[1];
  assert.equal(m.background_color, paper);
  assert.equal(m.theme_color, paper);
});

test('manifest icons exist at their stated sizes, with an any and a maskable 512', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  for (const i of m.icons) {
    assert.ok(existsSync(root + i.src), i.src);
    if (i.type === 'image/png') assert.equal(pngSize(i.src).join('x'), i.sizes, i.src);
  }
  const png = (purpose, size) => m.icons.some(i => i.type === 'image/png' && i.purpose === purpose && i.sizes === size);
  assert.ok(png('any', '192x192') && png('any', '512x512') && png('maskable', '512x512'));
});

test('manifest screenshots exist at their stated sizes, one wide and one narrow', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.deepEqual(m.screenshots.map(s => s.form_factor).sort(), ['narrow', 'wide']);
  for (const s of m.screenshots) {
    assert.equal(pngSize(s.src).join('x'), s.sizes, s.src);
    assert.ok(s.label, `${s.src} has a label`);
  }
});

test('index.html links the manifest, icons and apple meta with relative paths', () => {
  const html = read('index.html');
  const href = (rel) => [...html.matchAll(new RegExp(`<link rel="${rel}" href="([^"]+)"`, 'g'))].map(x => x[1]);
  assert.deepEqual(href('manifest'), ['manifest.webmanifest']);
  for (const f of [...href('icon'), ...href('apple-touch-icon')]) {
    assert.ok(!f.startsWith('/') && existsSync(root + f), f);
  }
  assert.equal(pngSize(href('apple-touch-icon')[0]).join('x'), '180x180');
  assert.ok(href('icon').some(f => f.endsWith('.svg')) && href('icon').some(f => f.endsWith('.png') && pngSize(f).join('x') === '32x32'));
  for (const name of ['theme-color', 'apple-mobile-web-app-capable', 'apple-mobile-web-app-status-bar-style', 'apple-mobile-web-app-title']) {
    assert.match(html, new RegExp(`<meta name="${name}" content="[^"]+">`), name);
  }
});

// ---------- service worker ----------

/** Run sw.js in a bare context and hand back its constants and routing helpers. */
function loadSw() {
  const listeners = {};
  const self = { addEventListener: (t, fn) => { listeners[t] = fn; }, registration: { scope: 'https://example.org/scripture-atlas/' } };
  const ctx = vm.createContext({ self, URL, Request: class {}, caches: {}, fetch() {} });
  const sw = vm.runInContext(`${read('sw.js')}\n;({ VERSION, PRECACHE, PRECACHE_REMOTE, route, shellKey })`, ctx);
  return { ...sw, listeners };
}

test('sw.js parses and handles install, activate, fetch and the update message', () => {
  execFileSync(process.execPath, ['--check', root + 'sw.js'], { stdio: 'pipe' });
  const { listeners } = loadSw();
  assert.deepEqual(Object.keys(listeners).sort(), ['activate', 'fetch', 'install', 'message']);
});

test('sw.js precache list is current with index.html (run node scripts/build-sw.mjs)', () => {
  const sw = loadSw();
  const list = precacheList(root);
  assert.deepEqual([...sw.PRECACHE], list.local, 'precache list is stale: run node scripts/build-sw.mjs');
  assert.deepEqual([...sw.PRECACHE_REMOTE], list.remote);
  // the cache name changes whenever any precached file does, so a release always installs fresh
  assert.equal(sw.VERSION, precacheVersion(root, list), 'cache version is stale: run node scripts/build-sw.mjs');
});

test('sw.js precaches the page, its modulepreload and data preload lists, icons and manifest, all existing', () => {
  const { PRECACHE, PRECACHE_REMOTE } = loadSw();
  const html = read('index.html');
  const listed = (re) => [...html.matchAll(re)].map(m => m[1]);
  const must = [
    './', 'js/main.js', 'css/style.css', 'manifest.webmanifest',
    ...listed(/<link rel="modulepreload" href="([^"]+)">/g),
    ...listed(/<link rel="preload" href="([^"]+)" as="fetch" crossorigin>/g),
    ...JSON.parse(read('manifest.webmanifest')).icons.map(i => i.src),
    ...listed(/<link rel="(?:icon|apple-touch-icon)" href="([^"]+)"/g),
  ];
  for (const f of must) assert.ok(PRECACHE.includes(f), `${f} precached`);
  assert.equal(new Set(PRECACHE).size, PRECACHE.length, 'no duplicates');
  for (const f of PRECACHE) assert.ok(f === './' || existsSync(root + f), `${f} exists`);
  // the app cannot open without MapLibre: its pinned script and stylesheet are precached too
  const maplibre = listed(/"(https:\/\/unpkg\.com\/maplibre-gl@[^"]+)"/g);
  assert.equal(maplibre.length, 2);
  assert.deepEqual([...PRECACHE_REMOTE].sort(), maplibre.sort());
});

test('sw.js routes: shell and data in scope, fonts and photos cached, map tiles and YouTube left alone', () => {
  const { route, shellKey } = loadSw();
  const scope = 'https://example.org/scripture-atlas/';
  assert.equal(route(scope, scope), 'shell');
  assert.equal(route(scope + 'data/places/levant.json', scope), 'shell');
  assert.equal(route('https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl.js', scope), 'lib');
  assert.equal(route('https://unpkg.com/maplibre-gl@9.9.9/dist/maplibre-gl.js', scope), null, 'only the pinned build');
  assert.equal(route('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard-dynamic-subset.min.css', scope), 'font');
  assert.equal(route('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/woff2-dynamic-subset/Pretendard-Bold.subset.12.woff2', scope), 'font');
  assert.equal(route('https://commons.wikimedia.org/wiki/Special:FilePath/Jerusalem.jpg?width=880', scope), 'photo');
  assert.equal(route('https://upload.wikimedia.org/wikipedia/commons/thumb/9/99/x.jpg/330px-x.jpg', scope), 'photo');
  for (const u of [
    'https://tiles.openfreemap.org/planet',
    'https://tiles.openfreemap.org/planet/20251210_001001_pt/5/18/12.pbf',
    'https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf',
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/5/12/18',
    'https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/5/12/18',
    'https://www.youtube-nocookie.com/embed/abc',
    'https://i.ytimg.com/vi/abc/hqdefault.jpg',
    'https://example.org/other-site/',
  ]) assert.equal(route(u, scope), null, u);
  // deep links (#place=, #journey=, #view=schematic) never reach the worker: every navigation to the
  // page, with or without a query, is answered with the cached page
  const nav = (url) => ({ url, mode: 'navigate' });
  assert.equal(shellKey(nav(scope), scope), scope);
  assert.equal(shellKey(nav(scope + 'index.html'), scope), scope);
  assert.equal(shellKey(nav(scope + '?utm_source=x'), scope), scope);
  assert.equal(shellKey({ url: scope + 'data/hymns.json', mode: 'cors' }, scope), scope + 'data/hymns.json');
});

// ---------- link previews ----------

test('index.html has Open Graph and Twitter card tags pointing at a 1200×630 og.png', () => {
  const html = read('index.html');
  const meta = (attr, key) => {
    const m = html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]+)">`));
    assert.ok(m, `${key} present`);
    return m[1];
  };
  const SITE = 'https://trustspirit.github.io/scripture-atlas/';
  assert.equal(meta('property', 'og:url'), SITE);
  assert.equal(meta('property', 'og:type'), 'website');
  assert.equal(meta('property', 'og:locale'), 'ko_KR');
  assert.ok(meta('property', 'og:title') && meta('property', 'og:description'));
  assert.equal(meta('property', 'og:image'), `${SITE}og.png`);
  assert.equal(meta('name', 'twitter:card'), 'summary_large_image');
  assert.equal(meta('name', 'twitter:image'), `${SITE}og.png`);
  assert.deepEqual(pngSize('og.png'), [1200, 630]);
  assert.equal(`${meta('property', 'og:image:width')}x${meta('property', 'og:image:height')}`, '1200x630');
});
