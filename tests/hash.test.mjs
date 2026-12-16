import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, hashFor, placeCamera, PLACE_LINK_ZOOM, linkedView, MERGED_IDS, resolveId } from '../js/core/hash.js';
import { loadAllFromDisk } from './helpers.mjs';

test('parseHash reads view, place and journey', () => {
  assert.deepEqual(parseHash('#view=schematic&place=zarahemla'), { surface: 'schematic', placeId: 'zarahemla', journeyId: null });
  assert.deepEqual(parseHash('#view=schematic&journey=bom-alma-flight'), { surface: 'schematic', placeId: null, journeyId: 'bom-alma-flight' });
  assert.deepEqual(parseHash('#journey=paul-journey-1'), { surface: 'map', placeId: null, journeyId: 'paul-journey-1' });
});

test('parseHash falls back to the map for empty or unknown input', () => {
  assert.deepEqual(parseHash(''), { surface: 'map', placeId: null, journeyId: null });
  assert.deepEqual(parseHash('#view=globe&place='), { surface: 'map', placeId: null, journeyId: null });
  assert.deepEqual(parseHash('#s=overview'), { surface: 'map', placeId: null, journeyId: null });
});

test('parseHash decodes values', () => {
  assert.equal(parseHash('#place=a%20b').placeId, 'a b');
});

test('hashFor writes only what is set, view first', () => {
  assert.equal(hashFor({ surface: 'map', selectedPlaceId: null, selectedJourneyId: null }), '');
  assert.equal(hashFor({ surface: 'schematic', selectedPlaceId: 'zarahemla', selectedJourneyId: null }), '#view=schematic&place=zarahemla');
  assert.equal(hashFor({ surface: 'schematic', selectedPlaceId: null, selectedJourneyId: 'bom-alma-flight' }), '#view=schematic&journey=bom-alma-flight');
  assert.equal(hashFor({ surface: 'map', selectedPlaceId: 'jerusalem', selectedJourneyId: 'paul-journey-1' }), '#journey=paul-journey-1&place=jerusalem');
});

test('hashFor and parseHash round-trip', () => {
  const s = { surface: 'schematic', selectedPlaceId: 'land-of-nephi', selectedJourneyId: 'bom-limhi-escape' };
  const p = parseHash(hashFor(s));
  assert.deepEqual(p, { surface: 'schematic', placeId: 'land-of-nephi', journeyId: 'bom-limhi-escape' });
});

test('placeCamera centres a linked place at the link zoom, never zooming out', () => {
  assert.deepEqual(placeCamera({ coord: [126.99, 37.56] }, 3), { center: [126.99, 37.56], zoom: PLACE_LINK_ZOOM });
  assert.deepEqual(placeCamera({ coord: [126.99, 37.56] }, 9), { center: [126.99, 37.56], zoom: 9 });
  assert.equal(placeCamera({ coord: null }, 3), null);
  assert.equal(placeCamera(undefined), null);
  // a detail site (minzoom) opens where it is drawn
  assert.deepEqual(placeCamera({ coord: [35.23, 31.77], minzoom: 13 }, 7), { center: [35.23, 31.77], zoom: 13 });
  assert.deepEqual(placeCamera({ coord: [35.23, 31.77], minzoom: 13 }, 15), { center: [35.23, 31.77], zoom: 15 });
});

test('linkedView: the startup view of a #place / #journey link, before the map has loaded', () => {
  const placeById = new Map([
    ['a', { id: 'a', coord: [170, -20] }],
    ['b', { id: 'b', coord: [-150, -25] }],
    ['u', { id: 'u', coord: null }],
  ]);
  const journeyById = new Map([
    ['j', { id: 'j', stops: [{ placeId: 'a' }, { placeId: 'u' }, { placeId: 'b' }] }],
    ['none', { id: 'none', stops: [{ placeId: 'u' }] }],
  ]);
  const ctx = { placeById, journeyById };
  assert.deepEqual(linkedView({ surface: 'map', selectedPlaceId: 'a' }, ctx), { camera: { center: [170, -20], zoom: PLACE_LINK_ZOOM } });
  // a journey wins over a place picked inside it; its bounds run the short way across the antimeridian
  assert.deepEqual(linkedView({ surface: 'map', selectedJourneyId: 'j', selectedPlaceId: 'a' }, ctx), { bounds: [[170, -25], [210, -20]] });
  assert.equal(linkedView({ surface: 'map', selectedJourneyId: 'none' }, ctx), null);
  assert.equal(linkedView({ surface: 'map', selectedPlaceId: 'u' }, ctx), null);
  assert.equal(linkedView({ surface: 'schematic', selectedPlaceId: 'a' }, ctx), null);
  assert.equal(linkedView({ surface: 'map' }, ctx), null);
});

