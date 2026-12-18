import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importanceScores, importanceTier, placeTier, MAJOR_PLACES, isMajorPlace, symbolKey, parseSymbolKey, labelClass, legendRows, KINDS, minZoomOf } from '../js/core/symbols.js';
import { PLACE_KINDS } from '../js/core/validate.js';
import { loadAllFromDisk } from './helpers.mjs';

test('importance counts events and every journey stop', () => {
  const ds = {
    events: [{ placeId: 'a' }, { placeId: 'a' }, { placeId: 'b' }],
    journeys: [{ stops: [{ placeId: 'a' }, { placeId: 'c' }, { placeId: 'a' }] }],
  };
  const s = importanceScores(ds);
  assert.equal(s.get('a'), 4);
  assert.equal(s.get('b'), 1);
  assert.equal(s.get('c'), 1);
  assert.equal(s.get('z'), undefined);
  assert.equal(importanceScores({}).size, 0);
});

test('importance tiers: 3 only for the curated major places, else 2 from a score of 3', () => {
  assert.deepEqual([0, 1, 2, 3, 5, 6, 37].map(s => importanceTier(s)), [1, 1, 1, 2, 2, 2, 2]);
  assert.equal(importanceTier(0, true), 3);
  const scores = new Map([['jerusalem', 39], ['kirtland-oh', 63], ['harmony-pa', 19], ['rome', 2], ['x', 1]]);
  assert.equal(placeTier(scores, 'jerusalem'), 3);
  assert.equal(placeTier(scores, 'rome'), 3); // curated, though few events
  assert.equal(placeTier(scores, 'harmony-pa'), 2); // busy, but not on the list
  assert.equal(placeTier(scores, 'x'), 1);
  assert.equal(placeTier(scores, 'nowhere'), 1);
});

test('data: the curated major places exist once, have a coordinate and span the collections', () => {
  const ds = loadAllFromDisk(new URL('..', import.meta.url).pathname);
  const byId = new Map(ds.places.map(p => [p.id, p]));
  assert.equal(new Set(MAJOR_PLACES).size, MAJOR_PLACES.length);
  assert.ok(MAJOR_PLACES.length >= 12 && MAJOR_PLACES.length <= 16, `${MAJOR_PLACES.length} major places`);
  for (const id of MAJOR_PLACES) {
    const p = byId.get(id);
    assert.ok(p, `${id} is not a place`);
    assert.ok(p.coord, `${id} has no coordinate (schematic places are styled on the plate)`);
    assert.ok(isMajorPlace(id));
  }
  const named = ['예루살렘', '애굽', '시내 산', '바벨론', '베들레헴', '나사렛', '갈릴리 바다', '로마', '하란', '팔마이라', '커틀랜드', '나부', '솔트레이크밸리'];
  const names = MAJOR_PLACES.map(id => byId.get(id).nameKo);
  for (const n of named) assert.ok(names.some(x => x.startsWith(n)), `${n} is missing`);
  // balanced: the Old and New Testament lands and church history each hold several
  const cols = new Map();
  for (const e of ds.events) if (MAJOR_PLACES.includes(e.placeId)) cols.set(e.collection, (cols.get(e.collection) || new Set()).add(e.placeId));
  for (const c of ['ot', 'nt', 'history']) assert.ok((cols.get(c) || new Set()).size >= 4, `${c}: ${[...(cols.get(c) || [])]}`);
});

test('symbol keys: kind, tier, temple badge', () => {
  assert.equal(symbolKey({ kind: 'city' }, 3), 'city-3');
  assert.equal(symbolKey({ kind: 'mountain', temple: true }, 2), 'mountain-2-t');
  assert.equal(symbolKey({ kind: 'temple', temple: true }, 1), 'temple-1'); // a temple needs no badge
  // a city whose badge stands for a temple of today draws none: the 성전 layer shows that temple (owner 12-18)
  assert.equal(symbolKey({ kind: 'city', temple: true, templeId: 'kyiv-ukraine' }, 2), 'city-2');
  assert.equal(symbolKey({ kind: 'castle' }, 9), 'city-3'); // unknown kind, tier clamped
  assert.equal(symbolKey(null, 0), 'city-1');
  assert.deepEqual(parseSymbolKey('sea-2'), { kind: 'sea', tier: 2, temple: false });
  assert.deepEqual(parseSymbolKey('city-3-t'), { kind: 'city', tier: 3, temple: true });
  assert.equal(parseSymbolKey('fort-2'), null);
  assert.equal(parseSymbolKey('city-4'), null);
});

test('label classes', () => {
  assert.equal(labelClass('river'), 'water');
  assert.equal(labelClass('sea'), 'water');
  assert.equal(labelClass('region'), 'region');
  assert.equal(labelClass('temple'), 'ink');
});

test('legend lists the kinds on the map, temple badge last', () => {
  const rows = legendRows([
    { kind: 'sea', coord: [1, 1] }, { kind: 'city', coord: [1, 1], temple: true }, { kind: 'temple', coord: [1, 1] },
    { kind: 'river', coord: null },
  ]);
  assert.deepEqual(rows.map(r => r.label), ['도시·마을', '바다·호수', '성전', '성전이 있는 곳']);
  assert.equal(rows.at(-1).key, 'city-2-t');
});

test('core and validator agree on the kinds', () => assert.deepEqual(KINDS, PLACE_KINDS));

test('on-disk places: the temples and the temple badges', () => {
  const ds = loadAllFromDisk('.');
  const by = new Map(ds.places.map(p => [p.id, p]));
  for (const id of ['bern-ch', 'st-george-ut', 'temple-bountiful']) assert.equal(by.get(id).kind, 'temple', id);
  for (const id of ['kirtland-oh', 'nauvoo-il', 'salt-lake-valley', 'seoul']) {
    assert.equal(by.get(id).kind, 'city', id);
    assert.equal(by.get(id).temple, true, id);
  }
  assert.equal(by.get('jerusalem').temple, true);
  assert.equal(by.get('mount-moriah').kind, 'mountain');
  assert.equal(by.get('mount-moriah').temple, true);
  assert.equal(by.get('sea-of-galilee').kind, 'sea');
  assert.equal(by.get('river-sidon').kind, 'river');
  // Book of Mormon places on the schematic keep a kind that matches their schematic glyph
  const sch = ds.schematics[0];
  const want = { hill: 'mountain', land: 'region', water: 'sea', river: 'river', temple: 'temple' };
  for (const n of sch.nodes) if (want[n.kind]) assert.equal(by.get(n.placeId).kind, want[n.kind], n.placeId);
});

test('minZoomOf: a place\'s minzoom, else 0 (always drawn)', () => {
  assert.equal(minZoomOf({ minzoom: 13 }), 13);
  assert.equal(minZoomOf({}), 0);
  assert.equal(minZoomOf({ minzoom: '13' }), 0);
  assert.equal(minZoomOf(null), 0);
});

test('a site symbol and its legend row', () => {
  assert.equal(symbolKey({ kind: 'site' }, 1), 'site-1');
  assert.deepEqual(parseSymbolKey('site-2'), { kind: 'site', tier: 2, temple: false });
  assert.deepEqual(legendRows([{ kind: 'site', coord: [1, 1] }]), [{ key: 'site-2', label: '건물·유적' }]);
});
