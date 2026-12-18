import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  initialHealth, stepHealth, retryable, retryDelay, RETRY_DELAYS, BURST_MS, SERVER_AFTER, SETTLE_MS, TILE_NOTES,
} from '../js/core/tilehealth.js';

/** Runs events through the machine; returns the last state and every effect, in order. */
function run(events, s = initialHealth()) {
  const effects = [];
  for (const ev of events) { const r = stepHealth(s, ev); s = r.state; effects.push(...r.effects); }
  return { s, effects };
}
const err = { type: 'error' }, online = { type: 'checked', online: true }, offline = { type: 'checked', online: false };
const retry = { type: 'retry' }, settled = { type: 'settled' }, wake = { type: 'wake' };

test('retryable: network failures, timeouts, rate limits and 5xx; not refusals or aborts', () => {
  assert.equal(retryable({ status: 0, message: 'Failed to fetch' }), true);
  assert.equal(retryable(new TypeError('Load failed')), true); // Safari, no status
  for (const status of [408, 429, 500, 502, 503]) assert.equal(retryable({ status }), true, String(status));
  for (const status of [400, 401, 403, 404]) assert.equal(retryable({ status }), false, String(status));
  assert.equal(retryable(Object.assign(new Error('aborted'), { name: 'AbortError' })), false);
  assert.equal(retryable(null), false);
});

test('retryDelay backs off 1s, 3s, 10s, then holds at its cap', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(retryDelay), [1000, 3000, 10000, 30000, 30000, 30000]);
  assert.equal(retryDelay(-1), RETRY_DELAYS[0]);
});

test('one burst of tile errors is classified once, after BURST_MS', () => {
  const { s, effects } = run([err, err, err, err]);
  assert.equal(s.phase, 'checking');
  assert.deepEqual(effects, [{ after: BURST_MS, then: 'check' }]);
  assert.equal(s.note, null);
});

test('online: a failed tile is retried silently and no note is ever shown when the retry loads', () => {
  const steps = [err, online, retry];
  const { s, effects } = run(steps);
  assert.equal(s.note, null);
  assert.deepEqual(effects, [{ after: BURST_MS, then: 'check' }, { after: 1000, then: 'retry' }, { refresh: true }, { after: SETTLE_MS, then: 'settle' }]);
  const done = run([settled], s);
  assert.deepEqual(done.s, initialHealth());
  assert.deepEqual(done.effects, [{ cancel: true }]);
});

test('online but the tile server keeps failing: backoff, then the honest server note — never "offline"', () => {
  let s = run([err]).s;
  const delays = [];
  for (let round = 0; round < SERVER_AFTER + 2; round++) {
    const r = run([online], s); s = r.s;
    delays.push(r.effects[0].after);
    assert.notEqual(s.note, 'offline');
    assert.equal(s.note, round >= SERVER_AFTER ? 'server' : null, `round ${round}`);
    s = run([retry, err, settled], s).s; // the round fails again and is classified again
    assert.equal(s.phase, 'checking');
  }
  assert.deepEqual(delays, [1000, 3000, 10000, 30000, 30000]);
  // a round that loads clears the note
  s = run([online, retry, settled], s).s;
  assert.equal(s.note, null);
  assert.equal(s.phase, 'ok');
});

test('offline: the note says so, the probe repeats with backoff, and "online" retries at once', () => {
  let { s, effects } = run([err, offline]);
  assert.equal(s.note, 'offline');
  assert.equal(s.phase, 'offline');
  assert.deepEqual(effects.at(-1), { after: 1000, then: 'check' });
  // still offline at the next probes (asked for from 'offline' itself): 3s, then 10s
  let r = run([offline], s);
  assert.deepEqual(r.effects, [{ after: 3000, then: 'check' }]);
  r = run([offline], r.s);
  assert.deepEqual(r.effects, [{ after: 10000, then: 'check' }]);
  assert.equal(r.s.phase, 'offline');
  // the browser comes back: check now, retry at once, note stays until the tiles load
  ({ s, effects } = run([wake], s));
  assert.deepEqual(effects, [{ after: 0, then: 'check' }]);
  ({ s, effects } = run([online], s));
  assert.deepEqual(effects, [{ after: 0, then: 'retry' }]);
  assert.equal(s.note, 'offline');
  assert.equal(s.attempt, 0);
  ({ s } = run([retry, settled], s));
  assert.equal(s.note, null);
  assert.equal(s.phase, 'ok');
});

