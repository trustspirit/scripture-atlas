import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// Replays the release-mixing failure from the Task 30 review against the real sw.js, in a simulated
// Cache Storage: v2 is installed, v3 is deployed, and one module fails to download for a while. Every
// response the page gets must come from one release, and v3 must arrive whole or not at all.
const root = fileURLToPath(new URL('..', import.meta.url));
const SRC = readFileSync(root + 'sw.js', 'utf8');
const SCOPE = 'https://example.org/scripture-atlas/';

class FakeResponse {
  constructor(body, { status = 200, type = 'basic' } = {}) { Object.assign(this, { body, status, type, ok: status >= 200 && status < 300 }); }
  clone() { return new FakeResponse(this.body, this); }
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
  const server = { release: 'v2', failing: new Set() };
  const fetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    const path = url.startsWith(SCOPE) ? url.slice(SCOPE.length) || './' : url;
    if (server.failing.has(path)) throw new TypeError('Failed to fetch');
    return new FakeResponse(`${server.release}:${path}`, { type: url.startsWith(SCOPE) ? 'basic' : 'cors' });
  };
  const store = new Map();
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
    async match(req, { cacheName } = {}) {
      const names = cacheName ? [cacheName] : [...store.keys()];
      for (const n of names) { const c = store.get(n); const r = c && await c.match(req); if (r) return r; }
      return undefined;
    },
  };
  return { server, fetch, caches, store };
}

/** Boot sw.js with a given VERSION in the world; returns helpers to drive its events. */
function boot(world, version) {
  const listeners = {};
  const self = {
    addEventListener: (t, fn) => { listeners[t] = fn; },
    registration: { scope: SCOPE },
    clients: { claim: async () => {} },
    skipWaiting() {},
  };
  const src = SRC.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
  const ctx = vm.createContext({ self, URL, URLSearchParams, Request: FakeRequest, caches: world.caches, fetch: world.fetch, console });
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
  for (const { url } of await shell.keys()) assert.match((await shell.match(url)).body, /^v2:/, url);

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
