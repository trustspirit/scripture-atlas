import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Replays the release-mixing failure from the Task 30 review against the real sw.js, in a simulated
// Cache Storage: v2 is installed, v3 is deployed, and one module fails to download for a while. Every
// response the page gets must come from one release, and v3 must arrive whole or not at all.
const root = fileURLToPath(new URL('..', import.meta.url));
const SRC = readFileSync(root + 'sw.js', 'utf8');
const SCOPE = 'https://example.org/scripture-atlas/';

class FakeResponse {
  constructor(body, { status = 200, type = 'basic' } = {}) { if (body instanceof ArrayBuffer) body = new TextDecoder().decode(body); Object.assign(this, { body, status, type, ok: status >= 200 && status < 300 }); }
  clone() { return new FakeResponse(this.body, this); }
  async arrayBuffer() { return new TextEncoder().encode(this.body).buffer; }
  async json() { return JSON.parse(this.body); }
}
class FakeRequest {
  constructor(input, init = {}) {
    this.url = String(input instanceof FakeRequest ? input.url : input);
    this.mode = init.mode || 'cors';
    this.method = 'GET';
  }
}

/** A server whose files can be swapped (deploy) or made to fail (flaky network). */
function makeWorld() {
  const server = { release: 'v2', failing: new Set(), body: null, asked: [] };
  const fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    const path = url.startsWith(SCOPE) ? url.slice(SCOPE.length) || './' : url;
    server.asked.push(path);
    if (world.gate) await world.gate();
    if (server.failing.has(path)) throw new TypeError('Failed to fetch');
    return new FakeResponse(server.body ? server.body(path) : `${server.release}:${path}`, { type: url.startsWith(SCOPE) ? 'basic' : 'cors' });
  };
  const store = new Map();
  const world = { gate: null };
  class FakeCache {
    constructor() { this.m = new Map(); }
    async match(req) { const r = this.m.get(typeof req === 'string' ? req : req.url); return r ? r.clone() : undefined; }
    async put(req, res) { this.m.set(typeof req === 'string' ? req : req.url, res); }
    async addAll(reqs) {
      const got = await Promise.all(reqs.map(async r => [r.url, await fetch(r)]));
      for (const [, res] of got) if (!res.ok) throw new TypeError('bad response');
      for (const [u, res] of got) this.m.set(u, res);
    }
    async keys() { return [...this.m.keys()].map(url => ({ url })); }
    async delete(req) { return this.m.delete(typeof req === 'string' ? req : req.url); }
  }
  const caches = {
    async open(n) { if (!store.has(n)) store.set(n, new FakeCache()); return store.get(n); },
    async keys() { return [...store.keys()]; },
    async delete(n) { return store.delete(n); },
    async has(n) { return store.has(n); },
    async match(req, { cacheName } = {}) {
      const names = cacheName ? [cacheName] : [...store.keys()];
      for (const n of names) { const c = store.get(n); const r = c && await c.match(req); if (r) return r; }
      return undefined;
    },
  };
  world.fetch = fetch;
  return Object.assign(world, { server, caches, store });
}

