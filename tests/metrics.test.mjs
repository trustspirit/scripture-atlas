// F2 journey distance and elevation: the build helpers (scripts/lib/metrics-build.mjs), the UI helpers
// (js/core/metrics.js) and the shape of the file
// scripts/build-journey-metrics.mjs writes (data/journey-metrics.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  haversineKm, polylineKm, resample, climb, climbWhere, smooth, downsampleProfile, terrariumMetres, groundMetres, tileXY,
} from '../scripts/lib/metrics-build.mjs';
import { journeyMetricsOf, kmLabel, climbLabel, legFrom, legLabel, totalLabel, axisLabel, stopKm, profileShape, elevationAt, STRAIGHT_LINE_NOTE } from '../js/core/metrics.js';
import { loadAllFromDisk } from './helpers.mjs';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} vs ${b}`);

test('haversineKm: known distances, symmetric, zero for one point', () => {
  near(haversineKm([0, 0], [1, 0]), 111.195, 0.01, 'one degree of longitude on the equator');
  near(haversineKm([0, 0], [0, 1]), 111.195, 0.01, 'one degree of latitude');
  near(haversineKm([35.2316, 31.7767], [35.4444, 31.8667]), 22.1, 0.5, 'Jerusalem–Jericho');
  near(haversineKm([-0.1276, 51.5072], [2.3522, 48.8566]), 343.5, 1, 'London–Paris');
  assert.equal(haversineKm([10, 20], [10, 20]), 0);
  near(haversineKm([0, 0], [180, 0]), Math.PI * 6371.0088, 0.001, 'antipodes');
  assert.equal(haversineKm([1, 2], [3, 4]), haversineKm([3, 4], [1, 2]));
});

test('polylineKm: sum of the segments; 0 for empty or single points', () => {
  assert.equal(polylineKm([]), 0);
  assert.equal(polylineKm(null), 0);
  assert.equal(polylineKm([[0, 0]]), 0);
  near(polylineKm([[0, 0], [1, 0], [1, 1]]), haversineKm([0, 0], [1, 0]) + haversineKm([1, 0], [1, 1]), 1e-9);
});

test('resample: even steps, both ends, km from the start', () => {
  const line = [[0, 0], [1, 0], [2, 0]];
  const pts = resample(line, 10);
  const total = polylineKm(line);
  assert.equal(pts.length, Math.ceil(total / 10) + 1);
  assert.deepEqual(pts[0].coord, [0, 0]);
  near(pts.at(-1).coord[0], 2, 1e-9);
  near(pts.at(-1).km, total, 1e-9);
  for (let i = 1; i < pts.length; i++) near(pts[i].km - pts[i - 1].km, total / (pts.length - 1), 1e-9);
  near(pts[Math.floor(pts.length / 2)].coord[1], 0, 1e-12, 'stays on the line');
  assert.deepEqual(resample([[5, 5]], 1), [{ coord: [5, 5], km: 0 }]);
  assert.deepEqual(resample([], 1), []);
});

test('climbWhere: only the counted stretches climb, each on its own (Task 61: no climb by train or ship)', () => {
  // a 400 m rise travelled by train adds nothing; the walk before and after still climbs
  assert.deepEqual(climbWhere([0, 100, 100, 500, 500, 400], [true, true, false, false, true, true], 10), { ascent: 100, descent: 100 });
  assert.deepEqual(climbWhere([0, 100, 200], [false, false, false], 10), { ascent: 0, descent: 0 });
  assert.deepEqual(climbWhere([0, 100, 200], [true, true, true], 10), climb([0, 100, 200], 10));
});

test('climb: hysteresis ignores small wiggles, counts real rises and falls', () => {
  assert.deepEqual(climb([0, 5, 0, 5, 0], 10), { ascent: 0, descent: 0 });
  assert.deepEqual(climb([0, 50, 100, 60, 20], 10), { ascent: 100, descent: 80 });
  assert.deepEqual(climb([100, 80, 60, 0], 30), { ascent: 0, descent: 100 });
  assert.deepEqual(climb([], 10), { ascent: 0, descent: 0 });
  assert.deepEqual(climb([1, NaN, 50], 10), { ascent: 49, descent: 0 });
});

test('smooth: moving average with shrinking ends; radius 0 copies', () => {
  assert.deepEqual(smooth([1, 2, 3], 0), [1, 2, 3]);
  assert.deepEqual(smooth([0, 3, 0, 3], 1), [1.5, 1, 2, 1.5]);
  assert.deepEqual(smooth([], 2), []);
  // smoothing then climbing removes a gully but keeps a long rise
  const gully = [100, 100, 40, 100, 100, 100, 160, 220, 280, 340, 400, 400];
  const raw = climb(gully, 30), sm = climb(smooth(gully, 1), 30);
  assert.ok(sm.descent < raw.descent && sm.ascent >= 200);
});

test('downsampleProfile: at most max points, ends kept, values interpolated', () => {
  const pts = Array.from({ length: 1001 }, (_, i) => ({ km: i / 10, m: i }));
  const out = downsampleProfile(pts, 64);
  assert.equal(out.length, 64);
  assert.deepEqual(out[0], { km: 0, m: 0 });
  near(out.at(-1).km, 100, 1e-9);
  near(out.at(-1).m, 1000, 1e-9);
  for (const p of out) near(p.m, p.km * 10, 1e-6, 'linear');
  assert.deepEqual(downsampleProfile(pts.slice(0, 3), 64), pts.slice(0, 3));
});

test('terrariumMetres / groundMetres / tileXY', () => {
  assert.equal(terrariumMetres(128, 0, 0), 0);
  assert.equal(terrariumMetres(128, 100, 128), 100.5);
  assert.equal(terrariumMetres(126, 76, 0), -436);
  assert.equal(groundMetres(-430), -430, 'Dead Sea shore stays');
  assert.equal(groundMetres(-4000), 0, 'sea floor reads as sea level');
  assert.equal(groundMetres(800), 800);
  assert.deepEqual(tileXY([0, 0], 1), { x: 1, y: 1 });
  const t = tileXY([-180, 85.0511], 3);
  near(t.x, 0, 1e-9); near(t.y, 0, 1e-3);
  near(tileXY([180, 0], 2).x, 0, 1e-9, 'wraps at the antimeridian');
});

test('climbLabel always reads as approximate (estimates), kmLabel too', () => {
  for (const [a, d] of [[1, 0], [0, 1], [5000, 4000], [49.6, 0.4]]) assert.match(climbLabel(a, d), /^약 [↑↓]/);
  for (const km of [0.4, 9.99, 10, 54788.5]) assert.match(kmLabel(km), /^약 [\d,.]+ km$/);
});

test('labels and lookup for the UI', () => {
  assert.equal(kmLabel(1234.4), '약 1,234 km');
  assert.equal(kmLabel(3.44), '약 3.4 km');
  assert.equal(kmLabel(NaN), '');
  assert.equal(climbLabel(120.4, 80), '약 ↑120 m ↓80 m');
  assert.equal(climbLabel(1200, 0), '약 ↑1,200 m');
  assert.equal(climbLabel(0, 1500), '약 ↓1,500 m');
  assert.equal(climbLabel(0, 0), '');
  const m = { journeys: { a: { totalKm: 1 } } };
  assert.deepEqual(journeyMetricsOf(m, 'a'), { totalKm: 1 });
  assert.equal(journeyMetricsOf(m, 'b'), null);
  assert.equal(journeyMetricsOf(null, 'a'), null);
});

const FILE = fileURLToPath(new URL('../data/journey-metrics.json', import.meta.url));
test('data/journey-metrics.json: every mapped journey, no schematic, compact profiles', () => {
  const doc = JSON.parse(readFileSync(FILE, 'utf8'));
  const ds = loadAllFromDisk(fileURLToPath(new URL('..', import.meta.url)));
  const journeys = new Map(ds.journeys.map(j => [j.id, j]));
  assert.ok(doc.dem && doc.dem.attribution && doc.about);
  const ids = Object.keys(doc.journeys);
  assert.ok(ids.length >= 80, `count ${ids.length}`);
  for (const id of ids) {
    const j = journeys.get(id);
    assert.ok(j, `unknown journey ${id}`);
    assert.notEqual(j.view, 'schematic', `${id} is a schematic`);
    const m = doc.journeys[id];
    assert.ok(m.legs.length >= 1, id);
    near(m.totalKm, m.legs.reduce((s, l) => s + l.km, 0), 0.6, `${id} total`);
    assert.ok(m.profile.length >= 2 && m.profile.length <= 64, `${id} profile ${m.profile.length}`);
    for (let i = 1; i < m.profile.length; i++) assert.ok(m.profile[i][0] >= m.profile[i - 1][0], `${id} profile order`);
    assert.equal(m.straightLineLegs, m.legs.filter(l => l.straightLine).length, `${id} straightLineLegs`);
    for (const l of m.legs) {
      assert.ok(l.km > 0 && l.ascent >= 0 && l.descent >= 0, `${id} leg ${l.from}→${l.to}`);
      if (!l.straightLine) assert.ok(l.km >= l.pathKm - 0.6 && l.km <= l.pathKm + 0.6, `${id} path leg km`);
    }
    assert.ok(m.maxM >= m.minM, id);
  }
  // journeys left out: schematic ones and those with no mapped leg
  for (const j of journeys.values()) {
    if (j.view === 'schematic') assert.ok(!(j.id in doc.journeys), `${j.id} schematic`);
  }
});

test('data/journey-metrics.json: a leg by train, car, plane or ship adds distance but no climb (Task 61)', () => {
  const doc = JSON.parse(readFileSync(FILE, 'utf8'));
  const leg = (id, from) => doc.journeys[id].legs.find(l => l.from === from);
  for (const [id, from, v] of [['dc-mexico-mission-1879', 1, 'train'], ['dc-binene-tithing-1995', 0, 'train'], ['dc-binene-temple-2008', 1, 'plane'], ['dc-binene-temple-2008', 0, 'car'], ['dc-mexico-mission-1879', 0, 'steamboat']]) {
    const l = leg(id, from);
    assert.deepEqual(l.vehicles, [v], `${id}#${from}`);
    assert.ok(l.km > 0);
    assert.deepEqual([l.ascent, l.descent], [0, 0], `${id}#${from}`);
  }
  // a handcart leg still climbs
  assert.ok(leg('dc-handcart-1856', 4).ascent > 0);
});

