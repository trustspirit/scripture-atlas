import { test } from 'node:test';
import assert from 'node:assert/strict';
import { journeySegments, journeyToGeoJSON } from '../js/core/journey.js';

const P = (id, coord, certainty = 'known') => ({ id, coord, certainty });
const placeById = new Map([
  ['a', P('a', [0, 0])], ['b', P('b', null, 'unknown')], ['c', P('c', [2, 2])], ['d', P('d', [3, 3])],
  ['x', P('x', [5, 5], 'probable')],
].map(p => [p[0], p[1]]));
const J = stops => ({ id: 'j', stops });

test('null-coord stop drops adjacent segments', () => {
  const segs = journeySegments(J([{ placeId: 'a' }, { placeId: 'b' }, { placeId: 'c' }, { placeId: 'd' }]), placeById);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].index, 2);
  assert.equal(segs[0].from.id, 'c');
  assert.equal(segs[0].to.id, 'd');
  assert.equal(segs[0].dashed, false);
});

test('dashed when stop probable or place not known', () => {
  assert.equal(journeySegments(J([{ placeId: 'a' }, { placeId: 'c', certainty: 'probable' }]), placeById)[0].dashed, true);
  assert.equal(journeySegments(J([{ placeId: 'c' }, { placeId: 'x' }]), placeById)[0].dashed, true);
});

test('unknown placeId is skipped without throwing', () => {
  assert.deepEqual(journeySegments(J([{ placeId: 'a' }, { placeId: 'zzz' }]), placeById), []);
});

test('geojson upToStep limits lines and points', () => {
  const j = J([{ placeId: 'a' }, { placeId: 'c' }, { placeId: 'd' }]);
  const full = journeyToGeoJSON(j, placeById);
  assert.equal(full.type, 'FeatureCollection');
  assert.equal(full.features.filter(f => f.geometry.type === 'LineString').length, 2);
  assert.equal(full.features.filter(f => f.geometry.type === 'Point').length, 3);
  const part = journeyToGeoJSON(j, placeById, 1);
  const lines = part.features.filter(f => f.geometry.type === 'LineString');
  assert.equal(lines.length, 1);
  assert.deepEqual(lines[0].properties, { dashed: false, index: 0 });
  assert.equal(part.features.filter(f => f.geometry.type === 'Point').length, 2);
});

test('geojson skips null-coord points', () => {
  const g = journeyToGeoJSON(J([{ placeId: 'a' }, { placeId: 'b' }, { placeId: 'c' }]), placeById);
  const pts = g.features.filter(f => f.geometry.type === 'Point');
  assert.deepEqual(pts.map(p => p.properties.order), [0, 2]);
  assert.equal(g.features.filter(f => f.geometry.type === 'LineString').length, 0);
});