/** Boot sw.js with a given VERSION in the world; returns helpers to drive its events. */
function boot(world, version, revisions = null) {
  const listeners = {};
  const self = {
    addEventListener: (t, fn) => { listeners[t] = fn; },
    registration: { scope: SCOPE },
    clients: { claim: async () => {} },
    skipWaiting() {},
  };
  let src = SRC.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
  if (!revisions) {
    // the files of the list, as this server has them now
    const list = [...SRC.match(/const REVISIONS = \{([\s\S]*?)\n\};/)[1].matchAll(/'([^']+)': '/g)].map(m => m[1]);
    revisions = Object.fromEntries(list.map(p => [p, rev(`${world.server.release}:${p}`)]));
  }
  if (revisions) src = src.replace(/const REVISIONS = \{[\s\S]*?\n\};/, `const REVISIONS = ${JSON.stringify(revisions)};`);
  const ctx = vm.createContext({ self, URL, URLSearchParams, Request: FakeRequest, caches: world.caches, fetch: world.fetch, console, crypto: globalThis.crypto, Response: FakeResponse, TextEncoder });
  const { PRECACHE, PRECACHE_REMOTE } = vm.runInContext(`${src}\n;({ PRECACHE, PRECACHE_REMOTE })`, ctx);
  const lifecycle = async (type) => {
    let p = Promise.resolve();
    listeners[type]({ waitUntil(x) { p = x; } });
    return p;
  };
  /** One page load: every precached file requested; returns the bodies served (or 'ERR'). */
  const load = async () => {
    const out = {};
    const pending = [];
    const urls = [...PRECACHE.map(p => new URL(p, SCOPE).href), ...PRECACHE_REMOTE];
    await Promise.all(urls.map(async (url) => {
      let responded = null;
      const req = new FakeRequest(url, { mode: url === SCOPE ? 'navigate' : 'cors' });
      listeners.fetch({ request: req, respondWith(p) { responded = p; }, waitUntil(p) { pending.push(p); } });
      const key = url.startsWith(SCOPE) ? url.slice(SCOPE.length) || './' : url;
      try { out[key] = responded ? (await responded).body : (await world.fetch(req)).body; } catch { out[key] = 'ERR'; }
    }));
    await Promise.allSettled(pending);
    return out;
  };
  return { install: () => lifecycle('install'), activate: () => lifecycle('activate'), load, PRECACHE };
}

const releasesIn = (bodies) => new Set(Object.values(bodies).map(b => b.split(':')[0]));

test('a deploy plus a flaky download never mixes releases in what the page gets', async () => {
  const world = makeWorld();
  const v2 = boot(world, 'v2');
  await v2.install();
  await v2.activate();
  assert.deepEqual([...releasesIn(await v2.load())], ['v2']);

  // v3 is deployed; js/ui/dom.js fails to download (the review's scenario)
  world.server.release = 'v3';
  world.server.failing.add('js/ui/dom.js');
  for (let i = 0; i < 3; i++) assert.deepEqual([...releasesIn(await v2.load())], ['v2'], `load ${i + 1} is still all v2`);
  // the release cache was never written behind the page's back
  const shell = world.store.get('sa-shell-v2');
  for (const { url } of await shell.keys()) if (!url.endsWith('/__revisions')) assert.match((await shell.match(url)).body, /^v2:/, url);

  // the new worker cannot install while a file is missing: all or nothing, no partial cache left over
  const v3 = boot(world, 'v3');
  await assert.rejects(v3.install());
  assert.ok(!world.store.has('sa-shell-v3'));
  assert.deepEqual([...releasesIn(await v2.load())], ['v2']);

  // once the network recovers it installs whole; the page keeps v2 until the update is accepted
  world.server.failing.clear();
  await v3.install();
  assert.deepEqual([...releasesIn(await v2.load())], ['v2']);
  await v3.activate();
  const after = await v3.load();
  assert.deepEqual([...releasesIn(after)], ['v3']);
  assert.ok(!Object.values(after).includes('ERR'));
  assert.ok(!world.store.has('sa-shell-v2'), 'the old release cache is removed on activate');
});

test('offline after install: every precached file is served from the release cache', async () => {
  const world = makeWorld();
  const sw = boot(world, 'v2');
  await sw.install();
  await sw.activate();
  for (const p of sw.PRECACHE) world.server.failing.add(p);
  world.server.failing.add('./');
  const bodies = await sw.load();
  assert.ok(!Object.values(bodies).includes('ERR'));
  assert.deepEqual([...releasesIn(bodies)], ['v2']);
});

