import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refVolume, itemRefs, isGrounded, collectionRuleErrors } from '../js/core/collections.js';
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
  const j = { collection: 'dc', stops: [{ placeId: 'a', refs: ['교성 103'] }, { placeId: 'b', eventId: 'e1' }, { placeId: 'c', eventId: 'gone' }] };
  assert.deepEqual(itemRefs(j, ev), ['교성 103', '교성 105']);
  assert.deepEqual(itemRefs({ refs: ['조역 1:3'] }), ['조역 1:3']);
  assert.deepEqual(itemRefs({ refs: ['교성 118'], stops: [{ placeId: 'a', refs: ['교성 103'] }] }), ['교성 118', '교성 103']);
  assert.equal(isGrounded({ collection: 'dc', refs: ['교성 118'], stops: [{ placeId: 'nauvoo' }] }, new Map()), true);
});

test('dc and pgp items need a ref into their own book; other collections need none', () => {
  assert.equal(isGrounded({ collection: 'dc', refs: ['교성 136'] }), true);
  assert.equal(isGrounded({ collection: 'dc', refs: [] }), false);
  assert.equal(isGrounded({ collection: 'dc', refs: ['조역 1:3'] }), false);
  assert.equal(isGrounded({ collection: 'pgp', refs: ['조역 1:68–72'] }), true);
  assert.equal(isGrounded({ collection: 'pgp', refs: ['창 12:4'] }), false);
  assert.equal(isGrounded({ collection: 'history', refs: [] }), true);
  assert.equal(isGrounded({ collection: 'history', refs: ['교성 136'] }), true);
  assert.equal(isGrounded({ collection: 'pgp', stops: [{ placeId: 'x' }] }, new Map()), false);
  const errs = collectionRuleErrors({ events: [{ id: 'e', collection: 'dc', refs: [] }], journeys: [{ id: 'j', collection: 'pgp', stops: [] }] });
  assert.equal(errs.length, 2);
  assert.match(errs[0], /event e is in dc/);
  assert.match(errs[1], /journey j is in pgp/);
});

test('on-disk dc items carry D&C refs and pgp items carry PGP refs', () => {
  assert.deepEqual(collectionRuleErrors(loadAllFromDisk('.')), []);
});

test('Church history lives in its own collection; moved items keep their ids', () => {
  const ds = loadAllFromDisk('.');
  const col = new Map([...ds.events, ...ds.journeys].map(x => [x.id, x.collection]));
  assert.deepEqual(ds.collections.find(c => c.id === 'history'), { id: 'history', nameKo: '교회 역사', color: '#A8205E' });
  for (const id of ['dc-mckay-world-tour-1920', 'dc-binene-tithing-1995', 'pgp-smith-family-move', 'js-lebanon-surgery', 'js-norwich-crop-failure', 'dc-salt-lake-arrival']) {
    assert.equal(col.get(id), 'history', id);
  }
  for (const id of ['dc-zions-camp', 'dc-pioneer-trek', 'dc-lamanite-mission', 'dc-twelve-british-mission', 'dc-westward-gathering', 'dc-twelve-called']) {
    assert.equal(col.get(id), 'dc', id);
  }
  assert.equal(col.get('js-first-vision'), 'pgp');
});
