// Task 66: the temples of old — 솔로몬 · 스룹바벨 · 헤롯 성전 on Mount Moriah, the 커틀랜드 성전 and the 옛 나부 성전.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAllFromDisk } from './helpers.mjs';
import { buildIndex, visiblePlaces, placeCollection } from '../js/core/query.js';
import { searchResults } from '../js/core/search.js';
import { oldTemplesOnMap, yearsOverlap, isOldTemple, isScriptureTemple, templesOnSite, templeYearsLabel } from '../js/core/temples.js';
import { symbolKey } from '../js/core/symbols.js';

const ds = loadAllFromDisk('.');
const index = buildIndex(ds);
const ALL = new Set(ds.collections.map(c => c.id));
const on = (yearRange, o = {}) => ({ temples: true, collections: ALL, yearRange, ...o });
const shown = (s, opts) => oldTemplesOnMap(ds.places, s, opts).map(p => p.id).sort();
const moriah = (s, opts) => oldTemplesOnMap(ds.places, s, opts).filter(p => p.site === 'mount-moriah').map(p => p.id);
const siteTemple = (id) => (index.placeById.get(id) || {}).templeId || null;

test('yearsOverlap: a range meets [built, destroyed | null]; no range is the whole span', () => {
  assert.ok(yearsOverlap([-1005, -587], null));
  assert.ok(yearsOverlap([-1005, -587], [-700, -700]));
  assert.ok(yearsOverlap([-1005, -587], [-587, -500]));
  assert.ok(!yearsOverlap([-1005, -587], [-586, -500]));
  assert.ok(yearsOverlap([1836, null], [2024, 2024]), 'still standing');
  assert.ok(!yearsOverlap([1836, null], [1800, 1835]));
  assert.ok(!yearsOverlap(null, null));
});

test('on disk: the five temples of old, their years and their glyphs', () => {
  const old = ds.places.filter(isOldTemple).map(p => p.id).sort();
  assert.deepEqual(old, ['herods-temple', 'kirtland-temple', 'nauvoo-temple-1846', 'solomons-temple', 'zerubbabels-temple']);
  const by = (id) => index.placeById.get(id);
  assert.deepEqual(by('solomons-temple').years, [-1005, -587]);
  assert.deepEqual(by('zerubbabels-temple').years, [-515, -17]);
  assert.deepEqual(by('herods-temple').years, [-17, 70]);
  assert.deepEqual(by('kirtland-temple').years, [1836, null]);
  assert.deepEqual(by('nauvoo-temple-1846').years, [1845, 1848]); // in use for the ordinances from December 1845 (review m5)
  // the three on Mount Moriah stand there one after another, on its point
  for (const id of ['solomons-temple', 'zerubbabels-temple', 'herods-temple']) assert.deepEqual(by(id).coord, by('mount-moriah').coord, id);
  // scripture times: their own glyph; the restored Church's: the temple outline
  for (const id of ['solomons-temple', 'zerubbabels-temple', 'herods-temple']) {
    assert.ok(isScriptureTemple(by(id)), id);
    assert.match(symbolKey(by(id), 2), /-old$/, id);
  }
  for (const id of ['kirtland-temple', 'nauvoo-temple-1846', 'st-george-ut']) assert.equal(symbolKey(by(id), 2), 'temple-2', id);
  // the old Nauvoo temple stands where today's Nauvoo Illinois Temple was rebuilt
  assert.equal(by(by('nauvoo-temple-1846').site).templeId, 'nauvoo-illinois');
});

test('the latest of the Mount Moriah temples meeting the range is drawn, one at a time (coordinator ruling)', () => {
  assert.deepEqual(moriah(on(null)), ['herods-temple'], 'whole span');
  assert.deepEqual(moriah(on([-700, -700])), ['solomons-temple'], 'BC 700');
  assert.deepEqual(moriah(on([-300, -300])), ['zerubbabels-temple'], 'BC 300');
  assert.deepEqual(moriah(on([30, 30])), ['herods-temple'], 'AD 30');
  assert.deepEqual(moriah(on([-1100, -600])), ['solomons-temple']);
  assert.deepEqual(moriah(on([-600, -400])), ['zerubbabels-temple'], 'the latest of two');
  assert.deepEqual(moriah(on([-560, -540])), [], 'between the fall and the rebuilding');
  assert.deepEqual(moriah(on([1840, 1840])), []);
});

