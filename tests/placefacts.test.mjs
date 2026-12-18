import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeFacts, modernLabel, formatCoord } from '../js/core/placefacts.js';

test('collections in display order and the event year span', () => {
  const items = {
    events: [{ collection: 'nt', year: [30, 33] }, { collection: 'ot', year: [-1047, -1047], circa: true }, { collection: 'nt', year: [70, 70] }],
    journeys: [{ collection: 'bom' }], saints: [{}], hymns: [],
  };
  const f = placeFacts(items, ['ot', 'nt', 'bom', 'history']);
  assert.deepEqual(f.collections, ['ot', 'nt', 'bom', 'history']); // a 「성도들」 chapter counts as 교회 역사 (Task 54)
  assert.deepEqual(f.year, [-1047, 70]);
  assert.equal(f.circa, true);
});

test('no dated events: no span', () => {
  assert.deepEqual(placeFacts({ events: [{ collection: 'history', year: null }], journeys: [], saints: [], hymns: [{}] }, ['history']),
    { collections: ['history'], year: null, circa: false });
});

test('a hymn counts in the era of its link here (Task 54)', () => {
  const items = { events: [], journeys: [], saints: [], hymns: [{ id: 'h' }] };
  assert.deepEqual(placeFacts(items, ['ot', 'nt', 'bom', 'history'], () => 'nt').collections, ['nt']);
  assert.deepEqual(placeFacts(items, ['ot', 'nt', 'bom', 'history']).collections, ['history']); // no era given: 교회 역사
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