// ---------- only what changed is downloaded ----------
const rev = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
/** A server holding `files` ({path: text}) and the revisions its release names. */
function release(world, files) {
  world.server.body = (path) => files[path];
  world.server.asked = [];
  return Object.fromEntries(Object.entries(files).map(([f, text]) => [f, rev(text)]));
}
const FILES = { './': 'page', 'js/main.js': 'main 1', 'data/core.json': 'core 1', 'css/frame.css': 'frame' };
const served = async (sw) => sw.load();

test('a new release downloads only the files that changed, and serves all of its own', async () => {
  const world = makeWorld();
  const a = boot(world, 'a', release(world, FILES));
  await a.install();
  await a.activate();
  assert.equal(world.server.asked.length, 4, 'the first install: everything');

  const files = { ...FILES, 'data/core.json': 'core 2', 'js/new.js': 'new' };
  const b = boot(world, 'b', release(world, files));
  await b.install();
  assert.deepEqual(world.server.asked.sort(), ['data/core.json', 'js/new.js']);
  assert.deepEqual(await served(a), FILES, 'the release in use is untouched while the next one waits');
  await b.activate();
  assert.deepEqual(await served(b), files);
  assert.deepEqual([...world.store.keys()], ['sa-shell-b'], 'the old release is gone');
});

test('a file that is not the one the release names: asked for past the CDN; still wrong, nothing is installed', async () => {
  const world = makeWorld();
  const a = boot(world, 'a', release(world, FILES));
  await a.install();
  await a.activate();
  // B changes two modules; the CDN still hands out one of the old ones
  const files = { ...FILES, 'js/main.js': 'main 2', 'data/core.json': 'core 2' };
  const revs = release(world, files);
  world.server.body = (path) => (path === 'js/main.js' ? 'main 1' : path === `js/main.js?r=${revs['js/main.js']}` ? 'main 1' : files[path]);
  const b = boot(world, 'b', revs);
  await assert.rejects(b.install(), 'a mix of two releases may not start at all');
  assert.deepEqual([...world.store.keys()], ['sa-shell-a']);
  assert.deepEqual(await served(a), FILES, 'the release in use goes on');
  // asked for by its revision it is the new one: installed
  world.server.body = (path) => (path === 'js/main.js' ? 'main 1' : path.startsWith('js/main.js?r=') ? 'main 2' : files[path]);
  await b.install();
  await b.activate();
  assert.deepEqual(await served(b), files);
});

test('a waiting release taking over while the next one installs: the next is not left without its files', async () => {
  const world = makeWorld();
  const a = boot(world, 'a', release(world, FILES));
  await a.install();
  await a.activate();
  const b = boot(world, 'b', release(world, { ...FILES, 'js/main.js': 'main 2' }));
  await b.install();
  const c = boot(world, 'c', release(world, { ...FILES, 'js/main.js': 'main 3' }));
  const fetch = world.fetch;
  let took = false;
  world.gate = async () => { if (!took) { took = true; await b.activate(); } };
  await assert.rejects(c.install(), 'its cache was cleared under it: it fails, and is tried again');
  world.gate = null;
  await c.install();
  await c.activate();
  assert.equal((await served(c))['js/main.js'], 'main 3');
  void fetch;
});

test('over a release from before revisions, or with a download that fails: everything, or nothing', async () => {
  const world = makeWorld();
  world.store.set('sa-shell-old', new (Object.getPrototypeOf(await world.caches.open('x')).constructor)());
  await world.caches.delete('x');
  const a = boot(world, 'a', release(world, FILES));
  await a.install();
  assert.equal(world.server.asked.length, 4);
  await a.activate();

  const b = boot(world, 'b', release(world, { ...FILES, 'data/core.json': 'core 2' }));
  world.server.failing.add('data/core.json');
  await assert.rejects(b.install());
  assert.deepEqual([...world.store.keys()], ['sa-shell-a'], 'no half release is left behind');
  assert.deepEqual(await served(a), FILES);
});