test('visibility: the 「성전」 switch, the years, the collections', () => {
  assert.deepEqual(shown(on(null, { temples: false })), []);
  assert.deepEqual(shown(on([1835, 1835])), []);
  assert.deepEqual(shown(on([1840, 1840])), ['kirtland-temple']);
  assert.deepEqual(shown(on([1846, 1846])), ['kirtland-temple', 'nauvoo-temple-1846']);
  assert.deepEqual(shown(on([1845, 1845])), ['kirtland-temple', 'nauvoo-temple-1846']);
  assert.deepEqual(shown(on([1844, 1844])), ['kirtland-temple']);
  assert.deepEqual(shown(on([1900, 1900])), ['kirtland-temple']);
  assert.deepEqual(shown(on([30, 30], { collections: new Set(['ot']) })), []);
  assert.deepEqual(shown(on([-700, -700], { collections: new Set(['ot']) })), ['solomons-temple']);
});

test('a rebuilt temple of today drawn on the site is the latest there: the old one steps back', () => {
  const drawn = new Set(['nauvoo-illinois']);
  assert.deepEqual(shown(on(null), { drawn, siteTemple }), ['herods-temple', 'kirtland-temple']);
  assert.deepEqual(shown(on(null), { drawn: new Set(), siteTemple }), ['herods-temple', 'kirtland-temple', 'nauvoo-temple-1846']);
  assert.deepEqual(shown(on([1846, 1846]), { drawn: new Set(), siteTemple }), ['kirtland-temple', 'nauvoo-temple-1846']);
});

test('with a journey open: its years, near a stop or at a site its stops name', () => {
  const jer = { year: [-627, -585], coords: [index.placeById.get('jerusalem').coord], placeIds: ['jerusalem'] };
  assert.deepEqual(shown(on([1840, 1840]), { journey: jer }), ['solomons-temple'], 'the journey\'s years, not the ruler\'s');
  const far = { year: [-627, -585], coords: [index.placeById.get('babylon').coord], placeIds: ['babylon'] };
  assert.deepEqual(shown(on(null), { journey: far }), [], 'no stop near');
  const site = { year: [1836, 1838], coords: [[0, 0]], placeIds: ['kirtland-oh'] };
  assert.deepEqual(shown(on(null), { journey: site }), ['kirtland-temple'], 'a stop at its site');
  const paul = { year: [57, 57], coords: [index.placeById.get('jerusalem').coord], placeIds: ['jerusalem'] };
  assert.deepEqual(shown(on(null), { journey: paul }), ['herods-temple']);
  assert.deepEqual(shown(on(null), { journey: { year: null, coords: [], placeIds: [] } }), []);
  assert.deepEqual(shown(on(null, { temples: false }), { journey: paul }), []);
});

test('colour rule: a temple of old is drawn in its own collection colour, whatever the filters', () => {
  for (const [id, c] of [['solomons-temple', 'ot'], ['zerubbabels-temple', 'ot'], ['herods-temple', 'nt'], ['kirtland-temple', 'history'], ['nauvoo-temple-1846', 'history']]) {
    assert.equal(placeCollection(index, id, on(null)), c, id);
    assert.equal(placeCollection(index, id, on([1900, 1900])), c, `${id} at 1900`);
  }
});

test('the list and the search find every temple of old, whatever the ruler', () => {
  for (const range of [null, [-700, -700], [30, 30], [1900, 1900]]) {
    const ids = visiblePlaces(index, ds, { collections: ALL, yearRange: range, query: '' }).mapped.map(p => p.id);
    for (const id of ['solomons-temple', 'zerubbabels-temple', 'herods-temple', 'kirtland-temple', 'nauvoo-temple-1846']) assert.ok(ids.includes(id), `${id} at ${range}`);
    const rows = searchResults(index, ds, { collections: ALL, yearRange: range, query: '성전' }, { limit: 500 }).filter(r => r.type === 'place').map(r => r.id);
    for (const id of ['solomons-temple', 'zerubbabels-temple', 'herods-temple']) assert.ok(rows.includes(id), `search ${id} at ${range}`);
  }
  const ot = visiblePlaces(index, ds, { collections: new Set(['nt']), yearRange: null, query: '' }).mapped.map(p => p.id);
  assert.ok(!ot.includes('solomons-temple') && ot.includes('herods-temple'), 'an era switched off hides its temples');
});

