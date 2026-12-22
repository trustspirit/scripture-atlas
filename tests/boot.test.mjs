// The page before (and without) the app: index.html's own notice, which must work when no module does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = (/<script data-boot>([\s\S]*?)<\/script>/.exec(html) || [])[1];

/** Runs the inline script over a stub page; returns the notice and what the page can send it. */
function page() {
  const node = (over = {}) => ({ textContent: '', hidden: true, on: {}, isConnected: true, className: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, f) { this.on[t] = f; }, ...over });
  const parts = { boot: node(), 'boot-msg': node({ textContent: '불러오는 중입니다' }), 'boot-retry': node() };
  const on = {};
  const timers = [];
  let reloads = 0;
  const win = { addEventListener: (t, f, c) => { on[t] = { f, c }; }, setTimeout: (f, ms) => { timers.push({ f, ms }); }, location: { reload() { reloads++; } } };
  new Function('window', 'document', 'addEventListener', 'setTimeout', 'location', script)(win, { getElementById: (id) => parts[id] || null }, win.addEventListener, win.setTimeout, win.location);
  return { parts, on, timers, reloads: () => reloads };
}

test('the page says what it is before any script has run, and without scripts at all', () => {
  assert.match(html, /<div id="boot"[^>]*>[\s\S]*경전 지도[\s\S]*불러오는 중/);
  assert.match(html, /<noscript>[\s\S]*자바스크립트[\s\S]*<\/noscript>/);
  assert.ok(script, 'the notice’s script is in the page itself, not in a file that may not come');
  assert.ok(html.indexOf('<script data-boot>') < html.indexOf('src="js/main.js"'), 'it listens before the app is asked for');
});

test('a module that does not come: the notice says so and offers to try again', () => {
  const p = page();
  assert.equal(p.on.error.c, true, 'a script’s error does not bubble: heard on the way down');
  p.on.error.f({ target: { tagName: 'IMG' } });
  assert.equal(p.parts['boot-retry'].hidden, true, 'a picture is not the app');
  p.on.error.f({ target: { tagName: 'SCRIPT', type: 'module' } });
  assert.match(p.parts['boot-msg'].textContent, /불러오지 못했습니다/);
  assert.equal(p.parts['boot-retry'].hidden, false);
  assert.equal(p.parts.boot.attrs.role, 'alert');
  p.parts['boot-retry'].on.click();
  assert.equal(p.reloads(), 1);
});

test('a module that comes broken (an error with no element) is a failure too; once the app is up nothing is said', () => {
  const p = page();
  p.on.error.f({ target: undefined, message: 'SyntaxError: no export' });
  assert.equal(p.parts['boot-retry'].hidden, false);
  const up = page();
  up.parts.boot.isConnected = false;
  up.on.error.f({ target: { tagName: 'SCRIPT', type: 'module' } });
  assert.equal(up.parts['boot-retry'].hidden, true);
});

test('a very slow start: the way to try again shows by itself', () => {
  const p = page();
  const slow = p.timers.find(t => t.ms >= 15000);
  slow.f();
  assert.equal(p.parts['boot-retry'].hidden, false);
  assert.match(p.parts['boot-msg'].textContent, /오래 걸리/);
});
