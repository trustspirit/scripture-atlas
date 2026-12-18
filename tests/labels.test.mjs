import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelRank } from '../js/core/symbols.js';
import { validate } from '../js/core/validate.js';
import { loadAllFromDisk } from './helpers.mjs';
import { placedLabels } from './label-sim.mjs';
import { PLACE_LINK_ZOOM } from '../js/core/hash.js';

test('labelRank: tiers first, then linked items; "high" goes to the head of the tier above', () => {
  assert.ok(labelRank(3, 0) < labelRank(2, 49) && labelRank(2, 0) < labelRank(1, 49));
  assert.ok(labelRank(1, 5) < labelRank(1, 1));
  assert.ok(labelRank(1, 0, true) < labelRank(2, 49)); // 변형의 산 before 시돈, 두로, 다메섹
  assert.ok(labelRank(1, 0, true) > labelRank(3, 0)); // never above the major places
  assert.ok(labelRank(3, 0, true) < labelRank(3, 49));
  assert.equal(labelRank(2, 500), labelRank(2, 49)); // the count stays inside its tier
});

test('place labelPriority: only "high", only on a mapped place', () => {
  const src = [{ label: 's', url: 'https://example.com' }];
  const ds = (p) => ({
    collections: [{ id: 'nt', nameKo: '신약', color: '#1F5FBF' }],
    places: [{ id: 'p1', nameKo: '가', nameEn: 'A', kind: 'city', coord: [35, 31], certainty: 'known', summary: '', background: '', photos: [], links: [], sources: src, ...p }],
    events: [{ id: 'e1', placeId: 'p1', collection: 'nt', year: [-5, -5], title: 't', text: '', refs: ['Luke 2'], sources: src }],
    journeys: [], hymns: [], saints: [],
  });
  assert.deepEqual(validate(ds({ labelPriority: 'high' })), []);
  assert.ok(validate(ds({ labelPriority: 'low' })).includes('invalid labelPriority: p1'));
  assert.ok(validate(ds({ labelPriority: 'high', coord: null, certainty: 'unknown' })).includes('invalid labelPriority: p1'));
});

test('on-disk data: 변형의 산 keeps its name at the Levant default zoom (label placement model)', () => {
  const ds = loadAllFromDisk('.');
  const placed = new Set(placedLabels(ds, PLACE_LINK_ZOOM));
  assert.ok(placed.has('mount-of-transfiguration'));
  for (const id of ['sea-of-galilee', 'nazareth', 'jerusalem']) assert.ok(placed.has(id), id);
  // without the boost the neighbours' names box it in
  const plain = { ...ds, places: ds.places.map(p => (p.id === 'mount-of-transfiguration' ? { ...p, labelPriority: undefined } : p)) };
  assert.ok(!placedLabels(plain, PLACE_LINK_ZOOM).includes('mount-of-transfiguration'));
});