test('each Mount Moriah card names all three in order; the years read as the card shows them', () => {
  const by = (id) => index.placeById.get(id);
  for (const id of ['solomons-temple', 'zerubbabels-temple', 'herods-temple']) {
    assert.deepEqual(templesOnSite(ds.places, by(id)).map(p => p.id), ['solomons-temple', 'zerubbabels-temple', 'herods-temple'], id);
  }
  assert.deepEqual(templesOnSite(ds.places, by('kirtland-temple')).map(p => p.id), ['kirtland-temple']);
  assert.deepEqual(templesOnSite(ds.places, by('jerusalem')), []);
  assert.equal(templeYearsLabel(by('solomons-temple')), 'BC 1005년경 – BC 587년');
  assert.equal(templeYearsLabel(by('herods-temple')), 'BC 17년 – 70년');
  assert.equal(templeYearsLabel(by('kirtland-temple')), '1836년 – 오늘날까지 서 있음');
});

test('the temple events moved to the temples, and their city or mountain still lists them as related', () => {
  const at = (id) => ds.events.filter(e => e.placeId === id).map(e => e.id).sort();
  assert.ok(at('solomons-temple').includes('temple-dedication-solomon'));
  assert.ok(at('zerubbabels-temple').includes('second-temple-completed'));
  assert.ok(at('herods-temple').includes('zacharias-temple'));
  assert.ok(at('kirtland-temple').includes('dc-kirtland-temple-keys'));
  assert.ok(at('nauvoo-temple-1846').includes('dc-nauvoo-temple-dedication'));
  // every event on a temple of old falls within its years (undated ones aside), and names the place it left
  for (const p of ds.places.filter(isOldTemple)) {
    for (const e of ds.events.filter(x => x.placeId === p.id)) {
      if (e.year) assert.ok(yearsOverlap(p.years, e.year), `${e.id} in ${p.id}`);
      assert.ok((e.relatedPlaceIds || []).length, `${e.id} related`);
    }
  }
  // the building of a temple stays on its site (before the temple stood)
  assert.equal(index.eventById.get('solomon-temple').placeId, 'mount-moriah');
  assert.equal(index.eventById.get('return-temple-foundation').placeId, 'jerusalem');
});

test('the lift: a temple of old on another drawn place\'s point is lifted while they would overlap', async () => {
  const { templeLiftZooms, oldTempleMarks } = await import('../js/core/temples.js');
  const by = (id) => index.placeById.get(id);
  // on the very point: always; beside 예루살렘 (~350 m): until about z12–13; far: never
  assert.equal(templeLiftZooms([by('kirtland-temple')], [by('kirtland-oh')]).get('kirtland-temple'), 99);
  assert.equal(templeLiftZooms([by('herods-temple')], [by('mount-moriah')]).get('herods-temple'), 99);
  const jz = templeLiftZooms([by('herods-temple')], [by('jerusalem')]).get('herods-temple');
  assert.ok(jz >= 11 && jz <= 14, String(jz));
  assert.equal(templeLiftZooms([by('herods-temple')], [by('babylon')]).size, 0);
  // the marks for the place layer: hidden, kept with a journey, and a lift for every temple of old (shown or not)
  const mapped = [by('jerusalem'), by('mount-moriah'), by('solomons-temple'), by('herods-temple'), by('kirtland-oh'), by('kirtland-temple')];
  const m = oldTempleMarks(mapped, [by('herods-temple')]);
  assert.deepEqual([...m.hidden].sort(), ['kirtland-temple', 'solomons-temple']);
  assert.equal(m.kept, null);
  assert.equal(m.liftz.get('solomons-temple'), 99, 'a hidden one, opened from the list, is ringed where its mark stands');
  assert.equal(m.liftz.get('kirtland-temple'), 99);
  // with a journey open only its stops count as neighbours
  const j = oldTempleMarks(mapped, [by('herods-temple')], new Set(['jerusalem']));
  assert.deepEqual([...j.kept], ['herods-temple']);
  assert.ok(j.liftz.get('herods-temple') < 99);
  assert.equal(j.liftz.get('kirtland-temple'), undefined);
});
