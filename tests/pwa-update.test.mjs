// js/pwa.js, run in a bare context with a fake service worker: a deploy reaches the reader without a tap where
// nothing is lost by it (owner 2026-12-20: "배포되면 자동으로 새로운 데이터를"). A release waiting when the app
// has just opened (nothing touched yet), or while it is in the background, is applied at once (the page reloads;
// where the reader is lives in the URL). While the reader is using it nothing is shown (owner 2026-12-20: no bar):
// the release is applied the moment the app goes to the background.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../js/pwa.js', import.meta.url), 'utf8');

function fakeEl() {
  const el = {
    children: [], style: {}, attrs: {}, listeners: {}, textContent: '', className: '', disabled: false,
    get firstChild() { return el.children[0] || null; },
    setAttribute(k, v) { el.attrs[k] = v; },
    append(...c) { el.children.push(...c); },
    prepend(...c) { el.children.unshift(...c); },
    after() {},
    replaceChildren(...c) { el.children = c; },
    addEventListener(t, fn) { (el.listeners[t] ||= []).push(fn); },
    getBoundingClientRect: () => ({ width: 0, left: 0, right: 0 }),
  };
  return el;
}

/** pwa.js loaded with `controller` (a release already controls the page) and the document `visibility`. */
async function boot({ controller = true, waiting = false, visibility = 'visible', framed = false } = {}) {
  const posted = [];
  const worker = () => ({ state: 'installing', listeners: {}, postMessage(m) { posted.push(JSON.parse(JSON.stringify(m))); }, addEventListener(t, fn) { this.listeners[t] = fn; } });
  const reg = { waiting: waiting ? worker() : null, installing: null, listeners: {}, addEventListener(t, fn) { this.listeners[t] = fn; }, update: async () => {} };
  const swListeners = {};
  const docListeners = {};
  const winListeners = {};
  const timers = [];
  let reloads = 0;
  let registered = 0;
  const body = fakeEl();
  const document = {
    readyState: 'complete', visibilityState: visibility, body, documentElement: fakeEl(),
    getElementById: () => null, createElement: () => fakeEl(),
    addEventListener(t, fn) { (docListeners[t] ||= []).push(fn); },
  };
  const ctx = vm.createContext({
    document,
    navigator: { serviceWorker: { controller: controller ? {} : null, register: async () => { registered++; return reg; }, addEventListener(t, fn) { (swListeners[t] ||= []).push(fn); } } },
    location: { protocol: 'https:', hostname: 'example.org', search: '', reload() { reloads++; } },
    addEventListener(t, fn) { (winListeners[t] ||= []).push(fn); },
    matchMedia: () => ({ matches: false }), innerWidth: 1400, getComputedStyle: () => ({ display: 'block' }),
    MutationObserver: class { observe() {} }, requestAnimationFrame: (fn) => fn(), setTimeout: (fn, ms) => { timers.push({ fn, ms }); },
    URLSearchParams, console,
  });
  ctx.window = ctx;
  ctx.parent = framed ? {} : ctx;
  vm.runInContext(src, ctx);
  await new Promise(r => setImmediate(r));
  const fire = (map, t) => (map[t] || []).forEach(fn => fn({ type: t }));
  return {
    posted, reg, body, timers,
    get reloads() { return reloads; },
    get registered() { return registered; },
    barShown: () => body.children.length > 0 && body.children[0].children.length > 0,
    /** A new release finishes installing now. */
    deploy() { const w = worker(); reg.installing = w; reg.listeners.updatefound(); w.state = 'installed'; reg.waiting = w; w.listeners.statechange(); },
    touch() { fire(winListeners, 'pointerdown'); },
    hide() { document.visibilityState = 'hidden'; fire(docListeners, 'visibilitychange'); },
    show() { document.visibilityState = 'visible'; fire(docListeners, 'visibilitychange'); },
    takeover() { fire(swListeners, 'controllerchange'); },
  };
}

const SKIP = { type: 'SKIP_WAITING' };

test('a release waiting when the app has just opened is applied at once, with no bar', async () => {
  const app = await boot({ waiting: true });
  assert.deepEqual(app.posted, [SKIP]);
  assert.equal(app.barShown(), false);
  app.takeover();
  assert.equal(app.reloads, 1);
  app.takeover();
  assert.equal(app.reloads, 1, 'one reload, however many ways ask');
});

test('a release arriving while the app is in use waits without a bar, and is applied when the app goes to the background', async () => {
  const app = await boot();
  app.touch();
  app.deploy();
  assert.deepEqual(app.posted, []);
  assert.equal(app.barShown(), false);
  app.hide();
  assert.deepEqual(app.posted, [SKIP]);
});

test('a release arriving while the app is in the background is applied at once', async () => {
  const app = await boot();
  app.touch();
  app.hide();
  app.deploy();
  assert.deepEqual(app.posted, [SKIP]);
});

test('a release found on coming back to the app, before a touch, is applied at once', async () => {
  const app = await boot();
  app.touch();
  app.hide();
  app.show(); // back: the reader has not touched anything since
  app.deploy();
  assert.deepEqual(app.posted, [SKIP]);
});

test('a first install (no release controls the page yet) applies nothing and shows no bar', async () => {
  const app = await boot({ controller: false, waiting: true });
  assert.deepEqual(app.posted, []);
  assert.equal(app.barShown(), false);
});

test('a release that never takes over still reloads once, as a fallback', async () => {
  const app = await boot({ waiting: true });
  const fallback = app.timers.find(t => t.ms >= 1000);
  assert.ok(fallback, 'a fallback timer');
  fallback.fn();
  assert.equal(app.reloads, 1);
});

// Owner 2026-12-24: in a Home Screen app of iOS, a site in a frame begins anew each time; the first release took over
// and reloaded the map while it was being used.
test('in a frame of another page it neither installs nor reloads, whatever is waiting', async () => {
  for (const state of [{ controller: false }, { controller: true, waiting: true }]) {
    const app = await boot({ ...state, framed: true });
    app.takeover();
    app.hide();
    app.show();
    app.timers.forEach(({ fn }) => fn());
    assert.deepEqual([app.registered, app.posted, app.reloads], [0, [], 0]);
  }
  assert.equal((await boot({ controller: false })).registered, 1);
});
