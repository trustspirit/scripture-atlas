// The card's 개략도 section explains its numbered boxes: the plate's legend is hidden while a place is chosen,
// so the card, numbered like the plate, says what a dashed box means (owner 2026-12-20, schematic item 5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { installFakeDom } from './fakedom.mjs';
import { loadAllFromDisk } from './helpers.mjs';

installFakeDom();
const { buildIndex } = await import('../js/core/query.js');
const { createStore, initialState } = await import('../js/ui/state.js');
const { renderDetail } = await import('../js/ui/detail.js');
const { relationsOf } = await import('../js/core/schematic.js');

const ds = loadAllFromDisk(fileURLToPath(new URL('..', import.meta.url)));
const index = buildIndex(ds);
const sch = JSON.parse(readFileSync(new URL('../data/schematic/bom.json', import.meta.url), 'utf8'))[0];
const draw = (id) => {
  const root = document.createElement('div');
  renderDetail(root, id, ds, index, createStore(initialState(ds)), { sch, detail: { status: 'ready' } });
  return root;
};

test('schematic card: a place with a disputed relation keys the solid and dashed boxes', () => {
  assert.ok(relationsOf(sch, 'zarahemla').some(r => r.disputed));
  const key = draw('zarahemla').querySelector('.rels-key');
  assert.ok(key, 'the key is drawn');
  assert.match(key.textContent, /본문/);
  assert.match(key.textContent, /해석에 따라 다름/);
  assert.ok(key.querySelector('.rel__n--d'), 'the key shows a dashed box');
});

test('schematic card: no key when every relation is plain', () => {
  const plain = sch.nodes.map(n => n.placeId).find(id => { const r = relationsOf(sch, id); return r.length && !r.some(x => x.disputed); });
  assert.ok(plain, 'some place has only plain relations');
  assert.equal(draw(plain).querySelector('.rels-key'), null);
});
