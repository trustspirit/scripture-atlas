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
  assert.deepEqual(lines[0].properties, { dashed: false, index: 0, toIndex: 1, mode: 'land', open: false });
  assert.equal(part.features.filter(f => f.geometry.type === 'Point').length, 2);
});

test('geojson skips null-coord points', () => {
  const g = journeyToGeoJSON(J([{ placeId: 'a' }, { placeId: 'b' }, { placeId: 'c' }]), placeById);
  const pts = g.features.filter(f => f.geometry.type === 'Point');
  assert.deepEqual(pts.map(p => p.properties.order), [0, 2]);
  assert.equal(g.features.filter(f => f.geometry.type === 'LineString').length, 0);
});

test('segment coords run through via waypoints, smoothed, with mode', () => {
  const j = J([{ placeId: 'a', via: [[1, 0.5]], mode: 'sea' }, { placeId: 'c' }, { placeId: 'd' }]);
  const segs = journeySegments(j, placeById);
  assert.equal(segs[0].mode, 'sea');
  assert.equal(segs[1].mode, 'land');
  const c = segs[0].coords;
  assert.deepEqual(c[0], [0, 0]);
  assert.deepEqual(c[c.length - 1], [2, 2]);
  assert.ok(c.some(p => Math.abs(p[0] - 1) < 1e-9 && Math.abs(p[1] - 0.5) < 1e-9), 'passes the waypoint');
  assert.ok(c.length > 3, 'smoothed');
  const g = journeyToGeoJSON(j, placeById);
  const line = g.features.find(f => f.geometry.type === 'LineString' && f.properties.index === 0);
  assert.equal(line.properties.mode, 'sea');
  assert.deepEqual(line.geometry.coordinates, c);
});

test('straight segments stay straight', () => {
  const segs = journeySegments(J([{ placeId: 'a' }, { placeId: 'c' }]), placeById);
  for (const [x, y] of segs[0].coords) assert.ok(Math.abs(x - y) < 1e-9);
});

test('via on a stop next to a null-coord stop is dropped with the segment', () => {
  const segs = journeySegments(J([{ placeId: 'a', via: [[1, 1]] }, { placeId: 'b' }, { placeId: 'c' }]), placeById);
  assert.deepEqual(segs, []);
});

test('via on the last stop draws an open leg reached at the last step', () => {
  const j = J([{ placeId: 'a' }, { placeId: 'c', via: [[3, 1], [4, 0]], mode: 'sea' }]);
  const segs = journeySegments(j, placeById);
  assert.equal(segs.length, 2);
  const open = segs[1];
  assert.equal(open.open, true);
  assert.equal(open.index, 1);
  assert.equal(open.toIndex, 1);
  assert.equal(open.to, null);
  assert.deepEqual(open.coords[0], [2, 2]);
  assert.deepEqual(open.coords[open.coords.length - 1], [4, 0]);
  assert.equal(journeyToGeoJSON(j, placeById, 0).features.filter(f => f.geometry.type === 'LineString').length, 0);
  const atEnd = journeyToGeoJSON(j, placeById, 1).features.filter(f => f.geometry.type === 'LineString');
  assert.equal(atEnd.length, 2);
  assert.equal(atEnd[1].properties.open, true);
});
