import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, hashFor, placeCamera, PLACE_LINK_ZOOM, linkedView } from '../js/core/hash.js';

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
