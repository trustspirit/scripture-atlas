import { test } from 'node:test';
import assert from 'node:assert/strict';
import { graticuleStep, tickValues, formatLon, formatLat, metersPerPixel, niceScale, formatKm, labelFree } from '../js/core/graticule.js';

test('tick step by zoom and tick values', () => {
  assert.deepEqual([1.6, 3, 4, 6, 9].map(graticuleStep), [20, 10, 5, 2, 1]);
  assert.deepEqual(tickValues(17.3, 41.2, 5), [20, 25, 30, 35, 40]);
  assert.deepEqual(tickValues(-12, 3, 5), [-10, -5, 0]);
  assert.equal(tickValues(0, 1000, 1).length, 40);
});

test('degree labels', () => {
  assert.equal(formatLon(35), '35°E');
  assert.equal(formatLon(-90), '90°W');
  assert.equal(formatLon(0), '0°');
  assert.equal(formatLon(190), '170°W'); // a copy of the world to the east
  assert.equal(formatLat(30), '30°N');
  assert.equal(formatLat(-5), '5°S');
  assert.equal(formatLat(0), '0°');
});

test('scale bar: true metres per pixel and a round length', () => {
  assert.ok(Math.abs(metersPerPixel(0, 0) - 78271.5) < 1);
  assert.ok(Math.abs(metersPerPixel(60, 1) - 78271.5 / 4) < 1);
  const s = niceScale(metersPerPixel(34, 5), 140);
  assert.ok(s.px <= 140 && s.px > 50);
  assert.ok([1, 2, 5].includes(s.km / Math.pow(10, Math.floor(Math.log10(s.km)))));
  assert.deepEqual(niceScale(1000, 140), { km: 100, px: 100 });
  assert.deepEqual(niceScale(0, 140), { km: 0, px: 0 });
  assert.equal(formatKm(500), '500 km');
  assert.equal(formatKm(1000), '1,000 km');
  assert.equal(formatKm(0.5), '500 m');
});

test('a tick label gives way where a control, the scale or the credits stand', () => {
  const zoom = { left: 1300, top: 70, right: 1340, bottom: 150 };
  assert.equal(labelFree('r', 1360, 145, '40°N', [zoom]), false, 'over the − button');
  assert.equal(labelFree('r', 1360, 300, '35°N', [zoom]), true);
  assert.equal(labelFree('l', 0, 145, '40°N', [zoom]), true, 'the same degree at the other edge');
  const credits = { left: 600, top: 700, right: 1350, bottom: 740 };
  assert.equal(labelFree('b', 700, 745, '30°E', [credits]), false);
  assert.equal(labelFree('t', 700, 60, '30°E', [credits]), true);
});