test('back online but the round still fails: "offline" goes, and the server waits for its rounds', () => {
  let { s } = run([err, offline, wake, online, retry, err, settled]);
  assert.equal(s.note, null);
  assert.equal(s.phase, 'checking');
  ({ s } = run([online], s));
  assert.equal(s.note, null); // one failed round online is not yet "the server"
});

test('wake is ignored unless something is waiting; stray events do nothing', () => {
  for (const ev of [wake, retry, settled, online]) assert.deepEqual(stepHealth(initialHealth(), ev).state, initialHealth());
  const loading = run([err, online, retry]).s;
  assert.deepEqual(stepHealth(loading, wake), { state: loading, effects: [] });
  assert.equal(stepHealth(loading, err).state.failed, true);
});

test('the notes say what they mean', () => {
  assert.match(TILE_NOTES.offline, /^오프라인/);
  assert.doesNotMatch(TILE_NOTES.server, /오프라인/);
});

// ---------- the map-side driver (js/map/tiles.js), against a fake map ----------

function fakeMap() {
  const on = {};
  let map;
  const calls = [];
  const sources = {
    ofm: { url: 'https://tiles.example/planet', setUrl(u) { calls.push(['setUrl', 'ofm', u]); } },
    hillshade: {},
    imagery: { type: 'raster' },
  };
  const layers = { relief: { source: 'imagery', visibility: 'visible' }, other: { source: 'ofm', visibility: 'visible' } };
  return map = {
    calls,
    on: (t, fn) => { (on[t] ||= []).push(fn); },
    off: (t, fn) => { on[t] = (on[t] || []).filter(f => f !== fn); },
    emit: (t, e) => { for (const fn of on[t] || []) fn(e); },
    getSource: (id) => sources[id],
    refreshTiles: (id, tiles) => calls.push(['refreshTiles', id, tiles]),
    getLayersOrder: () => Object.keys(layers),
    getLayer: (id) => layers[id],
    getLayoutProperty: (id) => layers[id].visibility,
    setLayoutProperty: (id, _k, v) => { layers[id].visibility = v; calls.push(['visibility', id, v]); },
    once: (t, fn) => { const w = (e) => { map.off(t, w); fn(e); }; map.on(t, w); },
  };
}
const tileLoaded = (sourceId, z, x, y) => ({ sourceId, dataType: 'source', tile: { state: 'loaded', tileID: { canonical: { z, x, y } } } });
const tileError = (sourceId, z, x, y) => ({ sourceId, error: { status: 0, message: 'Failed to fetch' }, tile: { tileID: { canonical: { z, x, y } } } });

async function withDriver(fn, { onLine = true, probe = async () => true } = {}) {
  mock.timers.enable({ apis: ['setTimeout'] });
  const g = globalThis;
  const saved = { navigator: Object.getOwnPropertyDescriptor(g, 'navigator'), document: g.document, add: g.addEventListener, remove: g.removeEventListener };
  const winListeners = {};
  Object.defineProperty(g, 'navigator', { value: { onLine }, configurable: true, writable: true });
  const docListeners = {};
  g.document = { visibilityState: 'visible', addEventListener: (t, f) => { (docListeners[t] ||= []).push(f); }, removeEventListener() {} };
  const setVisible = (on) => { g.document.visibilityState = on ? 'visible' : 'hidden'; for (const f of docListeners.visibilitychange || []) f(); };
  g.addEventListener = (t, f) => { (winListeners[t] ||= []).push(f); };
  g.removeEventListener = () => {};
  try {
    const { watchTiles } = await import('../js/map/tiles.js');
    const map = fakeMap();
    const notes = [];
    const stop = watchTiles(map, (k) => notes.push(k), { probe });
    const flush = async (ms) => { mock.timers.tick(ms); for (let i = 0; i < 5; i++) await Promise.resolve(); };
    await fn({ map, notes, flush, win: winListeners, setVisible });
    stop();
  } finally {
    mock.timers.reset();
    if (saved.navigator) Object.defineProperty(g, 'navigator', saved.navigator); else delete g.navigator;
    g.document = saved.document; g.addEventListener = saved.add; g.removeEventListener = saved.remove;
  }
}

test('driver: a burst of failed tiles costs one probe, then reloads just those tiles; no note', async () => {
  let probes = 0;
  await withDriver(async ({ map, notes, flush }) => {
    map.emit('error', tileError('ofm', 5, 17, 11));
    map.emit('error', tileError('ofm', 5, 18, 11));
    map.emit('error', tileError('hillshade', 5, 17, 11));
    await flush(BURST_MS);
    assert.equal(probes, 1);
    await flush(1000);
    assert.deepEqual(map.calls, [
      ['refreshTiles', 'ofm', [{ z: 5, x: 17, y: 11 }, { z: 5, x: 18, y: 11 }]],
      ['refreshTiles', 'hillshade', [{ z: 5, x: 17, y: 11 }]],
    ]);
    assert.deepEqual(notes, []);
  }, { probe: async () => { probes++; return true; } });
});

