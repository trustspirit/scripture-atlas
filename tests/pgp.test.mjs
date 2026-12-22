// Task 39: Pearl of Great Price content — shared legs (legOf), related journeys, events with no recorded place.
// Task 44: no pgp collection; its items sit in 구약 / 신약 / 교회 역사 by era, the same-story ones merged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../js/core/validate.js';
import { legOfError, resolveSharedLegs } from '../js/core/journey.js';
import { buildIndex, unplacedEvents, relatedJourneys, visiblePlaces } from '../js/core/query.js';
import { searchResults } from '../js/core/search.js';
import { importanceScores } from '../js/core/symbols.js';
import { loadAllFromDisk } from './helpers.mjs';

const src = [{ label: 's', url: 'https://example.com' }];
const place = (id, coord = [35, 31]) => ({
  id, nameKo: id, nameEn: id, kind: 'city', coord, certainty: coord ? 'known' : 'unknown', summary: '', background: '', sources: src,
});
const ot = {
  id: 'ot-a', collection: 'ot', title: 'a', year: [-10, -9], certainty: 'known', sources: src,
  stops: [{ placeId: 'a', via: [[35.5, 31.5]], mode: 'land' }, { placeId: 'b' }],
};
const pgp = (stop0 = {}) => ({
  id: 'pgp-a', collection: 'nt', title: 'a', year: [-10, -9], certainty: 'known', sources: src, related: ['ot-a'],
  stops: [{ placeId: 'a', legOf: { journey: 'ot-a', from: 'a' }, ...stop0 }, { placeId: 'b' }],
});
const ds = (o = {}) => ({
  collections: [{ id: 'ot', nameKo: '구약', color: '#000' }, { id: 'nt', nameKo: '신약', color: '#111' }],
  places: [place('a'), place('b', [36, 32]), place('u', null)],
  events: [], journeys: [ot, pgp()], hymns: [], saints: [], ...o,
});
const has = (errs, s) => errs.some(e => e.includes(s));

test('legOf copies the shared leg route at load, leaving the data untouched', () => {
  const [, j] = resolveSharedLegs([ot, pgp()]);
  assert.deepEqual(j.stops[0].via, ot.stops[0].via);
  assert.equal(j.stops[0].mode, 'land');
  assert.equal(pgp().stops[0].via, undefined);
  assert.equal(resolveSharedLegs([ot])[0], ot); // journeys without legOf pass through as-is
});

test('validator accepts a shared leg (raw or resolved) and rejects a mismatched one', () => {
  assert.deepEqual(validate(ds()), []);
  assert.deepEqual(validate(ds({ journeys: resolveSharedLegs([ot, pgp()]) })), []);
  const byId = new Map([[ot.id, ot]]);
  const other = (stops) => ({ ...pgp(), stops });
  const lo = (journey, from) => ({ journey, from });
  assert.equal(legOfError(other([{ placeId: 'b', legOf: lo('ot-a', 'b') }, { placeId: 'b' }]), 0, byId), 'different leg');
  assert.equal(legOfError(other([{ placeId: 'a', legOf: lo('ot-a', 'a') }, { placeId: 'u' }]), 0, byId), 'different leg');
  assert.equal(legOfError(other([{ placeId: 'a', legOf: lo('ot-a', 'b') }, { placeId: 'b' }]), 0, byId), 'from is not this stop');
  assert.equal(legOfError(other([{ placeId: 'a', legOf: lo('x', 'a') }, { placeId: 'b' }]), 0, byId), 'unknown journey');
  assert.equal(legOfError(other([{ placeId: 'a', legOf: { journey: 'ot-a', stop: 0 } }, { placeId: 'b' }]), 0, byId), 'malformed');
  // found by places, not position: a stop inserted before the leg in the other journey does not break it
  const moved = { ...ot, stops: [{ placeId: 'u' }, ...ot.stops] };
  assert.equal(legOfError(other([{ placeId: 'a', legOf: lo('ot-a', 'a') }, { placeId: 'b' }]), 0, new Map([[ot.id, moved]])), null);
  assert.deepEqual(resolveSharedLegs([moved, pgp()])[1].stops[0].via, ot.stops[0].via);
  assert.ok(has(validate(ds({ journeys: [ot, pgp({ via: [[1, 1]] })] })), 'invalid legOf: pgp-a#0 (own route too)'));
});

