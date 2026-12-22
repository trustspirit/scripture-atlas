import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, visiblePlaces, placeItems, placeCollection, placeCount, listedOnItsOwn, relatedEventsAt } from '../js/core/query.js';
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
const all = new Set(['ot', 'nt', 'bom', 'history']);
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

test('yearRange filters events; a hymn link with no event and no year stays out of any era', () => {
  const idx = buildIndex(ds);
  const r = visiblePlaces(idx, ds, st({ yearRange: [-1500, -1200] }));
  assert.deepEqual(ids(r.mapped), ['sinai']); // rome is named only by an undated hymn link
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
  // Task 54: a hymn link with no event is 교회 역사 by default; a 「성도들」 chapter is 교회 역사
  assert.equal(placeCollection(idx, 'rome', st({ collections: new Set(['history']) })), 'history');
  assert.equal(placeCollection(idx, 'zarahemla', st({ collections: new Set(['history']) })), 'history');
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

test('an event with neither year nor period sorts last and shows only with every year (as an undated hymn link does)', () => {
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
  assert.deepEqual(ranged, []);
});

import { visibleJourneys, groupByCollection } from '../js/core/query.js';

test('search matches event scripture references', () => {
  const ds2 = { ...ds, events: [{ id: 'e', placeId: 'jerusalem', collection: 'nt', year: [30, 33], title: 't', refs: ['행 17:15–34'] }] };
  const idx = buildIndex(ds2);
  assert.deepEqual(ids(visiblePlaces(idx, ds2, st({ query: '행 17' })).mapped), ['jerusalem']);
});

test('visibleJourneys respects collections, era and query (its title, its references, or several words with its stops)', () => {
  const idx = buildIndex(ds);
  assert.deepEqual(visibleJourneys(idx, ds, st()).map(j => j.id), ['j1']);
  assert.deepEqual(visibleJourneys(idx, ds, st({ collections: new Set(['ot']) })), []);
  assert.deepEqual(visibleJourneys(idx, ds, st({ yearRange: [100, 200] })), []);
  assert.deepEqual(visibleJourneys(idx, ds, st({ query: '예루살렘' })), [], 'every journey through Jerusalem is on its card');
  assert.deepEqual(visibleJourneys(idx, ds, st({ query: 'rome 예루살렘' })).map(j => j.id), ['j1']);
  assert.deepEqual(visibleJourneys(idx, ds, st({ query: 'nowhere' })), []);
});

test('groupByCollection keeps order, drops empty groups, collects the rest', () => {
  const g = groupByCollection([{ c: 'nt' }, { c: 'ot' }, { c: null }, { c: 'nt' }], ['ot', 'nt', 'bom'], x => x.c);
  assert.deepEqual(g.map(x => [x.id, x.items.length]), [['ot', 1], ['nt', 2], [null, 1]]);
});

test('withContent hides collections that have nothing yet', async () => {
  const { withContent } = await import('../js/core/query.js');
  const ds = {
    collections: ['ot', 'nt', 'bom', 'history'].map(id => ({ id })),
    events: [{ collection: 'ot' }], journeys: [{ collection: 'nt' }], hymns: [], saints: [],
  };
  assert.deepEqual(withContent(ds).collections.map(c => c.id), ['ot', 'nt']);
  assert.equal(withContent(ds).events, ds.events);
  // a 「성도들」 chapter fills 교회 역사; a hymn the era of its link (Task 54)
  assert.deepEqual(withContent({ ...ds, saints: [{}] }).collections.map(c => c.id), ['ot', 'nt', 'history']);
  assert.deepEqual(withContent({ ...ds, hymns: [{ places: [{ placeId: 'x', era: 'bom' }] }] }).collections.map(c => c.id), ['ot', 'nt', 'bom']);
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
  // An undated hymn link stays out of an era chosen; its era (교회 역사) turned off hides the match.
  assert.deepEqual(ids(visiblePlaces(idx, d, st({ query: '두려울 것', yearRange: [-1000, -900] })).mapped), []);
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

// ---------- Task 54: hymns and 「성도들」 chapters are attached to their era's events and places ----------
import { hymnLinkEra, hymnLinkAt, hymnHost, saintsHost, hymnNumberLabel } from '../js/core/query.js';

const eraDs = {
  collections: [],
  places: [place('bethlehem', [35.2, 31.7]), place('st-george', [-113.6, 37.1]), place('carthage', [-91.1, 40.4]), place('nauvoo', [-91.4, 40.5])],
  events: [
    { id: 'birth', placeId: 'bethlehem', collection: 'nt', year: [-5, -5], title: '탄생' },
    { id: 'martyrdom', placeId: 'carthage', collection: 'history', year: [1844, 1844], title: '순교' },
  ],
  journeys: [],
  hymns: [
    { id: 'far-away', titleKo: '저 멀리', places: [{ placeId: 'st-george', kind: 'written', era: 'history', year: [1869, 1869] }, { placeId: 'bethlehem', kind: 'setting', eventId: 'birth' }] },
    { id: 'wayfaring', titleKo: '나그네', places: [{ placeId: 'carthage', kind: 'history', eventId: 'martyrdom' }] },
  ],
  saints: [{ id: 'c1', year: [1844, 1844], placeIds: ['nauvoo'], eventIds: ['martyrdom'] }],
};

test('a hymn link takes the era and years of its event, else its own era (Task 54)', () => {
  const idx = buildIndex(eraDs);
  const [stg, beth] = eraDs.hymns[0].places;
  assert.equal(hymnLinkEra(idx, stg), 'history');
  assert.equal(hymnLinkEra(idx, beth), 'nt');
  assert.equal(hymnLinkEra(idx, { placeId: 'x' }), 'history');
  // 신약 only: the Bethlehem link shows (it is the nativity's), the St. George one does not
  const nt = st({ collections: new Set(['nt']) });
  assert.deepEqual(placeItems(idx, 'bethlehem', nt).hymns.map(h => h.id), ['far-away']);
  assert.deepEqual(placeItems(idx, 'st-george', nt).hymns, []);
  assert.equal(placeCollection(idx, 'st-george', st()), 'history');
  // the event's years: an era that leaves the nativity out leaves its hymn out too
  assert.deepEqual(placeItems(idx, 'bethlehem', st({ yearRange: [1800, 1900] })).hymns, []);
  assert.deepEqual(placeItems(idx, 'st-george', st({ yearRange: [1800, 1900] })).hymns.map(h => h.id), ['far-away']);
  assert.equal(hymnLinkAt(idx, eraDs.hymns[0], 'bethlehem', nt), beth);
  assert.equal(hymnLinkAt(idx, eraDs.hymns[0], 'st-george', nt), null);
});

test('the index lists hymns and chapters by the event they belong to (Task 54)', () => {
  const idx = buildIndex(eraDs);
  assert.deepEqual(idx.hymnsByEvent.get('birth').map(h => h.id), ['far-away']);
  assert.deepEqual(idx.hymnsByEvent.get('martyrdom').map(h => h.id), ['wayfaring']);
  assert.deepEqual(idx.saintsByEvent.get('martyrdom').map(c => c.id), ['c1']);
  assert.equal(idx.hymnById.get('wayfaring').titleKo, '나그네');
  assert.equal(idx.saintsById.get('c1').year[0], 1844);
  // a place named only by a 「성도들」 chapter is a 교회 역사 place
  assert.equal(placeCollection(idx, 'nauvoo', st()), 'history');
  assert.equal(placeCollection(idx, 'nauvoo', st({ collections: new Set(['ot', 'nt', 'bom']) })), null);
});

test('hymnHost / saintsHost: the card a search pick opens (Task 54)', () => {
  const idx = buildIndex(eraDs);
  assert.deepEqual(hymnHost(idx, eraDs.hymns[0], st()), { placeId: 'st-george', eventId: null, era: 'history' });
  assert.deepEqual(hymnHost(idx, eraDs.hymns[0], st({ collections: new Set(['nt']) })), { placeId: 'bethlehem', eventId: 'birth', era: 'nt' });
  assert.equal(hymnHost(idx, eraDs.hymns[1], st({ collections: new Set(['nt']) })), null);
  // a chapter cited by an event elsewhere opens at its own place when no citing event is set there
  assert.deepEqual(saintsHost(idx, eraDs.saints[0], st()), { placeId: 'nauvoo', eventId: null, era: 'history' });
  const cited = { ...eraDs.saints[0], placeIds: ['carthage'] };
  assert.deepEqual(saintsHost(idx, cited, st()), { placeId: 'carthage', eventId: 'martyrdom', era: 'history' });
  assert.deepEqual(saintsHost(idx, { ...eraDs.saints[0], placeIds: [] }, st()), { placeId: 'carthage', eventId: 'martyrdom', era: 'history' });
  assert.equal(saintsHost(idx, eraDs.saints[0], st({ collections: new Set(['nt']) })), null);
  assert.equal(saintsHost(idx, eraDs.saints[0], st({ yearRange: [1900, 2000] })), null);
});

test('a hymn only in the English hymnbook shows its English number, never a bare Korean "49장"', () => {
  assert.equal(hymnNumberLabel({ numbers: { en: 49 } }), '영어 찬송가 49장 (한국어 찬송가에는 없음)');
  assert.equal(hymnNumberLabel({ numbers: { ko: 16 } }), '16장');
  assert.equal(hymnNumberLabel({ numbers: { hfhc: 1009 } }), '1009번');
  assert.equal(hymnNumberLabel({}), '');
});

test('on disk: hymns and 「성도들」 chapters are attached to events at their own place and of their era', () => {
  const d = loadAllFromDisk('.');
  const idx = buildIndex(d);
  for (const h of d.hymns) {
    for (const l of h.places) {
      assert.ok(l.eventId || l.era, `hymn ${h.id} at ${l.placeId} names neither an event nor an era`);
      if (l.eventId) assert.equal(idx.eventById.get(l.eventId).placeId, l.placeId, `hymn ${h.id}: ${l.eventId}`);
    }
  }
  for (const c of d.saints) for (const id of c.eventIds || []) assert.equal(idx.eventById.get(id).collection, 'history', `${c.id}: ${id}`);
  assert.ok(d.saints.some(c => (c.eventIds || []).length), 'chapters are attached to events');
});

test('a hymn link with no event keeps to its own years; with none it stays out of any era chosen', () => {
  const idx = buildIndex(eraDs);
  const inRange = (range) => placeItems(idx, 'st-george', st({ yearRange: range })).hymns.map(h => h.id);
  assert.deepEqual(inRange([1860, 1870]), ['far-away']);
  assert.deepEqual(inRange([-1000, -500]), []);
  assert.deepEqual(inRange([1900, 2000]), []);
  const undated = buildIndex({ ...eraDs, hymns: [{ id: 'u', places: [{ placeId: 'st-george', kind: 'written', era: 'history' }] }] });
  assert.deepEqual(placeItems(undated, 'st-george', st()).hymns.map(h => h.id), ['u']); // no era chosen: shown
  assert.deepEqual(placeItems(undated, 'st-george', st({ yearRange: [1800, 2000] })).hymns, []);
});

test('on disk: BC 1000–500 shows no 교회 역사 place that only a hymn link names', () => {
  const d = loadAllFromDisk('.');
  const idx = buildIndex(d);
  const state = st({ yearRange: [-1000, -500] });
  const { mapped, unmapped } = visiblePlaces(idx, d, state);
  const shown = [...mapped, ...unmapped].map(p => p.id);
  // a hymn shows in BC 1000–500 only inside an event of those years, never by a link of its own
  for (const id of shown) {
    for (const h of placeItems(idx, id, state).hymns) assert.ok(hymnLinkAt(idx, h, id, state).eventId, `${h.id} at ${id}`);
  }
  for (const id of ['chicago', 'berlin', 'oberndorf-at', 'ensign-peak-ut', 'nauvoo-il']) assert.ok(!shown.includes(id), id);
});

test('relatedEventsAt: an event pinned elsewhere shows on its related place, filtered, without listing that place', () => {
  const d = { ...ds, events: [...ds.events, { id: 'e-rel', placeId: 'jerusalem', relatedPlaceIds: ['lonely'], collection: 'nt', year: [34, 35], title: '관련' }] };
  const idx = buildIndex(d);
  assert.deepEqual(relatedEventsAt(idx, 'lonely', st()).map(e => e.id), ['e-rel']);
  assert.deepEqual(relatedEventsAt(idx, 'lonely', st({ collections: new Set(['ot']) })), []);
  assert.deepEqual(relatedEventsAt(idx, 'rome', st()), []);
  assert.deepEqual(placeItems(idx, 'lonely', st()).events, []); // not an item of the related place
  assert.ok(!visiblePlaces(idx, d, st()).mapped.some(p => p.id === 'lonely'));
});

test('on-disk data: 구스 is the related place of the eunuch (가사), 민 12 (하세롯) and 디르하가 (립나)', () => {
  const d = loadAllFromDisk('.');
  const idx = buildIndex(d);
  const rel = relatedEventsAt(idx, 'cush', st()).map(e => `${e.id}@${e.placeId}`);
  assert.ok(rel.includes('ethiopian-eunuch@gaza'));
  assert.ok(rel.includes('miriam-hazeroth@hazeroth'));
  assert.ok(rel.includes('tirhakah-libnah@libnah')); // 디르하가: pinned where the verses set the scene
  assert.ok(!placeItems(idx, 'cush', st()).events.length);
  assert.ok(!d.places.some(p => p.id === 'garden-of-eden' && p.coord)); // 창 2:13's 구스 is never pinned
});

import { relatedPlacesOf, unplacedEvents } from '../js/core/query.js';
import { revelationsAt } from '../js/core/revelations.js';

test('relatedPlacesOf: the related places of an event in data order, unknown ids skipped', () => {
  const idx = { placeById: new Map([['a', { id: 'a' }], ['b', { id: 'b' }]]) };
  assert.deepEqual(relatedPlacesOf(idx, { relatedPlaceIds: ['b', 'zz', 'a'] }).map(p => p.id), ['b', 'a']);
  assert.deepEqual(relatedPlacesOf(idx, { id: 'x' }), []);
});

test('on-disk data: events drawn in the 교리와 성약 rows or the unplaced list carry their related places', () => {
  const d = loadAllFromDisk('.');
  const idx = buildIndex(d);
  const ev = (id) => d.events.find(e => e.id === id);
  const rel = (id) => relatedPlacesOf(idx, ev(id)).map(p => p.id);
  // drawn whole as a 교리와 성약 row on its own place's card (detail.js), which now lists them
  for (const [id, place] of [['dc-section-125', 'montrose-ia'], ['dc-section-130', 'south-carolina']]) {
    const e = ev(id);
    const row = revelationsAt(d.events, e.placeId).find(r => r.eventId === id);
    assert.ok(row && row.own, `${id} is an own row`);
    assert.ok(rel(id).includes(place), `${id} → ${place}`);
  }
  // no recorded place: drawn in the unplaced list (browse.js)
  const unplaced = unplacedEvents(buildIndex(d), d, st()).map(e => e.id);
  assert.ok(unplaced.includes('dc-section-87'));
  assert.ok(rel('dc-section-87').includes('south-carolina'));
  assert.ok(unplaced.includes('cities-of-refuge'));
  assert.ok(['kedesh', 'shechem', 'hebron', 'bezer', 'ramoth-gilead', 'golan'].every(p => rel('cities-of-refuge').includes(p)));
});

test('on-disk data: the other scriptural names the owner asked for are on their places', () => {
  const d = loadAllFromDisk('.');
  const alts = (id) => (d.places.find(p => p.id === id).altNames || []).map(a => `${a.name} ${a.refs.join(', ')}`);
  assert.ok(alts('gerasenes').includes('가다라 마 8:28'));
  assert.ok(alts('hebron').includes('마므레 창 23:19') && alts('hebron').includes('기럇아르바 창 23:2'));
  // neighbours the passage names, not other names: kind "nearby", on a line of their own
  const near = (id) => (d.places.find(p => p.id === id).altNames || []).filter(a => a.kind === 'nearby').map(a => a.name);
  assert.deepEqual(near('azekah'), ['엘라 골짜기', '소고']);
  assert.deepEqual(near('penuel'), ['얍복 나루']);
  assert.deepEqual(near('aphek'), []); // 안디바드리: Herod's city on the Aphek hill, a true other name
  assert.ok(!alts('dead-sea').some(a => a.startsWith('염해 '))); // already in its name 사해(염해)
  assert.ok(alts('bethany-beyond-jordan').includes('베다바라 니전 10:9')); // the Korean JST of 요 1:28 does not give it
  assert.ok(alts('aphek').includes('안디바드리 행 23:31'));
  assert.ok(alts('jerusalem').includes('살렘 시 76:2')); // shares 매사추세츠주 살렘's name, with a note
});

test('visiblePlaces: worked out once per filter key (the map, the list and the counts ask alike), frozen', () => {
  const idx = buildIndex(ds);
  const st = (o = {}) => ({ collections: new Set(['ot', 'nt']), yearRange: null, query: '', ...o });
  const a = visiblePlaces(idx, ds, st());
  assert.equal(visiblePlaces(idx, ds, st({ collections: new Set(['nt', 'ot']) })), a); // same eras, a new Set
  assert.notEqual(visiblePlaces(idx, ds, st({ query: 'jeru' })), a);
  assert.notEqual(visiblePlaces(idx, ds, st({ yearRange: [-1500, -1200] })), a);
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.mapped));
});
