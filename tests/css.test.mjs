import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// The stylesheets are split per component and linked by index.html without a build step; the cascade
// depends on their order (css/frame.css says why).
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const ORDER = ['frame', 'topbar', 'map', 'list', 'cards', 'ruler', 'player', 'metrics', 'temple', 'person', 'schematic', 'sheet', 'guide', 'pwa'];
const linked = () => [...read('index.html').replace(/<!--[\s\S]*?-->/g, '')
  .matchAll(/<link rel="stylesheet" href="(css\/[^"]+)">/g)].map(m => m[1]);

test('index.html links every stylesheet in css/, once, in cascade order', () => {
  const files = readdirSync(new URL('../css/', import.meta.url)).filter(f => f.endsWith('.css'));
  assert.deepEqual(linked(), ORDER.map(f => `css/${f}.css`));
  assert.deepEqual([...files].sort(), ORDER.map(f => `${f}.css`).sort());
});

test('each stylesheet stays focused (about 500 lines at most) and its braces balance', () => {
  for (const f of ORDER) {
    const css = read(`css/${f}.css`);
    assert.ok(css.split('\n').length <= 500, `${f}.css is ${css.split('\n').length} lines`);
    const bare = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"]*"/g, '');
    assert.equal(bare.split('{').length, bare.split('}').length, `${f}.css braces`);
  }
});

test('the design tokens live in frame.css, the first stylesheet', () => {
  assert.match(read('css/frame.css'), /:root \{\s*--ink:/);
  for (const f of ORDER.slice(1)) assert.ok(!/^:root \{\s*--ink:/m.test(read(`css/${f}.css`)), `${f}.css redefines the tokens`);
});

test('phones: the sheet puts the panels back in flow after their own rules, then the ruler takes its place', () => {
  const sheet = read('css/sheet.css');
  const reset = sheet.indexOf('#index, #drawer, #ruler, #player { position: static;');
  const ruler = sheet.indexOf('#ruler { position: relative;');
  assert.ok(reset > 0 && ruler > reset);
  for (const f of ['list', 'cards', 'ruler', 'player']) assert.ok(ORDER.indexOf(f) < ORDER.indexOf('sheet'));
});

test('the phone update bar clears the fixed top bar, notch included (--sat)', () => {
  const PHONE = '@media (max-width: 600px), (max-height: 500px) and (pointer: coarse)';
  const block = (css) => css.slice(css.indexOf(PHONE));
  const topbar = block(read('css/topbar.css')).match(/#topbar \{[^}]*\bheight: calc\(50px \+ var\(--sat\)\)/);
  assert.ok(topbar, 'phone #topbar is 50px + --sat tall');
  const bar = block(read('css/pwa.css')).match(/\.update-bar \{ top: ([^;]+);/);
  assert.ok(bar, 'phone .update-bar sets its top');
  assert.match(bar[1], /var\(--sat\)/, 'the bar moves down with the safe-area inset');
  assert.equal(bar[1], 'calc(50px + var(--sat) + 10px)');
});
