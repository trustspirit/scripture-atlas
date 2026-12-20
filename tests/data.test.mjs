import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../js/core/validate.js';
import { loadAllFromDisk } from './helpers.mjs';

test('on-disk dataset passes validation', () => {
  assert.deepEqual(validate(loadAllFromDisk('.')), []);
});

test('on-disk dataset has sample content', () => {
  const ds = loadAllFromDisk('.');
  assert.equal(ds.collections.length, 4); // 교리와 성약 merged into 교회 역사 (Task 40); 값진 진주 split by era (Task 44); 「성도들」 and 찬송가 attached to the eras' cards (Task 54)
  assert.ok(ds.places.some(p => p.id === 'jerusalem'));
  assert.ok(ds.events.some(e => e.placeId === 'bethlehem'));
});

test('on-disk schematic passes validation', async () => {
  const { validateSchematic } = await import('../js/core/schematic.js');
  const ds = loadAllFromDisk('.');
  assert.equal(ds.schematics.length, 1);
  for (const s of ds.schematics) assert.deepEqual(validateSchematic(s, ds), []);
});

test('every Book of Mormon place without coordinates is on the schematic or listed as unplaced', () => {
  const ds = loadAllFromDisk('.');
  const nodes = new Set([...ds.schematics[0].nodes, ...(ds.schematics[0].unplaced || [])].map(n => n.placeId));
  const bomUnknown = ds.places.filter(p => !p.coord && ds.events.some(e => e.placeId === p.id && e.collection === 'bom'));
  const missing = bomUnknown.filter(p => !nodes.has(p.id)).map(p => p.id);
  assert.deepEqual(missing, []);
});

test('related links never repeat a source of the same entry', () => {
  const ds = loadAllFromDisk('.');
  const dup = [...ds.places, ...ds.journeys].flatMap(x => (x.links || [])
    .filter(l => (x.sources || []).some(s => s.url === l.url)).map(l => `${x.id}: ${l.url}`));
  assert.deepEqual(dup, []);
});

test('the destruction at the Savior\'s death names every city 3 Nephi 9 calls (relatedPlaceIds)', async () => {
  const { readFileSync } = await import('node:fs');
  const ev = JSON.parse(readFileSync(new URL('../data/events/bom.json', import.meta.url), 'utf8')).find(e => e.id === 'bom-zarahemla-destroyed');
  for (const id of ['city-of-moroni', 'city-of-moronihah', 'city-of-gilgal-bom', 'city-of-onihah', 'city-of-mocum', 'city-of-jerusalem-bom', 'city-of-gadiandi', 'city-of-gadiomnah', 'city-of-jacob', 'city-of-gimgimno', 'jacobugath', 'city-of-laman', 'city-of-josh', 'city-of-gad', 'city-of-kishkumen']) {
    assert.ok(ev.relatedPlaceIds.includes(id), id);
  }
});
