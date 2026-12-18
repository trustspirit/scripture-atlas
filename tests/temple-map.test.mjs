// F4 temple map, model side (js/core/temples.js): the ruler's year filter, the card's labels, the search,
// and the whole-file loader both F2 and F4 use (js/core/load.js createDocLoader).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { templeInRange, visibleTemples, templeStandIns, templeOf, dedicationLabel, isRenovating, matchTemples, TEMPLES_FILE } from '../js/core/temples.js';
import { searchResults, TEMPLE_QUOTA, OTHER_QUOTA } from '../js/core/search.js';
import { buildIndex } from '../js/core/query.js';
import { createDocLoader } from '../js/core/load.js';
import { loadAllFromDisk } from './helpers.mjs';

const doc = JSON.parse(readFileSync(new URL(`../${TEMPLES_FILE}`, import.meta.url), 'utf8'));
const T = (year, extra = {}) => ({ id: `t${year}`, coord: [0, 0], dedicated: { date: `${year}-01-01`, year }, ...extra });

test('year filter: shown when dedicated by the range end; every temple with no range', () => {
  assert.equal(templeInRange(T(1877), null), true);
  assert.equal(templeInRange(T(1877), [1800, 1877]), true);
  assert.equal(templeInRange(T(1877), [1800, 1876]), false);
  // the range start does not hide a temple dedicated before it (it still stands)
  assert.equal(templeInRange(T(1877), [1900, 2000]), true);
  assert.equal(templeInRange(T(2020), [-4000, 1836]), false);
  assert.deepEqual(visibleTemples({ temples: [T(1877), T(1900), { ...T(1950), coord: null }] }, [0, 1890]).map(t => t.id), ['t1877']);
  assert.deepEqual(visibleTemples(null, null), []);
});

test('a temple a temple-place stands for is left off the layer (no second marker)', () => {
  const T = (id) => ({ id, coord: [0, 0], dedicated: { year: 1900 } });
  const skip = templeStandIns([
    { id: 'nz', kind: 'temple', templeId: 'a', coord: [0, 0] },
    { id: 'city', kind: 'city', temple: true, templeId: 'b', coord: [0, 0] },
    { id: 'old', kind: 'temple', coord: null },
  ]);
  assert.deepEqual([...skip], ['a']);
  assert.deepEqual(visibleTemples({ temples: [T('a'), T('b'), T('c')] }, null, skip).map(t => t.id), ['b', 'c']);
  assert.deepEqual(visibleTemples({ temples: [T('a'), T('b')] }, null).map(t => t.id), ['a', 'b']);
});

test('year filter on the data: none in a scripture-era view; St. George first; renovations shown', () => {
  assert.equal(visibleTemples(doc, [-2000, 100]).length, 0);
  assert.equal(visibleTemples(doc, [1820, 1836]).length, 0, 'no temple before Kirtland (1836) in the data');
  assert.deepEqual(visibleTemples(doc, [1830, 1877]).map(t => t.id), ['st-george-utah']);
  assert.equal(visibleTemples(doc, null).length, doc.temples.length);
  const all = visibleTemples(doc, null);
  assert.equal(all.filter(isRenovating).length, 6, 'temples closed for renovation stay on the map');
  assert.ok(visibleTemples(doc, [1830, 1893]).some(t => t.id === 'salt-lake'), 'the Salt Lake Temple from 1893');
});

test('card labels and lookup', () => {
  assert.equal(dedicationLabel('1877-04-06'), '1877년 4월 6일');
  assert.equal(dedicationLabel('2023-12-10'), '2023년 12월 10일');
  assert.equal(dedicationLabel('bad'), '');
  assert.equal(templeOf(doc, 'st-george-utah').nameKo, '유타 세인트조지 성전');
  assert.equal(templeOf(doc, 'nope'), null);
  assert.equal(templeOf(null, 'st-george-utah'), null);
  assert.equal(isRenovating(templeOf(doc, 'manhattan-new-york')), true);
  assert.equal(isRenovating(templeOf(doc, 'st-george-utah')), false);
});

test('search: temples answer by Korean, English or place name, whatever the filters; 「성전」 finds them all', async () => {
  const has = (s, q) => typeof s === 'string' && s.toLowerCase().includes(q);
  assert.equal(matchTemples(doc, '성전', has).length, doc.temples.length);
  assert.ok(matchTemples(doc, '세인트조지', has).some(t => t.id === 'st-george-utah'));
  assert.deepEqual(matchTemples(doc, 'st. george utah temple', has).map(t => t.id), ['st-george-utah']);
  assert.ok(matchTemples(doc, 'seoul', has).some(t => t.id === 'seoul-korea'));
  assert.deepEqual(matchTemples(null, '성전', has), []);

  const ds = loadAllFromDisk('.');
  const index = buildIndex(ds);
  // only the Old Testament on and a scripture-era range: a temple is still found
  const state = { query: '서울', collections: new Set(['ot']), yearRange: [-1000, -500] };
  const rows = searchResults(index, ds, state, { temples: doc });
  const t = rows.find(r => r.type === 'temple');
  assert.ok(t, 'a temple row');
  assert.equal(t.templeId, 'seoul-korea');
  assert.match(t.meta, /헌납/);
  // without the file loaded there are no temple rows
  assert.equal(searchResults(index, ds, state).filter(r => r.type === 'temple').length, 0);
});

