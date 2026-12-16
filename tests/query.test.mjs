import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, visiblePlaces, placeItems, placeCollection, placeCount, listedOnItsOwn } from '../js/core/query.js';
import { loadAllFromDisk } from './helpers.mjs';

const place = (id, coord, extra = {}) => ({ id, nameKo: id, nameEn: id, coord, certainty: coord ? 'known' : 'unknown', ...extra });
const ds = {
  collections: [],
  places: [
    place('jerusalem', [35.2, 31.8], { nameKo: '예루살렘', nameEn: 'Jerusalem' }),
    place('sinai', [33.9, 28.5]),
    place('zarahemla', null),
    place('lonely', [1, 1]),
    place('rome', [12.5, 41.9]),
  ],
  events: [
    { id: 'e-ot', placeId: 'jerusalem', collection: 'ot', year: [-1000, -970], title: '성전 건축' },
    { id: 'e-nt', placeId: 'jerusalem', collection: 'nt', year: [30, 33], title: '십자가 사건' },
    { id: 'e-exo', placeId: 'sinai', collection: 'ot', year: [-1446, -1445], title: '출애굽' },
    { id: 'e-bom', placeId: 'zarahemla', collection: 'bom', year: [-90, -80], title: '앨마의 설교' },
  ],
  journeys: [{ id: 'j1', collection: 'nt', year: [47, 48], stops: [{ placeId: 'rome' }, { placeId: 'jerusalem' }] }],
  hymns: [{ id: 'h1', titleKo: '찬송', places: [{ placeId: 'rome', kind: 'written' }] }],
  saints: [{ id: 's1', year: [1830, 1831], placeIds: ['zarahemla'] }],
};
const all = new Set(['ot', 'nt', 'bom', 'history', 'saints', 'hymns']);
const st = (o = {}) => ({ collections: all, yearRange: null, query: '', ...o });
const ids = ps => ps.map(p => p.id).sort();

test('collection filter keeps only matching events at shared place', () => {
  const idx = buildIndex(ds);
  const state = st({ collections: new Set(['nt']) });
  assert.deepEqual(placeItems(idx, 'jerusalem', state).events.map(e => e.id), ['e-nt']);
  assert.ok(!ids(visiblePlaces(idx, ds, state).mapped).includes('sinai'));
});

test('all collections off yields empty mapped', () => {
  const idx = buildIndex(ds);
  const r = visiblePlaces(idx, ds, st({ collections: new Set() }));
  assert.deepEqual(r.mapped, []);
  assert.deepEqual(r.unmapped, []);
});

test('coord null places only in unmapped; unlinked places hidden', () => {
  const idx = buildIndex(ds);
  const r = visiblePlaces(idx, ds, st());
  assert.deepEqual(ids(r.unmapped), ['zarahemla']);
  assert.ok(!ids(r.mapped).includes('zarahemla'));
  assert.ok(!ids(r.mapped).includes('lonely'));
});

test('yearRange filters events; hymns pass any range', () => {
  const idx = buildIndex(ds);
  const r = visiblePlaces(idx, ds, st({ yearRange: [-1500, -1200] }));
  assert.deepEqual(ids(r.mapped), ['rome', 'sinai']);
  assert.deepEqual(placeItems(idx, 'sinai', st({ yearRange: [-1500, -1200] })).events.map(e => e.id), ['e-exo']);
  assert.deepEqual(placeItems(idx, 'jerusalem', st({ yearRange: [-1500, -1200] })).events, []);
});

test('year range overlap is inclusive', () => {
  const idx = buildIndex(ds);
  const r = visiblePlaces(idx, ds, st({ collections: new Set(['nt']), yearRange: [33, 40] }));
  assert.ok(ids(r.mapped).includes('jerusalem'));
});

test('search matches names and event titles case-insensitively', () => {
  const idx = buildIndex(ds);
  assert.deepEqual(ids(visiblePlaces(idx, ds, st({ query: 'JERU' })).mapped), ['jerusalem']);
  assert.deepEqual(ids(visiblePlaces(idx, ds, st({ query: '출애굽' })).mapped), ['sinai']);
  assert.deepEqual(ids(visiblePlaces(idx, ds, st({ query: 'nomatch' })).mapped), []);
});

test('placeItems sorts events ascending and includes journeys/hymns/saints', () => {
  const idx = buildIndex(ds);
  assert.deepEqual(placeItems(idx, 'jerusalem', st()).events.map(e => e.id), ['e-ot', 'e-nt']);
  assert.deepEqual(placeItems(idx, 'jerusalem', st()).journeys.map(j => j.id), ['j1']);
  assert.deepEqual(placeItems(idx, 'rome', st()).hymns.map(h => h.id), ['h1']);
  assert.deepEqual(placeItems(idx, 'zarahemla', st()).saints.map(s => s.id), ['s1']);
  assert.deepEqual(placeItems(idx, 'rome', st({ collections: new Set(['nt']) })).hymns, []);
  assert.deepEqual(placeItems(idx, 'nope', st()), { events: [], journeys: [], hymns: [], saints: [] });
});

