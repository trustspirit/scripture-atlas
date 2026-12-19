import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prophetRows, prophetErrors, spanLabel, prophetKey, isProphetCurrent } from '../js/core/prophets.js';
import { buildIndex } from '../js/core/query.js';
import { loadAllFromDisk } from './helpers.mjs';

const place = (id, coord = [0, 0]) => ({ id, nameKo: id, coord });
const ev = (id, placeId, y) => ({ id, placeId, collection: 'history', year: [y, y] });
const mini = () => {
  const ds = {
    places: [place('a'), place('b'), place('lost', null)],
    events: [ev('e1', 'a', 1900), ev('e2', 'b', 1850), ev('e3', null, 1860), ev('e4', 'lost', 1870)],
    journeys: [], hymns: [], saints: [],
    people: [
      { id: 'p2', nameKo: '둘', nameEn: 'Two', collections: ['history'], life: [1900, null], eventIds: ['e1'] },
      { id: 'p1', nameKo: '하나', nameEn: 'One', collections: ['history'], life: [1800, 1880], eventIds: ['e1', 'e2', 'e3', 'e4', 'gone'] },
    ],
    prophets: [
      { personId: 'p2', n: 2, presidency: [1950, null], birthPlaceId: 'a' },
      { personId: 'p1', n: 1, presidency: [1850, 1880], birthPlaceId: 'b' },
      { personId: 'nobody', n: 3, presidency: [1990, 2000], birthPlaceId: 'a' },
    ],
  };
  return { ds, index: buildIndex(ds) };
};
const state = (patch = {}) => ({ collections: new Set(['history']), yearRange: null, ...patch });
/** The 18 Presidents on disk, in order: each person with his group fields. */
const onDisk = (ds) => prophetRows(ds, buildIndex(ds), state()).map(r => r.prophet);

test('prophetRows: in order, each with his placed events oldest first', () => {
  const { ds, index } = mini();
  const rows = prophetRows(ds, index, state());
  assert.deepEqual(rows.map(r => r.prophet.id), ['p1', 'p2']);
  // e3 (no place) and the unknown id drop out; e4 stays (its place exists, even off the map)
  assert.deepEqual(rows[0].stops.map(s => s.event.id), ['e2', 'e4', 'e1']);
  assert.equal(rows[0].birthPlace.id, 'b');
  // the person with the group's fields on it; a group entry with no person drops out
  assert.equal(rows[0].prophet.nameKo, '하나');
  assert.equal(rows[0].prophet.n, 1);
  assert.equal(rows.length, 2);
});

test('prophetRows: hidden with the history collection off; era range filters by life (open end = still living)', () => {
  const { ds, index } = mini();
  assert.deepEqual(prophetRows(ds, index, state({ collections: new Set(['ot']) })), []);
  assert.deepEqual(prophetRows(ds, index, state({ yearRange: [1890, 2000] })).map(r => r.prophet.id), ['p2']);
  assert.deepEqual(prophetRows(ds, index, state({ yearRange: [2100, 2200] })).map(r => r.prophet.id), ['p2']);
  assert.deepEqual(prophetRows(ds, index, state({ yearRange: [1700, 1799] })), []);
  assert.deepEqual(prophetRows({ ...ds, prophets: undefined }, index, state()), []);
});

test('isProphetCurrent: only the clicked row or chip is current, not every row on the same place', () => {
  // seven presidents were born in the Salt Lake Valley: clicking Kimball's name must not mark Grant's, nor Young's 1847 chip
  const kimball = prophetKey('prophet-spencer-w-kimball');
  const grant = prophetKey('prophet-heber-j-grant');
  const youngArrival = prophetKey('prophet-brigham-young', 'dc-salt-lake-arrival');
  assert.equal(youngArrival, 'prophet-brigham-young:dc-salt-lake-arrival');
  const pick = { key: kimball, placeId: 'salt-lake-valley' };
  assert.equal(isProphetCurrent(pick, kimball, 'salt-lake-valley', 'salt-lake-valley'), true);
  assert.equal(isProphetCurrent(pick, grant, 'salt-lake-valley', 'salt-lake-valley'), false);
  assert.equal(isProphetCurrent(pick, youngArrival, 'salt-lake-valley', 'salt-lake-valley'), false);
  // the place was changed elsewhere (map, search): nothing in the group is current
  assert.equal(isProphetCurrent(pick, kimball, 'salt-lake-valley', 'provo-ut'), false);
  assert.equal(isProphetCurrent(null, kimball, 'salt-lake-valley', 'salt-lake-valley'), false);
  // the same event chip under two presidents (Laie temple) stays apart by president
  const laie = { key: prophetKey('prophet-joseph-f-smith', 'dc-laie-temple'), placeId: 'laie-hi' };
  assert.equal(isProphetCurrent(laie, prophetKey('prophet-heber-j-grant', 'dc-laie-temple'), 'laie-hi', 'laie-hi'), false);
});

