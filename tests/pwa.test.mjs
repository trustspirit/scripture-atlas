import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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
