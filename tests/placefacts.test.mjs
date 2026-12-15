import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeFacts, modernLabel, formatCoord } from '../js/core/placefacts.js';

test('collections in display order and the event year span', () => {
  const items = {
    events: [{ collection: 'nt', year: [30, 33] }, { collection: 'ot', year: [-1047, -1047], circa: true }, { collection: 'nt', year: [70, 70] }],
    journeys: [{ collection: 'bom' }], saints: [{}], hymns: [],
  };
  const f = placeFacts(items, ['ot', 'nt', 'bom', 'history', 'saints', 'hymns']);
  assert.deepEqual(f.collections, ['ot', 'nt', 'bom', 'saints']);
  assert.deepEqual(f.year, [-1047, 70]);
  assert.equal(f.circa, true);
});

test('no dated events: no span', () => {
  assert.deepEqual(placeFacts({ events: [{ collection: 'history', year: null }], journeys: [], saints: [], hymns: [{}] }, ['history', 'hymns']),
    { collections: ['history', 'hymns'], year: null, circa: false });
});

test('modern name: no nested brackets', () => {
  assert.equal(modernLabel({ nameKo: '예루살렘 (구시가)', nameEn: 'Jerusalem (Old City)' }), '예루살렘 (구시가) · Jerusalem, Old City');
  assert.equal(modernLabel({ nameKo: '나부', nameEn: 'Nauvoo, Illinois' }), '나부 · Nauvoo, Illinois');
  assert.equal(modernLabel({ nameKo: '서울' }), '서울');
  assert.equal(modernLabel(null), '');
});

test('coordinates', () => {
  assert.equal(formatCoord([35.2163, 31.7784]), '31.78°N 35.22°E');
  assert.equal(formatCoord([-91.38, 40.55]), '40.55°N 91.38°W');
});
