import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GROUNDED, refVolume, itemRefs, isGrounded, collectionRuleErrors } from '../js/core/collections.js';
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
  assert.equal(isGrounded({ collection: 'history', refs: ['교성 118'], stops: [{ placeId: 'nauvoo' }] }, new Map()), true);
});

test('pgp items need a ref into their own book; history (D&C included) and other collections need none', () => {
  assert.deepEqual(Object.keys(GROUNDED), ['pgp']);
  assert.equal(isGrounded({ collection: 'pgp', refs: ['조역 1:68–72'] }), true);
  assert.equal(isGrounded({ collection: 'pgp', refs: ['창 12:4'] }), false);
  assert.equal(isGrounded({ collection: 'history', refs: [] }), true);
  assert.equal(isGrounded({ collection: 'history', refs: ['교성 136'] }), true);
  assert.equal(isGrounded({ collection: 'pgp', stops: [{ placeId: 'x' }] }, new Map()), false);
  const errs = collectionRuleErrors({ events: [{ id: 'e', collection: 'pgp', refs: [] }, { id: 'h', collection: 'history', refs: [] }], journeys: [{ id: 'j', collection: 'pgp', stops: [] }] });
  assert.equal(errs.length, 2);
  assert.match(errs[0], /event e is in pgp/);
  assert.match(errs[1], /journey j is in pgp/);
});

test('on-disk pgp items carry PGP refs', () => {
  assert.deepEqual(collectionRuleErrors(loadAllFromDisk('.')), []);
});

test('Church history, D&C included, lives in one collection; moved items keep their ids', () => {
  const ds = loadAllFromDisk('.');
  assert.equal(ds.collections.some(c => c.id === 'dc'), false, 'no 교리와 성약 collection');
  assert.equal([...ds.events, ...ds.journeys].some(x => x.collection === 'dc'), false);
  const col = new Map([...ds.events, ...ds.journeys].map(x => [x.id, x.collection]));
  assert.deepEqual(ds.collections.find(c => c.id === 'history'), { id: 'history', nameKo: '교회 역사', color: '#A8205E' });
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
  assert.equal(col.get('js-first-vision'), 'pgp');
});