test('placeCollection priority and null', () => {
  const idx = buildIndex(ds);
  assert.equal(placeCollection(idx, 'jerusalem', st()), 'ot');
  assert.equal(placeCollection(idx, 'jerusalem', st({ collections: new Set(['nt']) })), 'nt');
  assert.equal(placeCollection(idx, 'rome', st({ collections: new Set(['hymns']) })), 'hymns');
  assert.equal(placeCollection(idx, 'zarahemla', st({ collections: new Set(['saints']) })), 'saints');
  assert.equal(placeCollection(idx, 'lonely', st()), null);
});

test('a place no item names is listed on its own under its `collection`, with no era chosen (final review M9)', () => {
  const d = { ...ds, places: [...ds.places, place('dead-sea', [35.5, 31.5], { collection: 'ot' })] };
  const idx = buildIndex(d);
  assert.ok(ids(visiblePlaces(idx, d, st()).mapped).includes('dead-sea'));
  assert.equal(placeCollection(idx, 'dead-sea', st()), 'ot');
  assert.ok(!ids(visiblePlaces(idx, d, st({ collections: new Set(['nt']) })).mapped).includes('dead-sea'));
  assert.ok(!ids(visiblePlaces(idx, d, st({ yearRange: [-1000, -900] })).mapped).includes('dead-sea'));
  assert.equal(placeCollection(idx, 'dead-sea', st({ yearRange: [-1000, -900] })), null);
  // no collection: still off the lists (lonely)
  assert.ok(!ids(visiblePlaces(idx, d, st()).mapped).includes('lonely'));
  // a `collection` on a place that items name changes nothing: its items decide
  const idx2 = buildIndex({ ...ds, places: ds.places.map(p => (p.id === 'sinai' ? { ...p, collection: 'nt' } : p)) });
  assert.equal(listedOnItsOwn(idx2, { ...ds.places[1], collection: 'nt' }, st()), false);
  assert.equal(placeCollection(idx2, 'sinai', st()), 'ot');
});

test('on disk: every place is listed somewhere — named by an item, listed on its own, or reached by 함께 보기', () => {
  const d = loadAllFromDisk('.');
  const idx = buildIndex(d);
  const shown = new Set(visiblePlaces(idx, d, st()).mapped.concat(visiblePlaces(idx, d, st()).unmapped).map(p => p.id));
  const reached = new Set(d.places.filter(p => shown.has(p.id)).flatMap(p => p.seeAlso || []));
  assert.deepEqual(d.places.filter(p => !shown.has(p.id) && !reached.has(p.id)).map(p => p.id), []);
  assert.equal(placeCount(idx, d, st()), shown.size);
});

test('search matches modern names', () => {
  const d = { ...ds, places: ds.places.map(p => (p.id === 'jerusalem' ? { ...p, modern: { nameKo: '예루살렘 구시가', nameEn: 'Old City', country: '이스라엘' } } : p)) };
  const idx = buildIndex(d);
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: '구시가' })).mapped), ['jerusalem']);
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: 'old CITY' })).mapped), ['jerusalem']);
});

test('search matches modern note', () => {
  const d = { ...ds, places: ds.places.map(p => (p.id === 'jerusalem' ? { ...p, modern: { nameKo: '호르밧', nameEn: 'Horbat', country: '이스라엘', note: '전통적 후보지는 크파르 카나(Kafr Kanna).' } } : p)) };
  const idx = buildIndex(d);
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: 'kafr' })).mapped), ['jerusalem']);
});

test('undated events pass any yearRange and sort after dated ones', () => {
  const d = {
    ...ds,
    events: [
      { id: 'e-undated', placeId: 'jerusalem', collection: 'ot', year: null, title: '연대 미상' },
      ...ds.events,
    ],
  };
  const idx = buildIndex(d);
  const ordered = placeItems(idx, 'jerusalem', st()).events.map(e => e.id);
  assert.deepEqual(ordered, ['e-ot', 'e-nt', 'e-undated']);
  const ranged = placeItems(idx, 'jerusalem', st({ yearRange: [-1500, -1200] })).events.map(e => e.id);
  assert.deepEqual(ranged, ['e-undated']);
});

import { visibleJourneys, groupByCollection } from '../js/core/query.js';

test('search matches event scripture references', () => {
  const ds2 = { ...ds, events: [{ id: 'e', placeId: 'jerusalem', collection: 'nt', year: [30, 33], title: 't', refs: ['행 17:15–34'] }] };
  const idx = buildIndex(ds2);
  assert.deepEqual(ids(visiblePlaces(idx, ds2, st({ query: '행 17' })).mapped), ['jerusalem']);
});

