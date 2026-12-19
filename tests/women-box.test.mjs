// The 여성들의 이야기 box, drawn (js/ui/browse/boxes.js on tests/fakedom.mjs) from the data on disk: every woman
// is told apart by her name as shown (two Marys are not two rows called 「마리아」), and a row shows the events
// picked for her in data/women.json, not every event of the person.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { installFakeDom } from './fakedom.mjs';
import { loadAllFromDisk } from './helpers.mjs';

installFakeDom();
const { buildIndex } = await import('../js/core/query.js');
const { createStore, initialState } = await import('../js/ui/state.js');
const { createBoxes } = await import('../js/ui/browse/boxes.js');

const ds = loadAllFromDisk(fileURLToPath(new URL('..', import.meta.url)));
const index = buildIndex(ds);
const store = createStore(initialState(ds));
const colById = new Map(ds.collections.map(c => [c.id, c]));
const boxes = createBoxes({ ds, index, store, act: {}, map: {}, colById, listDetail: () => ({ status: 'ready' }), listRetry() {} });
const box = boxes.womenBox(store.get());
const heads = box.querySelectorAll('.woman__head');

test('every woman in the box has a name of her own (막달라 마리아 is not a second 「마리아」)', () => {
  const names = heads.map(h => h.querySelector('.item__t').textContent);
  assert.equal(names.length, 40);
  assert.equal(new Set(names).size, names.length, names.filter((n, i) => names.indexOf(n) !== i).join(', '));
  assert.ok(names.some(n => n.includes('막달라')));
});

test('a woman’s row shows the events picked for her (Emma Smith 6, not her 16)', () => {
  const row = heads.find(h => h.dataset.woman === 'emma-smith').parentElement;
  const chips = row.querySelectorAll('.woman__stops li').length;
  assert.ok(chips <= 8, `${chips} chips`);
});

test('a 후기의 선지자 row shows the events and journeys picked for him (Joseph Smith 7 + 1, not 64 + 8)', () => {
  const pbox = boxes.prophetsBox(store.get());
  const row = pbox.querySelectorAll('.prophet__head').find(h => h.dataset.prophet === 'joseph-smith').parentElement;
  assert.equal(row.querySelectorAll('.prophet__stops li').length, 8);
  const taylor = pbox.querySelectorAll('.prophet__head').find(h => h.dataset.prophet === 'john-taylor').parentElement;
  assert.equal(taylor.querySelectorAll('.prophet__stops li').length, 3, 'his three events, no journey');
});