test('on disk: no two presidents share a row key, and Salt Lake births say 솔트레이크시티', () => {
  const ds = loadAllFromDisk('.');
  const ps = onDisk(ds);
  const keys = ps.flatMap(p => [prophetKey(p.id), ...p.eventIds.map(e => prophetKey(p.id, e))]);
  assert.equal(new Set(keys).size, keys.length);
  const slc = ps.filter(p => p.birthPlaceId === 'salt-lake-valley');
  assert.equal(slc.length, 7);
  for (const p of slc) assert.equal(p.birthLabel, '솔트레이크시티', p.id);
});

test('spanLabel: closed and open spans', () => {
  assert.equal(spanLabel([1805, 1844]), '1805–1844');
  assert.equal(spanLabel([1932, null]), '1932–');
});

test('prophetErrors: numbering, spans, the person it points at and nothing of the person in the group', () => {
  const person = { id: 'p', nameKo: '가', nameEn: 'A', life: [1800, 1880], eventIds: ['e1'], url: 'https://www.churchofjesuschrist.org/learn/x?lang=kor' };
  const ok = { personId: 'p', n: 1, presidency: [1850, 1880], birthPlaceId: 'a' };
  const ids = (p = person) => ({ placeIds: new Set(['a']), personById: new Map([[p.id, p]]) });
  assert.deepEqual(prophetErrors([ok], ids()), []);
  assert.deepEqual(prophetErrors([{ ...ok, personId: 'q' }], ids()), ['unknown person: q in prophets']);
  assert.deepEqual(prophetErrors([{ ...ok, summary: 's' }], ids()), ['prophet p: summary belongs in data/people.json']);
  assert.deepEqual(prophetErrors([{ ...ok, birthPlaceId: 'z' }], ids()), ['unknown birthPlaceId: z in p']);
  assert.deepEqual(prophetErrors([{ ...ok, presidency: [1790, 1880] }], ids()), ['presidency outside life: p']);
  assert.deepEqual(prophetErrors([{ ...ok, presidency: [1850, null] }], ids()), ['presidency outside life: p']);
  assert.deepEqual(prophetErrors([{ ...ok, presidency: [1850, null] }], ids({ ...person, life: [1800, null] })), []);
  assert.deepEqual(prophetErrors([{ ...ok, n: 2 }], ids()), ['prophet numbers must run 1..N']);
  assert.deepEqual(prophetErrors([ok, ok], ids()), ['duplicate prophet: p', 'invalid n: p', 'prophet numbers must run 1..N']);
  assert.deepEqual(prophetErrors([ok], ids({ ...person, url: 'https://example.com' })), ['invalid url: p']);
  assert.deepEqual(prophetErrors([ok], ids({ ...person, eventIds: [] })), ['no eventIds: p']);
  assert.deepEqual(prophetErrors([{ ...ok, birthLabel: '' }], ids()), ['invalid birthLabel: p']);
});