test('visibleJourneys respects collections, era and query (title or stop names)', () => {
  const idx = buildIndex(ds);
  assert.deepEqual(visibleJourneys(idx, ds, st()).map(j => j.id), ['j1']);
  assert.deepEqual(visibleJourneys(idx, ds, st({ collections: new Set(['ot']) })), []);
  assert.deepEqual(visibleJourneys(idx, ds, st({ yearRange: [100, 200] })), []);
  assert.deepEqual(visibleJourneys(idx, ds, st({ query: '예루살렘' })).map(j => j.id), ['j1']);
  assert.deepEqual(visibleJourneys(idx, ds, st({ query: 'nowhere' })), []);
});

test('groupByCollection keeps order, drops empty groups, collects the rest', () => {
  const g = groupByCollection([{ c: 'nt' }, { c: 'ot' }, { c: null }, { c: 'nt' }], ['ot', 'nt', 'bom'], x => x.c);
  assert.deepEqual(g.map(x => [x.id, x.items.length]), [['ot', 1], ['nt', 2], [null, 1]]);
});

test('withContent hides collections that have nothing yet', async () => {
  const { withContent } = await import('../js/core/query.js');
  const ds = {
    collections: ['ot', 'nt', 'history', 'saints', 'hymns'].map(id => ({ id })),
    events: [{ collection: 'ot' }], journeys: [{ collection: 'nt' }], hymns: [], saints: [],
  };
  assert.deepEqual(withContent(ds).collections.map(c => c.id), ['ot', 'nt']);
  assert.equal(withContent(ds).events, ds.events);
  const more = { ...ds, saints: [{}], hymns: [{}] };
  assert.deepEqual(withContent(more).collections.map(c => c.id), ['ot', 'nt', 'saints', 'hymns']);
});

test('search matches 「성도들」 chapter titles and volume/chapter of chapters set at a place', () => {
  const d = { ...ds, saints: [{ id: 's2', volume: 1, chapter: 14, titleKo: '시현과 악몽들', year: [1832, 1832], placeIds: ['sinai'] }] };
  const idx = buildIndex(d);
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: '악몽' })).mapped), ['sinai']);
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: '1권 14장' })).mapped), ['sinai']);
  // A chapter filtered out by the era or the collection chips does not make its place match.
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: '악몽', yearRange: [1900, 1950] })).mapped), []);
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: '악몽', collections: new Set(['ot']) })).mapped), []);
});

test('search matches hymn titles (Korean, English) and Korean hymn numbers of hymns linked to a place', () => {
  const d = { ...ds, hymns: [{ id: 'h2', titleKo: '성도들아 두려울 것 없다', titleEn: 'Come, Come, Ye Saints', numbers: { ko: 16 }, places: [{ placeId: 'sinai', kind: 'written' }] }] };
  const idx = buildIndex(d);
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: '두려울 것' })).mapped), ['sinai']);
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: 'come, come' })).mapped), ['sinai']);
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: '16장' })).mapped), ['sinai']);
  // A hymn number matches only as a whole number: "16장" is not found in "116장".
  const d116 = { ...ds, hymns: [{ id: 'h3', titleKo: '갈보리 십자가 위에', titleEn: 'Upon the Cross of Calvary', numbers: { ko: 116 }, places: [{ placeId: 'sinai', kind: 'setting' }] }] };
  const idx116 = buildIndex(d116);
  assert.deepEqual(ids(visiblePlaces(idx116, d116, st({ query: '16장' })).mapped), []);
  assert.deepEqual(ids(visiblePlaces(idx116, d116, st({ query: '116장' })).mapped), ['sinai']);
  // Hymns ignore the era, but the 찬송가 chip turned off hides the match.
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: '두려울 것', yearRange: [-1000, -900] })).mapped), ['sinai']);
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: '두려울 것', collections: new Set(['ot']) })).mapped), []);
});

test('placeCount is the 장소 list size: places linked to nothing are not counted (final review M4)', async () => {
  const { placeCount, visiblePlaces, buildIndex, withContent } = await import('../js/core/query.js');
  const { loadAllFromDisk } = await import('./helpers.mjs');
  const ds = withContent(loadAllFromDisk('.'));
  const index = buildIndex(ds);
  const s = { collections: new Set(ds.collections.map(c => c.id)), yearRange: null, query: '' };
  const { mapped, unmapped } = visiblePlaces(index, ds, s);
  assert.equal(placeCount(index, ds, s), mapped.length + unmapped.length);
  assert.ok(placeCount(index, ds, s) < ds.places.length, 'some places are linked to nothing (M9)');
  assert.equal(placeCount(index, ds, { ...s, collections: new Set() }), 0);
});

test('map markers follow the query only while the search is in use (UI audit, UX 4)', async () => {
  const { mapFilterState } = await import('../js/core/query.js');
  const live = { query: '예루', queryLive: true };
  assert.equal(mapFilterState(live), live);
  assert.equal(mapFilterState({ query: '예루', queryLive: false }).query, '');
  assert.equal(mapFilterState({ query: '', queryLive: false }).query, '');
});
