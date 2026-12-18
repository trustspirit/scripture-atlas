// js/ui/travel.js frame(): what the player draws for each recorded vehicle (Task 61 fix round 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frame } from '../js/ui/travel.js';
import { journeySegments } from '../js/core/journey.js';

const places = new Map([
  ['a', { id: 'a', coord: [0, 0], certainty: 'known' }],
  ['b', { id: 'b', coord: [1, 0], certainty: 'known' }],
  ['c', { id: 'c', coord: [2, 0], certainty: 'known' }],
]);
const segsOf = (stop) => journeySegments({ stops: [{ placeId: 'a', ...stop }, { placeId: 'b' }] }, places);
const Z = 8;
const at = (stop, t) => frame(segsOf(stop), 1, () => t, Z);

test('frame: track marks by vehicle — footprints only for a walk or handcart', () => {
  for (const [v, mark] of [['foot', 'foot'], ['handcart', 'foot'], ['horse', 'hoof'], ['mount', 'hoof'], ['wagon', 'rut'], ['stagecoach', 'rut'], ['sleigh', 'rut']]) {
    const f = at({ mode: 'land', vehicle: v }, 1);
    assert.ok(f.foot.length > 2, v);
    assert.ok(f.foot.every(p => p.mark === mark), v);
    if (mark === 'hoof') assert.equal(f.traveler.kind, 'rider', v); else assert.equal(f.traveler, null, v);
  }
  for (const v of ['train', 'car', 'unknown', undefined]) assert.deepEqual(at({ mode: 'land', vehicle: v }, 0.5).foot, [], String(v));
});

test('frame: a mount or horse leg keeps its hoof marks and also moves a rider, which stops short of the stop', () => {
  for (const v of ['mount', 'horse']) {
    const mid = at({ vehicle: v }, 0.5);
    assert.equal(mid.traveler.kind, 'rider', v);
    assert.ok(mid.foot.length > 0 && mid.foot.every(p => p.mark === 'hoof'), v);
    const end = at({ vehicle: v }, 1);
    assert.equal(end.traveler.kind, 'rider', v);
    assert.ok(end.traveler.coord[0] < 1, v);
    assert.equal(at({ vehicle: v }, 0).traveler, null, v);
  }
});

test('frame: ruts run down the middle; feet and hooves alternate sides', () => {
  assert.ok(at({ vehicle: 'wagon' }, 1).foot.every(p => p.side === 'C'));
  const sides = new Set(at({ vehicle: 'mount' }, 1).foot.map(p => p.side));
  assert.deepEqual([...sides].sort(), ['L', 'R']);
});

test('frame: travellers — train, car, plane, ship/boat, and the unknown dot that is gone on arrival', () => {
  assert.equal(at({ vehicle: 'train' }, 0.5).traveler.kind, 'train');
  assert.equal(at({ vehicle: 'car' }, 0.5).traveler.kind, 'car');
  assert.equal(at({ mode: 'air', vehicle: 'plane' }, 0.5).traveler.kind, 'plane');
  assert.equal(at({ mode: 'sea' }, 0.5).traveler.kind, 'ship');
  assert.equal(at({ mode: 'river', vehicle: 'steamboat' }, 0.5).traveler.kind, 'boat');
  assert.equal(at({ mode: 'land' }, 0.5).traveler.kind, 'dot');
  assert.equal(at({ mode: 'land' }, 1).traveler, null, 'the dot only shows while moving');
  // a train that has arrived waits short of the stop, still drawn
  const tr = at({ vehicle: 'train' }, 1).traveler;
  assert.equal(tr.kind, 'train');
  assert.ok(tr.coord[0] < 1);
});

test('frame: an array of vehicles gives each mode run its own marks', () => {
  const stop = { via: [[0.3, 0], [0.6, 0]], modes: ['land', 'river', 'land'], vehicle: ['foot', 'steamboat', 'wagon'] };
  const segs = segsOf(stop);
  assert.deepEqual(segs.map(s => s.vehicle), ['foot', 'steamboat', 'wagon']);
  const f = frame(segs, 1, () => 1, Z);
  const marks = new Set(f.foot.map(p => p.mark));
  assert.deepEqual([...marks].sort(), ['foot', 'rut']);
  // midway through the river part, the boat is the traveller and only the walk's prints are down
  const mid = frame(segs, 1, (s) => (s.part === 0 ? 1 : s.part === 1 ? 0.5 : 0), Z);
  assert.equal(mid.traveler.kind, 'boat');
  assert.ok(mid.foot.length > 0 && mid.foot.every(p => p.mark === 'foot'));
});