// ---------- the card side (F2 UI) ----------

const ui = JSON.parse(readFileSync(new URL('../data/journey-metrics.json', import.meta.url), 'utf8'));
const E = {
  totalKm: 1234.4, pathKm: 1300, ascent: 900, descent: 400, minM: 10, maxM: 510,
  legs: [
    { from: 0, to: 1, km: 924.9, pathKm: 989.5, atKm: 0, ascent: 660, descent: 300, straightLine: true },
    { from: 1, to: 2, km: 8.44, pathKm: 8.5, atKm: 989.5, ascent: 0, descent: 40 },
    { from: 3, to: 4, km: 302, pathKm: 302, atKm: 998, ascent: 240, descent: 60 },
  ],
  profile: [[0, 10], [500, 510], [1000, 210], [1300, 110]],
};

test('card labels: total, per-leg distance and climb, straight-line legs', () => {
  assert.equal(totalLabel(E), '총 약 1,234 km');
  assert.equal(totalLabel(null), '');
  assert.equal(legLabel(E, 0), `다음 정거장까지 약 925 km · 약 ↑660 m · ${STRAIGHT_LINE_NOTE}`);
  assert.equal(legLabel(E, 1), '다음 정거장까지 약 8.4 km', 'no climb: the distance alone');
  assert.equal(legLabel(E, 2), '', 'a stop no measured leg leaves');
  assert.equal(legLabel(null, 0), '');
  assert.equal(legFrom(E, 3).to, 4);
});

