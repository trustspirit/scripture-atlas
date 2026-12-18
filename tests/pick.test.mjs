import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickNearest, countWithin, shouldZoomIn, templeWins } from '../js/core/pick.js';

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

test('pickNearest: places at one point go to the one with the higher importance score', () => {
  // 엘람 drawn on 수산: the click opens 수산 (4 events), not the region with none
  assert.equal(pickNearest({ x: 0, y: 0 }, [c('elam', 3, 0), { id: 'susa', x: 3, y: 0, w: 4 }]), 'susa');
  assert.equal(pickNearest({ x: 0, y: 0 }, [{ id: 'susa', x: 3, y: 0, w: 4 }, c('elam', 3, 0)]), 'susa');
  // a nearer candidate still wins over a busier one further away
  assert.equal(pickNearest({ x: 0, y: 0 }, [c('a', 2, 0), { id: 'b', x: 8, y: 0, w: 9 }]), 'a');
  // 2 px apart (헤르몬 summit beside 변형의 산 at the Levant zoom): one symbol on screen, the busier one opens
  assert.equal(pickNearest({ x: 0, y: 0 }, [c('hermon', 1, 1), { id: 'mount-of-transfiguration', x: 2, y: 2, w: 2 }]), 'mount-of-transfiguration');
  assert.equal(pickPlace({ x: 0, y: 0 }, [c('hermon', 1, 0), { id: 'mount-of-transfiguration', x: 1, y: 0, w: 1 }]), 'mount-of-transfiguration');
});

test('templeWins: a temple beside a place opens when it is the nearer mark', () => {
  // 프랑크푸르트 성전 drawn 20 px above the 프랑크푸르트 dot: a click on the temple opens the temple
  const frankfurt = [c('frankfurt', 4, 20)];
  assert.equal(templeWins({ x: 0, y: 0 }, { x: 0, y: 0 }, frankfurt), true);
  // a click on the place dot still opens the place
  assert.equal(templeWins({ x: 4, y: 19 }, { x: 0, y: 0 }, frankfurt), false);
  // an exact hit on a place name means that place
  assert.equal(templeWins({ x: 0, y: 1 }, { x: 0, y: 0 }, frankfurt, ['frankfurt']), false);
  // no temple under the pointer, or no place at all
  assert.equal(templeWins({ x: 0, y: 0 }, null, frankfurt), false);
  assert.equal(templeWins({ x: 0, y: 0 }, { x: 3, y: 0 }, []), true);
});