test('driver: a failed TileJSON is loaded again with setUrl; refusals and errors without a source are ignored', async () => {
  await withDriver(async ({ map, notes, flush }) => {
    map.emit('error', { sourceId: 'ofm', error: { status: 403 }, tile: { tileID: { canonical: { z: 1, x: 0, y: 0 } } } });
    map.emit('error', { error: { status: 0 } }); // a glyph, say: no source
    await flush(BURST_MS + 1000);
    assert.deepEqual(map.calls, []);
    map.emit('error', { sourceId: 'ofm', error: { status: 0, message: 'Load failed' } });
    await flush(BURST_MS);
    await flush(1000);
    assert.deepEqual(map.calls, [['setUrl', 'ofm', 'https://tiles.example/planet']]);
    assert.deepEqual(notes, []);
  });
});

test('driver: offline per navigator shows the note without probing; "online" reloads and the note goes on idle', async () => {
  let probes = 0;
  await withDriver(async ({ map, notes, flush, win }) => {
    map.emit('error', tileError('ofm', 5, 17, 11));
    await flush(BURST_MS);
    assert.deepEqual(notes, ['offline']);
    assert.equal(probes, 0);
    globalThis.navigator.onLine = true;
    for (const f of win.online) f();
    await flush(0);
    assert.equal(probes, 1);
    await flush(0);
    assert.deepEqual(map.calls[0], ['refreshTiles', 'ofm', [{ z: 5, x: 17, y: 11 }]]);
    assert.deepEqual(notes, ['offline']); // until the tiles load
    map.emit('data', tileLoaded('ofm', 5, 17, 11));
    assert.deepEqual(notes, ['offline', null]);
  }, { onLine: false, probe: async () => { probes++; return true; } });
});

test('driver: a round is judged by its own tiles — one failing again escalates, all loading clears', async () => {
  await withDriver(async ({ map, notes, flush }) => {
    const fail = () => map.emit('error', tileError('ofm', 5, 17, 11));
    fail();
    for (let round = 0; round < SERVER_AFTER; round++) {
      await flush(round === 0 ? BURST_MS : 0); // classified (the first after the burst, then at once)
      await flush(retryDelay(round)); // the round's retry
      assert.equal(map.calls.length, round + 1, `round ${round} reloaded`);
      // an unrelated tile loading is not this round's tile: nothing is judged yet
      map.emit('data', tileLoaded('ofm', 5, 3, 3));
      fail(); // the reloaded tile fails again: the round is judged now, not after SETTLE_MS
    }
    await flush(0);
    assert.deepEqual(notes, ['server']);
    await flush(retryDelay(SERVER_AFTER));
    map.emit('data', tileLoaded('ofm', 5, 17, 11));
    assert.deepEqual(notes, ['server', null]);
  });
});

test('driver: a round whose tile left the view is judged when SETTLE_MS runs out', async () => {
  await withDriver(async ({ map, notes, flush }) => {
    map.emit('error', tileError('ofm', 9, 1, 1));
    await flush(BURST_MS);
    await flush(1000);
    assert.equal(map.calls.length, 1);
    await flush(SETTLE_MS);
    map.emit('error', tileError('ofm', 9, 1, 2)); // a fresh failure starts a fresh burst, counted from 0
    await flush(BURST_MS);
    await flush(1000);
    assert.equal(map.calls.length, 2);
    assert.deepEqual(notes, []);
  });
});

test('driver: an errored raster tile is asked for afresh by hiding its layer for one frame, not refreshTiles', async () => {
  await withDriver(async ({ map, notes, flush }) => {
    map.emit('error', tileError('imagery', 6, 30, 20));
    await flush(BURST_MS);
    await flush(1000);
    assert.deepEqual(map.calls, [['visibility', 'relief', 'none']]); // only the raster layer, nothing refreshed
    map.emit('render');
    assert.deepEqual(map.calls.at(-1), ['visibility', 'relief', 'visible']);
    map.emit('render'); // once only
    assert.equal(map.calls.length, 2);
    map.emit('data', tileLoaded('imagery', 6, 30, 20));
    assert.deepEqual(notes, []);
  });
});