test('card labels on the data: every metrics journey has a total; BoM schematic journeys have none', async () => {
  const ds = loadAllFromDisk('.');
  for (const j of ds.journeys) {
    const e = journeyMetricsOf(ui, j.id);
    if (j.view === 'schematic') { assert.equal(e, null, j.id); continue; }
    if (!e) continue;
    assert.match(totalLabel(e), /^총 약 [\d,.]+ km$/, j.id);
    for (const leg of e.legs) {
      assert.ok(j.stops[leg.from] && j.stops[leg.to], `${j.id} leg ${leg.from}`);
      assert.match(legLabel(e, leg.from), /^다음 정거장까지 약 [\d,.]+ km/, `${j.id} ${leg.from}`);
      assert.equal(legLabel(e, leg.from).endsWith(STRAIGHT_LINE_NOTE), !!leg.straightLine);
    }
  }
  assert.match(legLabel(journeyMetricsOf(ui, 'ot-abraham'), 0), /직선 거리 기준$/);
});

test('profile: stop positions, the line in its box, elevation read off the line', () => {
  assert.equal(stopKm(E, 0), 0);
  assert.equal(stopKm(E, 1), 989.5);
  assert.equal(stopKm(E, 2), 998, 'the end of the leg that reaches it');
  assert.equal(stopKm(E, 4), 1300);
  assert.equal(stopKm(E, 5), null);
  const s = profileShape(E, { w: 100, h: 50, pad: 0 });
  assert.equal(s.lo, 10);
  assert.equal(s.hi, 510);
  assert.equal(s.x(0), 0);
  assert.equal(s.x(1300), 100);
  assert.equal(s.y(10), 50);
  assert.equal(s.y(510), 0);
  assert.match(s.d, /^M0 50L38\.5 0L76\.9 30L100 40$/);
  // a flat journey still spans 100 m: it reads flat, not as a cliff
  const flat = profileShape({ profile: [[0, 5], [10, 15]] }, { w: 10, h: 100, pad: 0 });
  assert.equal(flat.y(15), 90);
  assert.equal(profileShape({ profile: [[0, 1]] }, { w: 10, h: 10 }), null);
  assert.equal(elevationAt(E, 250), 260);
  assert.equal(elevationAt(E, -5), 10);
  assert.equal(elevationAt(E, 9999), 110);
  assert.equal(elevationAt(null, 1), null);
});

