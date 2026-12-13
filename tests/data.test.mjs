import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../js/core/validate.js';
import { loadAllFromDisk } from './helpers.mjs';

test('on-disk dataset passes validation', () => {
  assert.deepEqual(validate(loadAllFromDisk('.')), []);
});

test('on-disk dataset has sample content', () => {
  const ds = loadAllFromDisk('.');
  assert.equal(ds.collections.length, 7);
  assert.ok(ds.places.some(p => p.id === 'jerusalem'));
  assert.ok(ds.events.some(e => e.placeId === 'bethlehem'));
});