test('resolveId: a merged id resolves to its survivor (chains followed), anything else stays', () => {
  const aliases = { 'old-a': 'mid', mid: 'survivor', loop1: 'loop2', loop2: 'loop1' };
  assert.equal(resolveId('old-a', aliases), 'survivor');
  assert.equal(resolveId('mid', aliases), 'survivor');
  assert.equal(resolveId('survivor', aliases), 'survivor');
  assert.equal(resolveId('other', aliases), 'other');
  assert.equal(resolveId(null, aliases), null);
  assert.equal(typeof resolveId('loop1', aliases), 'string'); // a bad cycle never hangs
  assert.equal(resolveId('toString', aliases), 'toString'); // only own keys count
});

test('merged ids in #journey / #place links open the survivor (parseHash and linkedView)', () => {
  const aliases = { journey: { 'dc-old-trip': 'dc-trip', town: 'dc-trip' }, place: { 'old-town': 'town' } };
  assert.deepEqual(parseHash('#journey=dc-old-trip', aliases), { surface: 'map', placeId: null, journeyId: 'dc-trip' });
  assert.deepEqual(parseHash('#view=schematic&place=old-town', aliases), { surface: 'schematic', placeId: 'town', journeyId: null });
  const ctx = {
    placeById: new Map([['town', { id: 'town', coord: [-91, 40] }], ['b', { id: 'b', coord: [-90, 41] }]]),
    journeyById: new Map([['dc-trip', { id: 'dc-trip', stops: [{ placeId: 'town' }, { placeId: 'b' }] }]]),
  };
  assert.deepEqual(linkedView({ surface: 'map', selectedJourneyId: 'dc-old-trip' }, ctx, aliases), { bounds: [[-91, 40], [-90, 41]] });
  assert.deepEqual(linkedView({ surface: 'map', selectedPlaceId: 'old-town' }, ctx, aliases), { camera: { center: [-91, 40], zoom: PLACE_LINK_ZOOM } });
  // each link kind resolves in its own map: a journey alias never redirects a place of the same id
  assert.equal(parseHash('#place=town', aliases).placeId, 'town');
  assert.equal(parseHash('#journey=old-town', aliases).journeyId, 'old-town');
  // the D&C -> 교회 역사 move kept its ids: they are not aliases and still link directly
  assert.equal(parseHash('#journey=dc-zions-camp').journeyId, 'dc-zions-camp');
});

test('on-disk merge map: every survivor exists in its own kind, no retired id is left in the data or pointed at', () => {
  const ds = loadAllFromDisk('.');
  const ids = { place: new Set(ds.places.map(x => x.id)), event: new Set(ds.events.map(x => x.id)), journey: new Set(ds.journeys.map(x => x.id)) };
  assert.ok(Object.isFrozen(MERGED_IDS));
  assert.deepEqual(Object.keys(MERGED_IDS).sort(), ['event', 'journey', 'place']);
  for (const kind of Object.keys(MERGED_IDS)) {
    assert.ok(Object.isFrozen(MERGED_IDS[kind]), kind);
    for (const old of Object.keys(MERGED_IDS[kind])) {
      assert.ok(ids[kind].has(resolveId(old, MERGED_IDS[kind])), `${kind} ${old} has no survivor`);
      assert.ok(!ids[kind].has(old), `${kind} ${old} was merged away but still exists`);
    }
  }
  const gonePlace = new Set(Object.keys(MERGED_IDS.place));
  const goneEvent = new Set(Object.keys(MERGED_IDS.event));
  for (const j of ds.journeys) for (const s of j.stops) assert.ok(!goneEvent.has(s.eventId) && !gonePlace.has(s.placeId), `${j.id} stop points at a merged id`);
  for (const e of ds.events) assert.ok(!gonePlace.has(e.placeId), `${e.id} points at a merged place`);
  for (const c of ds.saints) for (const p of c.placeIds || []) assert.ok(!gonePlace.has(p), `${c.id} points at a merged place`);
  for (const s of ds.schematics) for (const a of s.arrivals || []) assert.ok(!gonePlace.has(a.origin), `schematic origin ${a.origin} is merged`);
  const goneJourney = new Set(Object.keys(MERGED_IDS.journey));
  for (const x of [...(ds.prophets || []), ...(ds.women || [])]) {
    for (const id of x.eventIds || []) assert.ok(!goneEvent.has(id), `${x.id} names merged event ${id}`);
    for (const id of x.journeyIds || []) assert.ok(!goneJourney.has(id), `${x.id} names merged journey ${id}`);
  }
  for (const j of ds.journeys) for (const id of j.related || []) assert.ok(!goneJourney.has(id), `${j.id} relates to merged ${id}`);
});

test('Task 44 links: 바벨 opens 바벨론, the 아브라함서 journey opens the merged 아브라함의 여정', () => {
  assert.equal(parseHash('#place=babel').placeId, 'babylon');
  assert.equal(parseHash('#journey=pgp-abraham').journeyId, 'ot-abraham');
  assert.equal(resolveId('js-matthew-olivet', MERGED_IDS.event), 'olivet-discourse');
  assert.equal(parseHash('#journey=babel').journeyId, 'babel');
});