test('profile axis: scaled to the measured extremes, labelled with exactly its ends (review I3)', () => {
  // the downsampled line peaks lower than the measured maximum: the axis still reaches the maximum
  const e = { minM: 2, maxM: 2386, profile: [[0, 6], [50, 2187], [100, 300]] };
  const s = profileShape(e, { w: 100, h: 50, pad: 3 });
  assert.deepEqual([s.lo, s.hi], [2, 2386]);
  assert.equal(s.y(s.hi), 3, 'top of the box');
  assert.equal(s.y(s.lo), 47, 'bottom of the box');
  assert.deepEqual(s.labels, { top: axisLabel(s.hi), bottom: axisLabel(s.lo) });
  assert.deepEqual(s.labels, { top: '2,386 m', bottom: '2 m' });
  // a flat journey: at least 100 m tall, and the top label says so
  const f = profileShape({ minM: 40, maxM: 55, profile: [[0, 40], [5, 55]] }, { w: 10, h: 10, pad: 0 });
  assert.deepEqual([f.lo, f.hi, f.labels.top, f.labels.bottom], [40, 140, '140 m', '40 m']);
  // every journey in the data: the labels are the axis ends
  for (const [id, m] of Object.entries(ui.journeys)) {
    const sh = profileShape(m, { w: 300, h: 56 });
    if (!sh) continue;
    assert.equal(sh.lo, m.minM, id);
    assert.equal(sh.hi, Math.max(m.maxM, m.minM + 100), id);
    assert.deepEqual(sh.labels, { top: axisLabel(sh.hi), bottom: axisLabel(sh.lo) }, id);
  }
});

test('the profile marks the current stop, stop 0 included with the player closed (review M4)', async () => {
  const { markedStop } = await import('../js/core/metrics.js');
  assert.equal(markedStop(0, 5), 0);
  assert.equal(markedStop(3, 5), 3);
  assert.equal(markedStop(9, 5), 4);
  assert.equal(markedStop(undefined, 5), 0);
  assert.equal(markedStop(0, 0), null);
});

test('a measured journey never shows its distance twice (review M5)', async () => {
  const { headerTotals, journeyTotals, LINE_KM_PREFIX } = await import('../js/core/totals.js');
  const { journeySegments } = await import('../js/core/journey.js');
  const { buildIndex } = await import('../js/core/query.js');
  const ds = loadAllFromDisk('.');
  const index = buildIndex(ds);
  let drawn = 0;
  for (const j of ds.journeys) {
    const segs = journeySegments(j, index.placeById);
    const measured = !!journeyMetricsOf(ui, j.id);
    const facts = headerTotals(j, segs, { measured });
    if (measured) assert.ok(!facts.some(t => t.startsWith(LINE_KM_PREFIX)), j.id);
    else assert.deepEqual(facts, journeyTotals(j, segs), j.id);
    if (journeyTotals(j, segs).some(t => t.startsWith(LINE_KM_PREFIX))) drawn++;
  }
  assert.ok(drawn > 10, 'the fixture has drawn-length facts to drop');
  // a distance the sources state stays beside the measured total
  const stated = { stops: [], distance: '약 3,200km' };
  assert.deepEqual(headerTotals(stated, [], { measured: true }), ['약 3,200km']);
  assert.ok(readFileSync(new URL('../js/ui/browse/journey.js', import.meta.url), 'utf8').includes('headerTotals(j, segs, { measured: !!entry })'));
});