test('createDocLoader: one fetch, statuses, a failure fetched again by ensure', async () => {
  let calls = 0;
  let fail = true;
  const changes = [];
  const docs = createDocLoader(async (p) => { calls++; if (p === 'bad' && fail) throw new Error('x'); return { p }; }, (p) => changes.push(p));
  assert.deepEqual(docs.get('a'), { status: 'idle', data: null });
  assert.equal(docs.need('a').status, 'pending');
  docs.need('a');
  await docs.ensure('a');
  assert.equal(calls, 1);
  assert.deepEqual(docs.get('a'), { status: 'ready', data: { p: 'a' } });
  docs.need('bad');
  await new Promise(r => setTimeout(r, 0));
  assert.equal(docs.get('bad').status, 'failed');
  docs.need('bad'); // need does not retry a failure on its own
  assert.equal(calls, 2);
  fail = false;
  await docs.ensure('bad');
  assert.equal(docs.get('bad').status, 'ready');
  assert.deepEqual(changes, ['a', 'bad', 'bad']);
});

test('search with the limit: 「성전」 / "temple" list temples first; other queries keep a temple quota (review I1)', () => {
  const ds = loadAllFromDisk('.');
  const index = buildIndex(ds);
  const every = { collections: new Set(ds.collections.map(c => c.id)), yearRange: null };
  for (const q of ['성전', 'temple', 'Temple']) {
    const rows = searchResults(index, ds, { ...every, query: q }, { temples: doc, limit: 40 });
    assert.equal(rows.length, 40, q);
    const lead = rows.findIndex(r => r.type !== 'temple');
    assert.ok(lead >= 40 - OTHER_QUOTA, `${q}: temples lead (${lead})`);
    assert.ok(rows.slice(lead).every(r => r.type !== 'temple'), `${q}: then the rest`);
  }
  // review N1: 「성전」 keeps places and events after the temples, in their usual order
  const temple = searchResults(index, ds, { ...every, query: '성전' }, { temples: doc, limit: 40 });
  assert.equal(temple[0].type, 'temple');
  assert.ok(temple.some(r => r.type === 'place'), 'a place');
  assert.ok(temple.some(r => r.type === 'event'), 'an event');
  assert.equal(temple.filter(r => r.type !== 'temple').length, OTHER_QUOTA);
  assert.ok(temple.some(r => r.type === 'place' && r.title.startsWith('세인트조지')), 'the best-ranked place');
  // each kind keeps its own ranking: the rows kept are the top rows of that kind without temples
  const plain = searchResults(index, ds, { ...every, query: '성전' }, { limit: 500 });
  for (const t of ['place', 'journey', 'event']) {
    const kept = temple.filter(r => r.type === t).map(r => r.id);
    assert.deepEqual(kept, plain.filter(r => r.type === t).slice(0, kept.length).map(r => r.id), t);
  }
  // few other answers: temples take the slots they leave
  const ko = searchResults(index, ds, { ...every, query: '한국 서울 성전' }, { temples: doc, limit: 40 });
  assert.equal(ko[0].templeId, 'seoul-korea');
  // a query with many other answers and a few temples: the temples are not cut off by the limit
  const many = { ...every, query: 'an' };
  const others = searchResults(index, ds, many, { limit: 1000 }).length;
  const rows = searchResults(index, ds, many, { temples: doc, limit: 20 });
  assert.equal(rows.length, 20);
  const t = rows.filter(r => r.type === 'temple').length;
  const found = matchTemples(doc, 'an', (s, q) => typeof s === 'string' && s.toLowerCase().includes(q)).length;
  assert.ok(others > 20 && found > TEMPLE_QUOTA, `fixture: ${others} others, ${found} temples`);
  assert.equal(t, TEMPLE_QUOTA);
  assert.deepEqual(rows.slice(-TEMPLE_QUOTA).map(r => r.type), Array(TEMPLE_QUOTA).fill('temple'), 'temples last');
  // few results: nothing is held back
  const seoul = searchResults(index, ds, { ...every, query: '서울' }, { temples: doc, limit: 40 });
  assert.ok(seoul.some(r => r.templeId === 'seoul-korea'));
});

test('the 「성전」 switch is not remembered, as the satellite and era switches are not (review M2)', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const files = (d) => readdirSync(d).flatMap(n => (statSync(join(d, n)).isDirectory() ? files(join(d, n)) : n.endsWith('.js') ? [join(d, n)] : []));
  const offenders = files('js').filter(f => /temple/i.test(readFileSync(f, 'utf8').match(/localStorage[^\n]*/g)?.join('\n') || ''));
  assert.deepEqual(offenders, []);
  assert.doesNotMatch(readFileSync('js/ui/temple.js', 'utf8'), /localStorage/);
  const { initialState } = await import('../js/ui/state.js');
  assert.equal(initialState({ collections: [] }).temples, false);
});

test('a ruler range that stops short of the open temple: off the layer (crosshair with it), card kept as a place card is (review M3)', async () => {
  const { createStore, initialState } = await import('../js/ui/state.js');
  const { surfacePatch } = await import('../js/core/surface.js');
  const ctx = { journeyView: () => 'map', placeKind: () => 'map' };
  const store = createStore({ ...initialState({ collections: [{ id: 'history' }] }) }, { normalize: (n, p, prev) => surfacePatch(n, p, prev, ctx) });
  store.act.placeFromMap('kirtland-oh');
  store.act.setYearRange([-1000, 0]);
  assert.equal(store.get().selectedPlaceId, 'kirtland-oh', 'a place hidden by the range keeps its card');
  store.act.templeFromSearch('seoul-korea');
  store.act.setYearRange([1830, 1900]);
  assert.equal(store.get().selectedTempleId, 'seoul-korea', 'so does a temple');
  // the layer the crosshair is drawn on no longer holds it
  assert.ok(!visibleTemples(doc, store.get().yearRange).some(t => t.id === 'seoul-korea'));
});
