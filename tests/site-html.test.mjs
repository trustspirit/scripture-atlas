// The page as it is deployed (scripts/lib/site-html.mjs): one stylesheet, the bundle's own chunks, no comments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { siteHtml, withPrecache } from '../scripts/lib/site-html.mjs';
import { headTags } from '../scripts/lib/precache.mjs';

const src = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const out = siteHtml(src, { css: 'css/site.css', chunks: ['js/chunk-A.js', 'js/chunk-B.js'] });
const tags = headTags(out);

test('one stylesheet in place of them all, before anything else the page loads', () => {
  assert.deepEqual(tags.filter(t => t.attrs.rel === 'stylesheet').map(t => t.attrs.href), ['css/site.css']);
  assert.ok(out.indexOf('css/site.css') < out.indexOf('modulepreload'));
  assert.ok(out.indexOf('css/site.css') < out.indexOf('maplibre-gl.js'));
});

test('the modules preloaded are the bundle’s, and the entry keeps its name', () => {
  assert.deepEqual(tags.filter(t => t.attrs.rel === 'modulepreload').map(t => t.attrs.href), ['js/chunk-A.js', 'js/chunk-B.js']);
  assert.ok(out.includes('<script type="module" src="js/main.js"></script>'));
});

test('everything else the page says is still there', () => {
  const rest = (html) => headTags(html).filter(t => !['stylesheet', 'modulepreload'].includes(t.attrs.rel)).map(t => JSON.stringify(t));
  assert.deepEqual(rest(out), rest(src));
  assert.ok(!out.includes('<!--'));
  for (const s of ['<script data-boot>', 'id="boot"', '<noscript>', 'og:image', '<title>경전 지도 Scripture Atlas</title>', 'aria-label="지도"']) assert.ok(out.includes(s), s);
  const script = (h) => /<script data-boot>([\s\S]*?)<\/script>/.exec(h)[1];
  assert.equal(script(out), script(src), 'the notice’s script is as tested (tests/boot.test.mjs)');
});

test('withPrecache writes a release’s list into sw.js, once', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const next = withPrecache(sw, { version: 'abc123abc123', revisions: { './': '1', 'js/main.js': '2' }, remote: [] });
  assert.match(next, /const VERSION = 'abc123abc123';/);
  assert.match(next, /'js\/main\.js': '2'/);
  assert.equal(next.split('// <precache>').length, 2);
  assert.ok(next.includes("self.addEventListener('install'"));
});
