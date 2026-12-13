import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickNearest, countWithin, shouldZoomIn } from '../js/core/pick.js';

const c = (id, x, y) => ({ id, x, y });

test('pickNearest returns the closest candidate id', () => {
  assert.equal(pickNearest({ x: 10, y: 10 }, [c('a', 30, 10), c('b', 14, 12), c('c', 0, 40)]), 'b');
});

test('pickNearest returns null for no candidates', () => {
  assert.equal(pickNearest({ x: 0, y: 0 }, []), null);
});

test('pickNearest ties resolve to the first candidate; duplicates are fine', () => {
  assert.equal(pickNearest({ x: 0, y: 0 }, [c('a', 3, 0), c('b', 0, 3), c('a', 3, 0)]), 'a');
});

test('countWithin counts distinct ids inside the radius', () => {
  const list = [c('a', 5, 0), c('a', 5, 1), c('b', 0, 9), c('c', 20, 0)];
  assert.equal(countWithin({ x: 0, y: 0 }, list, 12), 2);
});

test('shouldZoomIn needs 3+ distinct places nearby and zoom below 7', () => {
  const dense = [c('a', 1, 0), c('b', 2, 0), c('c', 3, 0)];
  const p = { x: 0, y: 0 };
  assert.equal(shouldZoomIn(p, dense, 12, 4), true);
  assert.equal(shouldZoomIn(p, dense, 12, 7), false);
  assert.equal(shouldZoomIn(p, dense.slice(0, 2), 12, 4), false);
});

import { pickPlace } from '../js/core/pick.js';

test('pickPlace: a label hit at the pointer beats a nearer neighbouring dot', () => {
  // clicking the middle of 예루살렘's label (dot 40px left) while 여리고's dot is 15px away
  const cands = [c('jerusalem', 60, 100), c('jericho', 100, 115)];
  assert.equal(pickPlace({ x: 100, y: 100 }, cands, ['jerusalem']), 'jerusalem');
});

test('pickPlace: a dot directly under the pointer beats a label', () => {
  const cands = [c('a', 50, 50), c('b', 90, 50)];
  assert.equal(pickPlace({ x: 52, y: 51 }, cands, ['b']), 'a');
});

test('pickPlace: falls back to nearest candidate without label hits', () => {
  const cands = [c('a', 50, 50), c('b', 70, 50)];
  assert.equal(pickPlace({ x: 62, y: 50 }, cands, []), 'b');
  assert.equal(pickPlace({ x: 0, y: 0 }, [], []), null);
});