test('on disk: 18 Presidents of the Church in order, each born at his birthplace with a birth event there', () => {
  const ds = loadAllFromDisk('.');
  const ps = onDisk(ds);
  assert.equal(ps.length, 18);
  assert.deepEqual(ps.map(p => p.nameKo).slice(0, 3), ['조셉 스미스', '브리검 영', '존 테일러']);
  assert.equal(ps[17].nameKo, '댈린 에이치 옥스');
  const byId = new Map(ds.events.map(e => [e.id, e]));
  const placeById = new Map(ds.places.map(p => [p.id, p]));
  for (const p of ps) {
    assert.ok(placeById.get(p.birthPlaceId).coord, `${p.id} birthplace on the map`);
    const births = p.eventIds.map(id => byId.get(id)).filter(e => e.placeId === p.birthPlaceId && e.year[0] === p.life[0]);
    assert.equal(births.length, 1, `${p.id} has one birth event at his birthplace`);
  }
  // successive presidencies do not overlap
  for (let i = 1; i < ps.length; i++) assert.ok(ps[i].presidency[0] >= ps[i - 1].presidency[1], ps[i].id);
});

test('on disk: the Joseph Smith life journey shares the family-move legs and links that journey', () => {
  const ds = loadAllFromDisk('.');
  const j = ds.journeys.find(x => x.id === 'js-life');
  assert.deepEqual(j.related, ['pgp-smith-family-move']);
  assert.deepEqual(j.stops.map(s => s.placeId), ['sharon-vt', 'lebanon-nh', 'norwich-vt', 'palmyra-ny', 'harmony-pa', 'fayette-ny',
    'kirtland-oh', 'far-west-mo', 'liberty-mo', 'nauvoo-il', 'carthage-il']);
  const move = ds.journeys.find(x => x.id === 'pgp-smith-family-move');
  // resolved at load: the Norwich → Palmyra leg is the family move's own route object
  assert.equal(j.stops[2].via, move.stops[2].via);
});

test('on disk: prophets carry the events about them (audit 2026-12-20)', () => {
  const prophets = onDisk(loadAllFromDisk('.'));
  const want = {
    'david-o-mckay': ['dom-birth-huntsville', 'dc-mckay-scotland-1897', 'dom-swiss-temple'],
    'lorenzo-snow': ['ls-birth-mantua', 'dc-italy-dedicated', 'dc-ella-jensen-1891', 'dc-snow-tithing-st-george'],
    'ezra-taft-benson': ['etb-birth-whitney', 'dc-benson-relief', 'dc-benson-agriculture-1953'],
    'gordon-b-hinckley': ['gbh-birth-slc', 'dc-hinckley-british-mission', 'dc-seoul-temple', 'dc-nauvoo-temple-rebuilt'],
  };
  // each keeps these (step 3 adds more of their life around them)
  for (const [id, ids] of Object.entries(want)) for (const e of ids) assert.ok(prophets.find(p => p.id === id).eventIds.includes(e), `${id}: ${e}`);
});

test('a group entry may pick the events its row shows (a subset of the person’s); else the row shows them all', () => {
  const { ds, index } = mini();
  ds.prophets[1] = { ...ds.prophets[1], eventIds: ['e2'] };
  const rows = prophetRows(ds, index, state());
  assert.deepEqual(rows[0].stops.map(s => s.event.id), ['e2']);
  assert.deepEqual(rows[1].stops.map(s => s.event.id), ['e1']);
  const person = { id: 'p', nameKo: '가', nameEn: 'A', life: [1800, 1880], eventIds: ['e1', 'e2'], url: 'https://www.churchofjesuschrist.org/learn/x?lang=kor' };
  const ids = { placeIds: new Set(['a']), personById: new Map([['p', person]]) };
  const ok = { personId: 'p', n: 1, presidency: [1850, 1880], birthPlaceId: 'a' };
  assert.deepEqual(prophetErrors([{ ...ok, eventIds: ['e2'] }], ids), []);
  assert.deepEqual(prophetErrors([{ ...ok, eventIds: ['e9'] }], ids), ['prophet p: event e9 is not the person’s']);
});

test('on disk: the 후기의 선지자 rows show the events picked for them (Joseph Smith 7, not all 64)', () => {
  const ds = loadAllFromDisk('.');
  const rows = prophetRows(ds, buildIndex(ds), state());
  const js = rows.find(r => r.prophet.id === 'joseph-smith');
  assert.ok(js.stops.length <= 7, `${js.stops.length} chips`);
  // a life of birth to death is about 8–10 events; more than that is a person's whole list drawn by mistake
  for (const r of rows) assert.ok(r.stops.length <= 10, `${r.prophet.id}: ${r.stops.length}`);
});
