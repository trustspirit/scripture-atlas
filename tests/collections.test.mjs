import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RETIRED_COLLECTIONS, refVolume, refEra, itemRefs, isInEra, collectionRuleErrors } from '../js/core/collections.js';
import { loadAllFromDisk } from './helpers.mjs';

test('refVolume names the volume of a reference', () => {
  assert.equal(refVolume('교성 118'), 'dc-testament');
  assert.equal(refVolume('공식 선언 2'), 'dc-testament');
  assert.equal(refVolume('조역 1:3'), 'pgp');
  assert.equal(refVolume('아브 2:4–5'), 'pgp');
  assert.equal(refVolume('창 12:4'), 'ot');
  assert.equal(refVolume('JST 요 1:34'), null);
  assert.equal(refVolume(''), null);
});

test('a journey carries its own refs, its stops\' refs and its stop events\' refs', () => {
  const ev = new Map([['e1', { id: 'e1', refs: ['교성 105'] }]]);
  const j = { collection: 'history', stops: [{ placeId: 'a', refs: ['교성 103'] }, { placeId: 'b', eventId: 'e1' }, { placeId: 'c', eventId: 'gone' }] };
  assert.deepEqual(itemRefs(j, ev), ['교성 103', '교성 105']);
  assert.deepEqual(itemRefs({ refs: ['조역 1:3'] }), ['조역 1:3']);
  assert.deepEqual(itemRefs({ refs: ['교성 118'], stops: [{ placeId: 'a', refs: ['교성 103'] }] }), ['교성 118', '교성 103']);
  assert.equal(isInEra({ collection: 'history', refs: ['교성 118'], stops: [{ placeId: 'nauvoo' }] }, new Map()), true);
});

test('items are classified by era: PGP books go to 구약, 신약 or 교회 역사; no pgp or dc collection', () => {
  assert.deepEqual([...RETIRED_COLLECTIONS], ['dc', 'pgp', 'saints', 'hymns']);
  assert.equal(refEra('모세 1:1'), 'ot');
  assert.equal(refEra('아브 1:16'), 'ot');
  assert.equal(refEra('조마 1:4'), 'nt');
  assert.equal(refEra('조역 1:17'), 'history');
  assert.equal(refEra('교성 13'), 'history');
  assert.equal(refEra('공식 선언 2'), 'history');
  assert.equal(refEra('이더 1:33'), 'bom');
  assert.equal(refEra('JST 요 1:34'), null);
  assert.equal(isInEra({ collection: 'ot', refs: ['아브 2:20'] }), true);
  assert.equal(isInEra({ collection: 'nt', refs: ['마 24:1–3', '조마 1:1–4'] }), true);
  assert.equal(isInEra({ collection: 'history', refs: ['조역 1:68–72', '교성 13'] }), true);
  assert.equal(isInEra({ collection: 'history', refs: ['모세 7:18–21'] }), false);
  assert.equal(isInEra({ collection: 'history', refs: [] }), true);
  assert.equal(isInEra({ collection: 'ot', stops: [{ placeId: 'x', refs: ['조마 1:4'] }] }, new Map()), false);
  const errs = collectionRuleErrors({
    collections: [{ id: 'ot' }, { id: 'pgp' }],
    events: [{ id: 'e', collection: 'history', refs: ['아브 1:1'] }, { id: 'h', collection: 'history', refs: [] }],
    journeys: [{ id: 'j', collection: 'nt', stops: [{ placeId: 'a', refs: ['모세 1:1'] }] }],
  });
  assert.equal(errs.length, 3);
  assert.match(errs[0], /retired collection: pgp/);
  assert.match(errs[1], /event e is in history/);
  assert.match(errs[2], /journey j is in nt/);
});

test('on disk: no pgp collection or item, and every PGP-grounded item sits in its era', () => {
  const ds = loadAllFromDisk('.');
  assert.deepEqual(collectionRuleErrors(ds), []);
  assert.deepEqual(ds.collections.map(c => c.id), ['ot', 'nt', 'bom', 'history']);
  assert.equal([...ds.events, ...ds.journeys].some(x => x.collection === 'pgp'), false);
  assert.deepEqual(ds.collections.slice(0, 2).map(c => c.nameKo), ['구약', '신약']);
  assert.equal(ds.collections.some(c => c.color === '#B5590B'), false, 'the pgp colour is not reused');
});

test('Church history, D&C included, lives in one collection; moved items keep their ids', () => {
  const ds = loadAllFromDisk('.');
  assert.equal(ds.collections.some(c => c.id === 'dc'), false, 'no 교리와 성약 collection');
  assert.equal([...ds.events, ...ds.journeys].some(x => x.collection === 'dc'), false);
  const col = new Map([...ds.events, ...ds.journeys].map(x => [x.id, x.collection]));
  assert.deepEqual(ds.collections.find(c => c.id === 'history'), { id: 'history', nameKo: '교회 역사', color: '#7B2D8E' });
  for (const id of ['dc-mckay-world-tour-1920', 'dc-binene-tithing-1995', 'pgp-smith-family-move', 'js-lebanon-surgery', 'js-norwich-crop-failure', 'dc-salt-lake-arrival']) {
    assert.equal(col.get(id), 'history', id);
  }
  // former 교리와 성약 items (Task 40): same ids, now 교회 역사, still carrying their D&C refs
  const ev = new Map(ds.events.map(e => [e.id, e]));
  const byId = new Map([...ds.events, ...ds.journeys].map(x => [x.id, x]));
  for (const id of ['dc-zions-camp', 'dc-pioneer-trek', 'dc-lamanite-mission', 'dc-twelve-british-mission', 'dc-westward-gathering', 'dc-twelve-called']) {
    assert.equal(col.get(id), 'history', id);
    assert.ok(itemRefs(byId.get(id), ev).some(r => refVolume(r) === 'dc-testament'), id);
  }
  for (const id of ['js-first-vision', 'js-birth-sharon', 'js-palmyra-move', 'js-cumorah-plates', 'js-harmony-hale']) assert.equal(col.get(id), 'history', id);
});
