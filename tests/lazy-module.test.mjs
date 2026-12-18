// core/load.js lazyModule: the F2 / F3 / F4 view modules come with a dynamic import() on first use (review I2).
// Fix-wave re-review: a failed import left 「불러오는 중」 on screen for good; now its view is told (onFail), the
// module says 'failed', and 다시 시도 (retryModules) imports it again. Nothing is left unhandled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lazyModule, retryModules } from '../js/core/load.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const quiet = async (fn) => { const w = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = w; } };

test('a module that loads: pending, then ready, once', async () => {
  let calls = 0; let ready = null;
  const m = lazyModule(async () => { calls++; return { x: 1 }; }, (mod) => { ready = mod; });
  assert.equal(m.status(), 'idle');
  assert.equal(m.need(), null);
  assert.equal(m.status(), 'pending');
  m.need();
  await tick();
  assert.deepEqual([m.status(), m.need(), ready, calls], ['ready', { x: 1 }, { x: 1 }, 1]);
});

test('a failed import: the view is told, need() does not fetch it again, 다시 시도 does', async () => {
  const unhandled = [];
  const onUnhandled = (e) => unhandled.push(e);
  process.on('unhandledRejection', onUnhandled);
  try {
    await quiet(async () => {
      let calls = 0; let fails = 0; let ready = 0;
      let broken = true;
      const m = lazyModule(async () => { calls++; if (broken) throw new Error('offline'); return { ok: true }; },
        () => { ready++; }, () => { fails++; });
      m.need();
      await tick();
      assert.deepEqual([m.status(), fails, calls], ['failed', 1, 1]);
      // the views draw on every change: no fetch loop while it stays failed
      for (let i = 0; i < 5; i++) assert.equal(m.need(), null);
      await tick();
      assert.equal(calls, 1);
      // 다시 시도 while still offline: tried once more, failed again
      retryModules();
      assert.equal(m.status(), 'pending');
      await tick();
      assert.deepEqual([m.status(), fails, calls], ['failed', 2, 2]);
      // back online: 다시 시도 brings it in
      broken = false;
      retryModules();
      await tick();
      assert.deepEqual([m.status(), m.get(), ready, calls], ['ready', { ok: true }, 1, 3]);
      m.retry(); // nothing to retry once it is in
      await tick();
      assert.equal(calls, 3);
    });
    await tick();
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('retryModules fetches every module that failed, and only those', async () => {
  await quiet(async () => {
    const tries = { a: 0, b: 0, c: 0 };
    const make = (k, fail) => lazyModule(async () => { tries[k]++; if (fail) throw new Error(k); return k; });
    const a = make('a', true); const b = make('b', true); const c = make('c', false);
    a.need(); b.need(); c.need();
    await tick();
    retryModules();
    await tick();
    assert.deepEqual(tries, { a: 2, b: 2, c: 1 });
    assert.equal(c.status(), 'ready');
  });
});

test('every view of a lazily imported module shows the failed notice with 다시 시도', () => {
  const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(src('js/ui/dom.js'), /이 기능을 불러오지 못했습니다/);
  assert.match(src('js/ui/browse.js'), /moduleNote\(personMod/); // the person card
  assert.match(src('js/main.js'), /moduleNote\(templeUi/); // the temple card
  assert.match(src('js/main.js'), /metricsLib\.status\(\) === 'failed'/); // a journey's distances
  assert.match(src('js/ui/browse/journey.js'), /MODULE_FAILED/);
  // no bare import() outside lazyModule but the map layers' own queue (js/map/features.js catches its failures)
  for (const f of ['js/main.js', 'js/ui/browse.js']) {
    for (const m of src(f).matchAll(/import\('[^']+'\)/g)) {
      const at = src(f).lastIndexOf('lazyModule', m.index);
      assert.ok(at >= 0 && m.index - at < 200, `${f}: ${m[0]} goes through lazyModule`);
    }
  }
});
