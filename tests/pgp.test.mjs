// Task 39: Pearl of Great Price content — shared legs (legOf), related journeys, events with no recorded place.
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
  id: 'pgp-a', collection: 'pgp', title: 'a', year: [-10, -9], certainty: 'known', sources: src, related: ['ot-a'],
  stops: [{ placeId: 'a', legOf: { journey: 'ot-a', from: 'a' }, ...stop0 }, { placeId: 'b' }],
});
const ds = (o = {}) => ({
  collections: [{ id: 'ot', nameKo: '구약', color: '#000' }, { id: 'pgp', nameKo: '값진 진주', color: '#111' }],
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
  const ev = { id: 'v', placeId: null, collection: 'pgp', year: null, title: '해와 별', text: '', refs: ['아브 3:1–4'], sources: src };
  assert.deepEqual(validate(ds({ events: [ev] })), []);
  assert.ok(has(validate(ds({ events: [{ ...ev, refs: [] }] })), 'unplaced event needs refs: v'));
  const d = ds({ events: [ev] });
  const index = buildIndex(d);
  const state = { collections: new Set(['ot', 'pgp']), yearRange: null, query: '' };
  assert.deepEqual(unplacedEvents(d, state).map(e => e.id), ['v']);
  assert.deepEqual(unplacedEvents(d, { ...state, collections: new Set(['ot']) }), []);
  assert.deepEqual(unplacedEvents(d, { ...state, query: '아브 3' }).map(e => e.id), ['v']);
  assert.deepEqual(unplacedEvents(d, { ...state, query: '모세' }), []);
  assert.equal(index.eventsByPlace.has(null), false);
  assert.equal(importanceScores(d).has(null), false);
  const [r] = searchResults(index, d, { ...state, query: '해와' });
  assert.equal(r.placeId, null);
  assert.equal(r.meta, '아브 3:1–4 · 장소 기록 없음');
  assert.equal(r.url, 'https://www.churchofjesuschrist.org/study/scriptures/pgp/abr/3?lang=kor&id=p1#p1');
});

test('on disk: the 아브라함서 journey shares the 창세기 legs and leaves 옐손 unplaced', () => {
  const d = loadAllFromDisk('.');
  const j = d.journeys.find(x => x.id === 'pgp-abraham');
  const o = d.journeys.find(x => x.id === 'ot-abraham');
  assert.equal(j.collection, 'pgp');
  assert.deepEqual(j.related, ['ot-abraham']);
  assert.deepEqual(j.stops.map(s => s.placeId), ['ur', 'haran', 'jershon-abraham', 'shechem', 'bethel', 'egypt']);
  assert.equal(j.stops[0].via, o.stops[0].via);
  assert.equal(j.stops[3].via, o.stops[2].via);
  assert.equal(j.stops[4].via, o.stops[3].via);
  const placeById = new Map(d.places.map(p => [p.id, p]));
  for (const id of ['jershon-abraham', 'moses-high-mountain', 'land-of-cainan', 'mahujah', 'mount-simeon', 'zion-city-of-enoch']) {
    assert.equal(placeById.get(id).coord, null, id);
  }
});

test('on disk: Moses and Enoch places are in 위치 미상; the Abraham 3 vision and Enoch\'s call have no place', () => {
  const d = loadAllFromDisk('.');
  const state = { collections: new Set(['pgp']), yearRange: null, query: '' };
  const { unmapped } = visiblePlaces(buildIndex(d), d, state);
  const ids = unmapped.map(p => p.id);
  for (const id of ['moses-high-mountain', 'land-of-cainan', 'mahujah', 'mount-simeon', 'zion-city-of-enoch', 'jershon-abraham']) assert.ok(ids.includes(id), id);
  // the text names no place for the 아브 3 vision or for Enoch's call (모세 6:26–37)
  assert.deepEqual(unplacedEvents(d, state).map(e => e.id), ['abraham-urim-stars', 'enoch-called']);
  const ev = d.events.find(e => e.id === 'js-matthew-olivet');
  assert.equal(ev.placeId, 'mount-of-olives');
  assert.equal(ev.collection, 'pgp');
});
