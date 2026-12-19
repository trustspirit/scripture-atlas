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
    prophets: [
      { id: 'p2', n: 2, nameKo: '둘', nameEn: 'Two', life: [1900, null], presidency: [1950, null], birthPlaceId: 'a', eventIds: ['e1'] },
      { id: 'p1', n: 1, nameKo: '하나', nameEn: 'One', life: [1800, 1880], presidency: [1850, 1880], birthPlaceId: 'b', eventIds: ['e1', 'e2', 'e3', 'e4', 'gone'] },
    ],
  };
  return { ds, index: buildIndex(ds) };
};
const state = (patch = {}) => ({ collections: new Set(['history']), yearRange: null, ...patch });

test('prophetRows: in order, each with his placed events oldest first', () => {
  const { ds, index } = mini();
  const rows = prophetRows(ds, index, state());
  assert.deepEqual(rows.map(r => r.prophet.id), ['p1', 'p2']);
  // e3 (no place) and the unknown id drop out; e4 stays (its place exists, even off the map)
  assert.deepEqual(rows[0].stops.map(s => s.event.id), ['e2', 'e4', 'e1']);
  assert.equal(rows[0].birthPlace.id, 'b');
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
  const keys = ds.prophets.flatMap(p => [prophetKey(p.id), ...p.eventIds.map(e => prophetKey(p.id, e))]);
  assert.equal(new Set(keys).size, keys.length);
  const slc = ds.prophets.filter(p => p.birthPlaceId === 'salt-lake-valley');
  assert.equal(slc.length, 7);
  for (const p of slc) assert.equal(p.birthLabel, '솔트레이크시티', p.id);
});

test('spanLabel: closed and open spans', () => {
  assert.equal(spanLabel([1805, 1844]), '1805–1844');
  assert.equal(spanLabel([1932, null]), '1932–');
});

test('prophetErrors: names, numbering, spans and the ids it points at', () => {
  const ok = {
    id: 'p', n: 1, nameKo: '가', nameEn: 'A', life: [1800, 1880], presidency: [1850, 1880], birthPlaceId: 'a',
    eventIds: ['e1'], url: 'https://www.churchofjesuschrist.org/learn/x?lang=kor', sources: [{ label: 'x', url: 'https://x' }],
  };
  const ids = { placeIds: new Set(['a']), eventIds: new Set(['e1']), journeyIds: new Set(['j']) };
  assert.deepEqual(prophetErrors([ok], ids), []);
  assert.deepEqual(prophetErrors([{ ...ok, journeyIds: ['j'] }], ids), []);
  assert.deepEqual(prophetErrors([{ ...ok, birthPlaceId: 'z' }], ids), ['unknown birthPlaceId: z in p']);
  assert.deepEqual(prophetErrors([{ ...ok, eventIds: ['nope'] }], ids), ['unknown event: nope in p']);
  assert.deepEqual(prophetErrors([{ ...ok, journeyIds: ['nope'] }], ids), ['unknown journey: nope in p']);
  assert.deepEqual(prophetErrors([{ ...ok, presidency: [1790, 1880] }], ids), ['presidency outside life: p']);
  assert.deepEqual(prophetErrors([{ ...ok, presidency: [1850, null] }], ids), ['presidency outside life: p']);
  assert.deepEqual(prophetErrors([{ ...ok, life: [1800, null], presidency: [1850, null] }], ids), []);
  assert.deepEqual(prophetErrors([{ ...ok, n: 2 }], ids), ['prophet numbers must run 1..N']);
  assert.deepEqual(prophetErrors([ok, { ...ok, id: 'q' }], ids), ['invalid n: q', 'prophet numbers must run 1..N']);
  assert.deepEqual(prophetErrors([{ ...ok, url: 'https://example.com' }], ids), ['invalid url: p']);
  assert.deepEqual(prophetErrors([{ ...ok, sources: [] }], ids), ['no sources: p']);
  assert.deepEqual(prophetErrors([{ ...ok, birthLabel: '' }], ids), ['invalid birthLabel: p']);
});

test('on disk: 18 Presidents of the Church in order, each born at his birthplace with a birth event there', () => {
  const ds = loadAllFromDisk('.');
  const ps = ds.prophets.slice().sort((a, b) => a.n - b.n);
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
  const { prophets } = loadAllFromDisk('.');
  const want = {
    'prophet-david-o-mckay': ['dom-birth-huntsville', 'dc-mckay-scotland-1897', 'dom-swiss-temple'],
    'prophet-lorenzo-snow': ['ls-birth-mantua', 'dc-italy-dedicated', 'dc-ella-jensen-1891', 'dc-snow-tithing-st-george'],
    'prophet-ezra-taft-benson': ['etb-birth-whitney', 'dc-benson-relief', 'dc-benson-agriculture-1953'],
    'prophet-gordon-b-hinckley': ['gbh-birth-slc', 'dc-hinckley-british-mission', 'dc-seoul-temple', 'dc-nauvoo-temple-rebuilt'],
  };
  for (const [id, ids] of Object.entries(want)) assert.deepEqual(prophets.find(p => p.id === id).eventIds, ids, id);
});
