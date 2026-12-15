import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smoothPath, smoothPathKnots, pathLength, pointAlong, footprintsAlong, pathUpTo, unwrapLngs } from '../js/core/path.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('smoothPath keeps endpoints and passes through waypoints', () => {
  const pts = [[30, 30], [31, 31], [32, 30.5], [33, 32]];
  const out = smoothPath(pts, 8);
  assert.deepEqual(out[0], pts[0]);
  assert.deepEqual(out[out.length - 1], pts[pts.length - 1]);
  assert.equal(out.length, (pts.length - 1) * 8 + 1);
  // every input point is a sample (index k*8)
  pts.forEach((p, k) => {
    assert.ok(close(out[k * 8][0], p[0], 1e-9) && close(out[k * 8][1], p[1], 1e-9), `waypoint ${k}`);
  });
});

test('smoothPath of two points stays on the straight line', () => {
  const out = smoothPath([[0, 0], [4, 2]], 8);
  assert.equal(out.length, 9);
  for (const [x, y] of out) assert.ok(close(y, x / 2, 1e-9));
});

test('smoothPath does not overshoot the waypoint hull in a zigzag', () => {
  const pts = [[0, 0], [1, 1], [2, 0], [3, 1], [4, 0], [4.2, 0.1]];
  const out = smoothPath(pts, 10);
  const slack = 0.08;
  for (const [x, y] of out) {
    assert.ok(x >= -slack && x <= 4.2 + slack, `x ${x}`);
    assert.ok(y >= -slack && y <= 1 + slack, `y ${y}`);
  }
});

test('smoothPath tolerates repeated points and short input', () => {
  assert.deepEqual(smoothPath([[1, 1]]), [[1, 1]]);
  assert.deepEqual(smoothPath([]), []);
  const out = smoothPath([[0, 0], [0, 0], [1, 1]], 4);
  assert.deepEqual(out[0], [0, 0]);
  assert.deepEqual(out[out.length - 1], [1, 1]);
  assert.ok(out.every(p => p.every(Number.isFinite)));
});

test('pathLength is great-circle km', () => {
  // one degree of latitude ≈ 111.2 km
  assert.ok(Math.abs(pathLength([[35, 31], [35, 32]]) - 111.2) < 0.5);
  assert.ok(Math.abs(pathLength([[35, 31], [35, 32], [35, 33]]) - 222.4) < 1);
  assert.equal(pathLength([[1, 1]]), 0);
});

test('pointAlong interpolates by distance and reports bearing', () => {
  const line = [[35, 31], [35, 32], [36, 32]];
  const start = pointAlong(line, 0);
  assert.deepEqual(start.coord, [35, 31]);
  assert.ok(close(start.bearing, 0, 1e-6)); // north
  const end = pointAlong(line, 1);
  assert.deepEqual(end.coord, [36, 32]);
  assert.ok(Math.abs(end.bearing - 90) < 1e-6); // east
  const mid = pointAlong([[0, 0], [0, 2]], 0.5);
  assert.ok(close(mid.coord[1], 1, 1e-6));
  const south = pointAlong([[0, 2], [0, 0]], 0.25);
  assert.ok(Math.abs(south.bearing - 180) < 1e-6);
  const west = pointAlong([[1, 0], [0, 0]], 0.5);
  assert.ok(Math.abs(west.bearing - 270) < 1e-6);
  // clamps t
  assert.deepEqual(pointAlong(line, 2).coord, [36, 32]);
  assert.deepEqual(pointAlong(line, -1).coord, [35, 31]);
});

test('footprintsAlong spaces prints evenly with alternating sides', () => {
  const line = [[35, 31], [35, 32]]; // ~111 km north
  const prints = footprintsAlong(line, 10);
  assert.equal(prints.length, 11); // at 5, 15, …, 105 km
  assert.deepEqual(prints.map(p => p.side).slice(0, 4), ['L', 'R', 'L', 'R']);
  for (const p of prints) assert.ok(Math.abs(p.bearing) < 1e-6);
  assert.ok(Math.abs(prints[0].coord[1] - (31 + 5 / 111.19)) < 0.01);
  assert.deepEqual(footprintsAlong(line, 0), []);
  assert.deepEqual(footprintsAlong([[1, 1]], 5), []);
});

test('pathUpTo cuts the path at a fraction of its length', () => {
  const line = [[0, 0], [0, 1], [0, 2]];
  assert.deepEqual(pathUpTo(line, 1), line);
  const half = pathUpTo(line, 0.5);
  assert.equal(half.length, 2);
  assert.ok(close(half[1][1], 1, 1e-6));
  const q = pathUpTo(line, 0.75);
  assert.equal(q.length, 3);
  assert.ok(close(q[2][1], 1.5, 1e-6));
  assert.equal(pathUpTo(line, 0).length, 1);
});

test('smoothPathKnots reports where each input point sits in the smoothed path', () => {
  const pts = [[30, 30], [31, 31], [31, 31], [32, 30.5], [33, 32]];
  const { coords, knots } = smoothPathKnots(pts, 8);
  assert.deepEqual(coords, smoothPath(pts, 8));
  assert.equal(knots.length, pts.length);
  knots.forEach((k, i) => assert.deepEqual(coords[k], pts[i]));
  assert.deepEqual(knots, [0, 8, 8, 16, 24]);
  assert.deepEqual(smoothPathKnots([[1, 1]], 8), { coords: [[1, 1]], knots: [0] });
});

test('shipRestT keeps a ship clear of the numbered badge at both ends of a sea leg', async () => {
  const { shipRestT } = await import('../js/core/path.js');
  // arriving leg: waits `restKm` short of the stop
  assert.equal(shipRestT(1, 100, 10, { arriving: true }), 0.9);
  assert.equal(shipRestT(0.5, 100, 10, { arriving: true }), 0.5);
  // leaving leg (open sea leg after the last stop): starts `restKm` out, never under the badge
  assert.equal(shipRestT(0, 100, 10, { leaving: true }), 0.1);
  assert.equal(shipRestT(0.6, 100, 10, { leaving: true }), 0.6);
  // short legs: at most half the leg
  assert.equal(shipRestT(1, 10, 10, { arriving: true }), 0.5);
  assert.equal(shipRestT(0, 10, 10, { leaving: true }), 0.5);
  assert.equal(shipRestT(0.3, 0, 10, { leaving: true }), 0.3);
  assert.equal(shipRestT(0.3, 100, 10, {}), 0.3);
});

test('unwrapLngs keeps a line across the antimeridian continuous', () => {
  assert.deepEqual(unwrapLngs([[170, -40], [179.5, -38], [-149.5, -23.4]]), [[170, -40], [179.5, -38], [210.5, -23.4]]);
  assert.deepEqual(unwrapLngs([[-170, 10], [175, 12]]), [[-170, 10], [-185, 12]]);
  assert.deepEqual(unwrapLngs([[10, 0], [20, 0]]), [[10, 0], [20, 0]]);
  assert.deepEqual(unwrapLngs([]), []);
});

test('unwrapLngs can start from a reference longitude', () => {
  assert.deepEqual(unwrapLngs([[-170, 0], [-160, 0]], 185), [[190, 0], [200, 0]]);
});