test('related must name other existing journeys; relatedJourneys works both ways', () => {
  assert.ok(has(validate(ds({ journeys: [ot, { ...pgp(), related: ['nope'] }] })), 'invalid related: journey pgp-a'));
  assert.ok(has(validate(ds({ journeys: [ot, { ...pgp(), related: ['pgp-a'] }] })), 'invalid related: journey pgp-a'));
  const js = [ot, pgp()];
  assert.deepEqual(relatedJourneys(js[1], js).map(j => j.id), ['ot-a']);
  assert.deepEqual(relatedJourneys(js[0], js).map(j => j.id), ['pgp-a']);
});

test('an event with no recorded place needs refs, is listed apart, and opens its ref from search', () => {
  const ev = { id: 'v', placeId: null, collection: 'ot', year: null, title: '해와 별', text: '', refs: ['아브 3:1–4'], sources: src };
  assert.deepEqual(validate(ds({ events: [ev] })), []);
  assert.ok(has(validate(ds({ events: [{ ...ev, refs: [] }] })), 'unplaced event needs refs: v'));
  const d = ds({ events: [ev] });
  const index = buildIndex(d);
  const state = { collections: new Set(['ot', 'nt']), yearRange: null, query: '' };
  assert.deepEqual(unplacedEvents(buildIndex(d), d, state).map(e => e.id), ['v']);
  assert.deepEqual(unplacedEvents(buildIndex(d), d, { ...state, collections: new Set(['nt']) }), []);
  assert.deepEqual(unplacedEvents(buildIndex(d), d, { ...state, query: '아브라함서' }).map(e => e.id), ['v']);
  assert.deepEqual(unplacedEvents(buildIndex(d), d, { ...state, query: '값진 진주' }).map(e => e.id), ['v']);
  assert.deepEqual(unplacedEvents(buildIndex(d), d, { ...state, query: '아브 3' }).map(e => e.id), ['v']);
  assert.deepEqual(unplacedEvents(buildIndex(d), d, { ...state, query: '모세' }), []);
  assert.equal(index.eventsByPlace.has(null), false);
  assert.equal(importanceScores(d).has(null), false);
  const [r] = searchResults(index, d, { ...state, query: '해와' });
  assert.equal(r.placeId, null);
  assert.equal(r.meta, '아브 3:1–4 · 장소 기록 없음');
  assert.equal(r.url, 'https://www.churchofjesuschrist.org/study/scriptures/pgp/abr/3?lang=kor&id=p1#p1');
});

test('on disk: the 아브라함서 journey is one with the 창세기 journey; 옐손 stays unplaced', () => {
  const d = loadAllFromDisk('.');
  assert.equal(d.journeys.some(x => x.id === 'pgp-abraham'), false);
  const o = d.journeys.find(x => x.id === 'ot-abraham');
  assert.equal(o.collection, 'ot');
  assert.equal(o.related, undefined);
  assert.equal(o.stops.some(s => s.legOf), false);
  assert.deepEqual(o.stops.slice(0, 5).map(s => s.placeId), ['ur', 'haran', 'shechem', 'bethel', 'egypt']);
  assert.deepEqual(o.stops.slice(0, 5).map(s => s.eventId), ['abraham-ur', 'abraham-haran', 'abraham-shechem', 'abraham-bethel', 'abraham-egypt']);
  assert.match(o.stops[1].legNote, /옐손/);
  assert.ok(o.sources.some(s => s.url.includes('/pgp/abr/2')));
  assert.ok(o.videos.some(v => v.youtubeId === 'juOavkIqNng'));
  const placeById = new Map(d.places.map(p => [p.id, p]));
  for (const id of ['jershon-abraham', 'moses-high-mountain', 'land-of-cainan', 'mahujah', 'mount-simeon', 'zion-city-of-enoch']) {
    assert.equal(placeById.get(id).coord, null, id);
  }
});

