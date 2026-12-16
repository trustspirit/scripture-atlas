import { test } from 'node:test';
import assert from 'node:assert/strict';
import { surfacePatch, settleInitial } from '../js/core/surface.js';

const ctx = {
  journeyView: (id) => ({ 'bom-alma-flight': 'schematic', 'paul-journey-1': 'map', 'bom-lehi-arabia': 'map' }[id] || null),
  placeKind: (id) => ({ zarahemla: 'schematic', jerusalem: 'map', tishbe: 'none' }[id] || 'none'),
};
const base = { surface: 'map', selectedPlaceId: null, selectedJourneyId: null, player: false, step: 0, bridge: null };
const run = (prev, patch) => surfacePatch({ ...prev, ...patch }, patch, prev, ctx) || {};

test('selecting a schematic journey on the map switches to the schematic', () => {
  assert.deepEqual(run(base, { selectedJourneyId: 'bom-alma-flight', step: 0 }), { surface: 'schematic' });
});

test('selecting a map journey on the schematic switches back to the map', () => {
  const prev = { ...base, surface: 'schematic' };
  assert.deepEqual(run(prev, { selectedJourneyId: 'paul-journey-1' }), { surface: 'map' });
});

test('selecting a schematic place switches to the schematic; a mapped place switches back', () => {
  assert.deepEqual(run(base, { selectedPlaceId: 'zarahemla' }), { surface: 'schematic' });
  assert.deepEqual(run({ ...base, surface: 'schematic' }, { selectedPlaceId: 'jerusalem' }), { surface: 'map' });
  assert.deepEqual(run(base, { selectedPlaceId: 'tishbe' }), {});
  assert.deepEqual(run({ ...base, surface: 'schematic' }, { selectedPlaceId: 'tishbe' }), {});
});

test('a schematic stop card during a schematic journey keeps the view and the journey', () => {
  const prev = { ...base, surface: 'schematic', selectedJourneyId: 'bom-alma-flight', step: 2 };
  assert.deepEqual(run(prev, { selectedPlaceId: 'zarahemla', step: 3 }), {});
});

test('switching the view drops a journey that cannot be shown there, but keeps the card', () => {
  const prev = { ...base, surface: 'schematic', selectedJourneyId: 'bom-alma-flight', player: true, step: 2, selectedPlaceId: 'zarahemla' };
  assert.deepEqual(run(prev, { surface: 'map' }), { selectedJourneyId: null, player: false, step: 0 });
  const prev2 = { ...base, selectedJourneyId: 'paul-journey-1', selectedPlaceId: 'jerusalem' };
  assert.deepEqual(run(prev2, { surface: 'schematic' }), { selectedJourneyId: null, player: false, step: 0 });
});

test('a mapped place opened while a schematic journey plays leaves for the map and closes the journey', () => {
  const prev = { ...base, surface: 'schematic', selectedJourneyId: 'bom-alma-flight', player: true, step: 1 };
  assert.deepEqual(run(prev, { selectedPlaceId: 'jerusalem' }), { surface: 'map', selectedJourneyId: null, player: false, step: 0 });
});

test('an explicit surface in the patch wins over the place rule', () => {
  assert.deepEqual(run(base, { surface: 'map', selectedPlaceId: 'zarahemla' }), {});
});

test('the Lehi bridge state ends on the map or with another journey', () => {
  const prev = { ...base, surface: 'schematic', bridge: 'bom-lehi-arabia' };
  assert.deepEqual(run(prev, { surface: 'map' }), { bridge: null });
  assert.deepEqual(run(prev, { selectedJourneyId: 'bom-alma-flight' }), { bridge: null });
  assert.deepEqual(run(prev, { selectedPlaceId: 'zarahemla' }), {});
});

test('returning over the bridge selects the map journey on the map', () => {
  const prev = { ...base, surface: 'schematic', bridge: 'bom-lehi-arabia' };
  const patch = { surface: 'map', selectedJourneyId: 'bom-lehi-arabia', step: 4, player: true, bridge: null };
  assert.deepEqual(run(prev, patch), {});
});

test('a deep link settles on the view its selection needs', () => {
  const st = (o) => ({ ...base, ...o });
  // a schematic journey linked without view= opens the schematic
  assert.deepEqual(settleInitial(st({ selectedJourneyId: 'bom-alma-flight' }), ctx), { surface: 'schematic' });
  // a mapped place linked with view=schematic opens the map
  assert.deepEqual(settleInitial(st({ surface: 'schematic', selectedPlaceId: 'jerusalem' }), ctx), { surface: 'map' });
  // a map journey linked with view=schematic opens the map
  assert.deepEqual(settleInitial(st({ surface: 'schematic', selectedJourneyId: 'paul-journey-1' }), ctx), { surface: 'map' });
  // a place that is on neither keeps the linked view
  assert.equal(settleInitial(st({ surface: 'schematic', selectedPlaceId: 'tishbe' }), ctx), null);
  assert.equal(settleInitial(st({ surface: 'schematic', selectedPlaceId: 'zarahemla' }), ctx), null);
});

test('opening another journey closes the open place card unless the same update picks a place', () => {
  const prev = { ...base, selectedPlaceId: 'jerusalem' };
  assert.deepEqual(run(prev, { selectedJourneyId: 'paul-journey-1', step: 0, player: false }), { selectedPlaceId: null });
  const during = { ...base, selectedJourneyId: 'paul-journey-1', selectedPlaceId: 'jerusalem' };
  assert.deepEqual(run(during, { selectedJourneyId: 'bom-lehi-arabia', step: 0 }), { selectedPlaceId: null });
  assert.deepEqual(run(prev, { selectedJourneyId: 'paul-journey-1', selectedPlaceId: 'jerusalem' }), {});
});

test('picking a place inside the open journey keeps the journey', () => {
  const prev = { ...base, selectedJourneyId: 'paul-journey-1', step: 1 };
  assert.deepEqual(run(prev, { selectedPlaceId: 'jerusalem', player: false }), {});
  // steps and the player leave the card alone
  const again = { ...prev, selectedPlaceId: 'jerusalem' };
  assert.deepEqual(run(again, { step: 2 }), {});
  assert.deepEqual(run(again, { player: true, step: 0 }), {});
});

test('picking the journey already open closes a stop card picked in it (owner rule, Task 47)', () => {
  const again = { ...base, selectedJourneyId: 'paul-journey-1', step: 1, selectedPlaceId: 'jerusalem' };
  assert.deepEqual(run(again, { selectedJourneyId: 'paul-journey-1', step: 0, player: false }), { selectedPlaceId: null });
  // a history entry restoring both keeps both
  assert.deepEqual(run(base, { selectedJourneyId: 'paul-journey-1', selectedPlaceId: 'jerusalem' }), {});
});