test('driver: while offline the probe repeats on its own (no "online" event), and recovers', async () => {
  let up = false, probes = 0;
  await withDriver(async ({ map, notes, flush }) => {
    map.emit('error', tileError('ofm', 5, 17, 11));
    await flush(BURST_MS);
    assert.deepEqual(notes, ['offline']);
    await flush(1000);
    await flush(3000);
    assert.equal(probes, 3);
    up = true;
    await flush(10000);
    await flush(0);
    assert.deepEqual(map.calls, [['refreshTiles', 'ofm', [{ z: 5, x: 17, y: 11 }]]]);
    map.emit('data', tileLoaded('ofm', 5, 17, 11));
    assert.deepEqual(notes, ['offline', null]);
  }, { probe: async () => { probes++; return up; } });
});

test('driver: once some of the round has loaded, going idle ends it (the rest left the view)', async () => {
  await withDriver(async ({ map, notes, flush }) => {
    map.emit('error', tileError('ofm', 5, 17, 11));
    map.emit('error', tileError('ofm', 5, 40, 40));
    await flush(BURST_MS);
    await flush(1000);
    map.emit('idle'); // no progress yet: not judged
    map.emit('data', tileLoaded('ofm', 5, 17, 11));
    map.emit('idle');
    // judged clean: a new failure is a new burst, retried after 1s again
    map.emit('error', tileError('ofm', 5, 41, 41));
    await flush(BURST_MS);
    await flush(1000);
    assert.equal(map.calls.length, 2);
    assert.deepEqual(notes, []);
  });
});

test('driver: nothing is probed or retried while the tab is hidden; seen again, it goes on', async () => {
  let probes = 0;
  await withDriver(async ({ map, notes, flush, setVisible }) => {
    setVisible(false);
    map.emit('error', tileError('ofm', 5, 17, 11)); // a burst while hidden: its check is put off
    await flush(60000);
    assert.equal(probes, 0);
    setVisible(true); // the check runs now, then the round as usual
    await flush(BURST_MS);
    assert.equal(probes, 1);
    // waiting for the round's retry when the tab is hidden: nothing happens until it is seen again
    setVisible(false);
    await flush(60000);
    assert.equal(map.calls.length, 0);
    setVisible(true); // wake: check at once, then the retry
    await flush(0);
    assert.equal(probes, 2);
    await flush(1000);
    assert.equal(map.calls.length, 1);
    assert.deepEqual(notes, []);
  }, { probe: async () => { probes++; return true; } });
});

test('driver: while offline in a hidden tab the probe stops; seen again it probes at once', async () => {
  let probes = 0;
  await withDriver(async ({ map, notes, flush, setVisible }) => {
    map.emit('error', tileError('ofm', 5, 17, 11));
    await flush(BURST_MS);
    assert.deepEqual(notes, ['offline']);
    assert.equal(probes, 1);
    setVisible(false);
    await flush(10 * 60000);
    assert.equal(probes, 1, 'no probe every 30s in the background');
    setVisible(true);
    await flush(0);
    assert.equal(probes, 2);
  }, { probe: async () => { probes++; return false; } });
});

test('driver: the raster layer goes back as the app wants it now (a 지형/위성 switch made meanwhile stands)', async () => {
  const { showLayer } = await import('../js/map/visibility.js');
  await withDriver(async ({ map, flush }) => {
    map.emit('error', tileError('imagery', 6, 30, 20));
    await flush(BURST_MS);
    await flush(1000);
    assert.deepEqual(map.calls, [['visibility', 'relief', 'none']]);
    showLayer(map, 'relief', false); // the reader switches before the next frame (or while the tab is hidden)
    map.emit('render');
    assert.deepEqual(map.calls.at(-1), ['visibility', 'relief', 'none'], 'not shown again over the switch');
    showLayer(map, 'relief', true);
    assert.deepEqual(map.calls.at(-1), ['visibility', 'relief', 'visible']);
  });
});

test('driver: a round with nothing to reload is judged at once — the note does not linger', async () => {
  await withDriver(async ({ map, notes, flush, win }) => {
    // the failed tile's raster layer is not drawn (the other mode is on) and a source has gone away
    map.getLayer('relief').visibility = 'none';
    map.emit('error', tileError('imagery', 6, 30, 20));
    map.emit('error', tileError('gone', 1, 1, 1));
    await flush(BURST_MS);
    assert.deepEqual(notes, ['offline']);
    globalThis.navigator.onLine = true;
    for (const f of win.online) f();
    await flush(0); // check
    await flush(0); // retry at once: nothing to reload, so the round is over
    assert.deepEqual(notes, ['offline', null]);
    assert.deepEqual(map.calls, []);
  }, { onLine: false });
});