test('on disk: the same-story events are merged (refs, sources and videos in one), Abraham-only ones kept', () => {
  const d = loadAllFromDisk('.');
  const ev = new Map(d.events.map(e => [e.id, e]));
  for (const id of ['abraham-ur-pgp', 'abraham-haran-pgp', 'abraham-shechem-pgp', 'abraham-bethel-pgp', 'abraham-egypt-pgp', 'js-matthew-olivet']) {
    assert.equal(ev.has(id), false, id);
  }
  const refs = (id) => ev.get(id).refs;
  assert.deepEqual(refs('abraham-ur'), ['창 11:27–31', '아브 1:1', '아브 1:20', '아브 2:3–4']);
  assert.deepEqual(refs('abraham-haran'), ['창 11:31–32', '창 12:1–5', '아브 2:4–5', '아브 2:14–15']);
  assert.deepEqual(refs('abraham-shechem'), ['창 12:6–7', '아브 2:18–19']);
  assert.deepEqual(refs('abraham-bethel'), ['창 12:8', '아브 2:20']);
  assert.deepEqual(refs('abraham-egypt'), ['창 12:10–20', '아브 2:21']);
  assert.deepEqual(refs('olivet-discourse'), ['마 24:1–3', '막 13:3–4', '조마 1:1–4']);
  assert.match(ev.get('abraham-haran').text, /육십이 세/);
  assert.match(ev.get('abraham-shechem').text, /네 자손에게 내가 이 땅을 주리라/);
  assert.match(ev.get('olivet-discourse').text, /조셉 스미스—마태는 1831년/);
  assert.equal(ev.get('olivet-discourse').videos.length, 1);
  assert.ok(ev.get('abraham-ur').videos.some(v => v.youtubeId === 'y1b00E9fwSw'));
  for (const id of ['abraham-elkenah-altar', 'abraham-jershon-altar', 'abraham-urim-stars', 'abraham-egypt-teaching', 'moses-vision-mountain', 'enoch-zion']) {
    assert.equal(ev.get(id).collection, 'ot', id);
  }
});

test('on disk: Moses and Enoch places are in 위치 미상; the Abraham 3 vision and Enoch\'s call have no place', () => {
  const d = loadAllFromDisk('.');
  const state = { collections: new Set(['ot']), yearRange: null, query: '' };
  const { unmapped } = visiblePlaces(buildIndex(d), d, state);
  const ids = unmapped.map(p => p.id);
  for (const id of ['moses-high-mountain', 'land-of-cainan', 'mahujah', 'mount-simeon', 'zion-city-of-enoch', 'jershon-abraham']) assert.ok(ids.includes(id), id);
  // the text names no place for the 아브 3 vision or for Enoch's call (모세 6:26–37)
  const unplaced = unplacedEvents(buildIndex(d), d, state).map(e => e.id);
  for (const id of ['abraham-urim-stars', 'enoch-called']) assert.ok(unplaced.includes(id), id);
});

test('on disk: 바벨 is 바벨론; the tower event says only what its sources say', () => {
  const d = loadAllFromDisk('.');
  assert.equal(d.places.some(p => p.id === 'babel'), false);
  const tower = d.events.find(e => e.id === 'jaredites-babel');
  assert.equal(tower.placeId, 'babylon');
  assert.match(tower.text, /경전 안내서는 바벨과 바벨론을 한 항목으로 다룬다\. 창세기 11장은 탑이 시날 평지에 있었다고만 적는다/);
  assert.ok(tower.sources.some(s => s.url === 'https://www.churchofjesuschrist.org/study/scriptures/gs/babel-babylon?lang=kor'));
  const stop = d.journeys.find(j => j.id === 'bom-jaredites').stops[0];
  assert.deepEqual([stop.placeId, stop.certainty], ['babylon', 'probable']);
  assert.equal(d.schematics[0].arrivals.find(a => a.journeyId === 'bom-jaredites').origin, 'babylon');
});
