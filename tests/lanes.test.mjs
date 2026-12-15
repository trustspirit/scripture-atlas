import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packSpans, scrollToShow, scrollEdges, BAR_MIN_PX, BAR_GAP_PX } from '../js/core/lanes.js';
import { yearToFraction } from '../js/core/era.js';
import { loadAllFromDisk } from './helpers.mjs';

/** Deepest overlap of the spans as the packer sees them: [a, max(b, a + min) + gap). */
function depth(spans, min, gap) {
  const ev = [];
  for (const s of spans) { ev.push([s.a, 1]); ev.push([Math.max(s.b, s.a + min) + gap, -1]); }
  ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]); // an end at the same point frees the lane first
  let cur = 0;
  let max = 0;
  for (const [, d] of ev) { cur += d; max = Math.max(max, cur); }
  return max;
}

const lanesOf = (out) => Object.fromEntries(out.placed.map(p => [p.item, p.lane]));

test('packSpans: overlapping spans get different lanes, a freed lane is reused', () => {
  const out = packSpans([
    { item: 'a', a: 0, b: 10 }, { item: 'b', a: 5, b: 15 }, { item: 'c', a: 12, b: 20 }, { item: 'd', a: 30, b: 31 },
  ]);
  const l = lanesOf(out);
  assert.notEqual(l.a, l.b);
  assert.equal(l.c, 0); // a ended before c starts
  assert.equal(l.d, 0);
  assert.equal(out.lanes, 2);
});

test('packSpans: minWidth and gap are respected inside a lane', () => {
  const out = packSpans([{ item: 'a', a: 0, b: 1 }, { item: 'b', a: 8, b: 9 }, { item: 'c', a: 14, b: 15 }], { minWidth: 10, gap: 3 });
  const l = lanesOf(out);
  assert.notEqual(l.a, l.b); // a is widened to 10, so b at 8 overlaps
  assert.equal(l.c, 0); // 10 + 3 <= 14
  for (const p of out.placed) assert.ok(p.b - p.a >= 10);
  for (const x of out.placed) for (const y of out.placed) {
    if (x !== y && x.lane === y.lane) assert.ok(x.b + 3 <= y.a || y.b + 3 <= x.a, `${x.item}/${y.item} collide`);
  }
});

test('packSpans is tight: lane count equals the deepest overlap (a dense year cluster)', () => {
  const spans = [];
  for (let i = 0; i < 40; i++) spans.push({ item: `dc${i}`, a: (i % 8) * 4, b: (i % 8) * 4 + 6 }); // 5 at each start
  spans.push({ item: 'far', a: 500, b: 510 });
  const out = packSpans(spans);
  let depth = 0;
  for (let x = 0; x < 600; x += 0.5) depth = Math.max(depth, spans.filter(s => s.a <= x && x < s.b).length);
  assert.equal(out.lanes, depth);
  assert.equal(lanesOf(out).far, 0);
  assert.equal(out.placed.length, 41); // every journey keeps a bar
});

test('scrollToShow keeps a band in view, centring it only when it is out of view', () => {
  assert.equal(scrollToShow({ top: 6, height: 6, scrollTop: 0, viewHeight: 42, contentHeight: 90 }), null);
  assert.equal(scrollToShow({ top: 60, height: 6, scrollTop: 0, viewHeight: 42, contentHeight: 90 }), 42);
  assert.equal(scrollToShow({ top: 84, height: 6, scrollTop: 0, viewHeight: 42, contentHeight: 90 }), 48); // clamped
  assert.equal(scrollToShow({ top: 0, height: 6, scrollTop: 30, viewHeight: 42, contentHeight: 90 }), 0);
});

test('scrollEdges reports overflow and the ends', () => {
  assert.deepEqual(scrollEdges({ scrollTop: 0, scrollHeight: 40, clientHeight: 42 }), { overflow: false, atTop: true, atEnd: true });
  assert.deepEqual(scrollEdges({ scrollTop: 0, scrollHeight: 90, clientHeight: 42 }), { overflow: true, atTop: true, atEnd: false });
  assert.deepEqual(scrollEdges({ scrollTop: 48, scrollHeight: 90, clientHeight: 42 }), { overflow: true, atTop: false, atEnd: true });
});

test('the ruler config (10px bars, 3px gap) packs the real journeys into the fewest lanes', () => {
  assert.equal(BAR_MIN_PX, 10);
  assert.equal(BAR_GAP_PX, 3);
  const ds = loadAllFromDisk(join(dirname(fileURLToPath(import.meta.url)), '..'));
  const dated = ds.journeys.filter(j => j.year);
  const cols = [null, ...new Set(dated.map(j => j.collection))]; // null = every collection
  for (const width of [1100, 716, 1238]) { // phone strip, tablet and desktop tracks (px)
    for (const col of cols) {
      const spans = dated.filter(j => !col || j.collection === col)
        .map(j => ({ item: j.id, a: yearToFraction(j.year[0]) * width, b: yearToFraction(j.year[1]) * width }));
      const out = packSpans(spans, { minWidth: BAR_MIN_PX, gap: BAR_GAP_PX });
      assert.equal(out.lanes, depth(spans, BAR_MIN_PX, BAR_GAP_PX), `${width}px ${col || 'all'}`);
      assert.equal(out.placed.length, spans.length);
    }
  }
});
