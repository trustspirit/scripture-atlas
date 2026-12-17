// js/core/actions.js: every named transition's exact patch (its key set matters to core/surface.js), the
// selection rules once the store applies them, and the dispatcher.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/core/actions.js';
import { createStore } from '../js/ui/state.js';
import { surfacePatch } from '../js/core/surface.js';

const base = {
  collections: new Set(['ot', 'nt', 'bom']), yearRange: null, query: '', queryLive: false,
  selectedPlaceId: null, selectedJourneyId: null, step: 0, view: 'journeys', player: false,
  satellite: false, eras: false, eraChoice: 'auto', surface: 'map', bridge: null, playerHold: false,
  intro: false, detail: 0,
};
const ctx = {
  journeyView: (id) => ({ 'paul-journey-1': 'map', 'paul-journey-2': 'map', 'bom-alma-flight': 'schematic' }[id] || null),
  placeKind: (id) => ({ jerusalem: 'map', antioch: 'map', zarahemla: 'schematic' }[id] || 'none'),
};
/** A store with the app's normalize, starting from base + `over`, and its bound actions. */
const app = (over = {}) => {
  const store = createStore({ ...base, ...over }, { normalize: (n, p, prev) => surfacePatch(n, p, prev, ctx) });
  return { store, act: A.bindActions(store) };
};

// ---------- journeys ----------

test('openJourney: the journey at its first stop, player closed', () => {
  assert.deepEqual(A.openJourney(base, 'paul-journey-1'), { selectedJourneyId: 'paul-journey-1', step: 0, player: false });
});

test('openJourney options add exactly their keys', () => {
  assert.deepEqual(A.openJourney(base, 'j', { tab: true }), { selectedJourneyId: 'j', step: 0, player: false, view: 'journeys' });
  assert.deepEqual(A.openJourney(base, 'j', { tab: true, clearPlace: true }), { selectedJourneyId: 'j', step: 0, player: false, view: 'journeys', selectedPlaceId: null });
  assert.deepEqual(A.openJourney(base, 'j', { endIntro: true, tab: true }), { intro: false, selectedJourneyId: 'j', step: 0, player: false, view: 'journeys' });
  assert.deepEqual(A.openJourney(base, 'j', { tab: true, endSearch: true }), { selectedJourneyId: 'j', step: 0, player: false, view: 'journeys', queryLive: false });
});

test('closeJourney: onto the 여정 tab by default, or the tab named', () => {
  assert.deepEqual(A.closeJourney(base), { selectedJourneyId: null, player: false, step: 0, view: 'journeys' });
  assert.deepEqual(A.closeJourney(base, 'places'), { selectedJourneyId: null, player: false, step: 0, view: 'places' });
});

test('showTab: the tab, journey closed, start panel over', () => {
  assert.deepEqual(A.showTab(base, 'places'), { view: 'places', selectedJourneyId: null, player: false, step: 0, intro: false });
});

// ---------- selection rules (through the store) ----------

test('rule: choosing a journey after a place clears the place', () => {
  const { store, act } = app({ selectedPlaceId: 'jerusalem', view: 'places' });
  act.openJourney('paul-journey-1');
  assert.equal(store.get().selectedJourneyId, 'paul-journey-1');
  assert.equal(store.get().selectedPlaceId, null);
});

test('rule: choosing the open journey again (list, ruler, search) closes a stop card', () => {
  const { store, act } = app({ selectedJourneyId: 'paul-journey-1', selectedPlaceId: 'antioch', step: 3 });
  act.openJourney('paul-journey-1', { tab: true });
  assert.equal(store.get().selectedPlaceId, null);
  assert.equal(store.get().step, 0);
});

test('rule: choosing a place inside a journey keeps the journey', () => {
  const { store, act } = app({ selectedJourneyId: 'paul-journey-1', step: 2 });
  act.pickPlace('antioch');
  assert.equal(store.get().selectedJourneyId, 'paul-journey-1');
  assert.equal(store.get().selectedPlaceId, 'antioch');
  assert.equal(store.get().view, 'journeys'); // inside a journey the tab stays
  act.selectPlace('jerusalem');
  assert.equal(store.get().selectedJourneyId, 'paul-journey-1');
  act.pickStop(4, 'jerusalem');
  assert.deepEqual([store.get().selectedJourneyId, store.get().step, store.get().selectedPlaceId], ['paul-journey-1', 4, 'jerusalem']);
});

test('rule: a schematic journey opens the schematic, a schematic place too', () => {
  const { store, act } = app();
  act.openJourney('bom-alma-flight');
  assert.equal(store.get().surface, 'schematic');
  act.closeJourney();
  act.pickPlace('jerusalem');
  assert.equal(store.get().surface, 'map');
  act.pickPlace('zarahemla');
  assert.equal(store.get().surface, 'schematic');
});

// ---------- player ----------

test('player open / close', () => {
  assert.deepEqual(A.openPlayer(base), { player: true });
  assert.deepEqual(A.closePlayer(base), { player: false });
});

test('goToStep keeps the step within the stops', () => {
  assert.deepEqual(A.goToStep(base, 3, 5), { step: 3 });
  assert.deepEqual(A.goToStep(base, -1, 5), { step: 0 });
  assert.deepEqual(A.goToStep(base, 9, 5), { step: 5 });
});

test('nextStep: one stop on', () => {
  assert.deepEqual(A.nextStep({ ...base, step: 4 }), { step: 5 });
});

test('showStop: with the player open only the step, else the stop card too', () => {
  assert.deepEqual(A.showStop({ ...base, player: true }, 2, 'antioch'), { step: 2 });
  assert.deepEqual(A.showStop(base, 2, 'antioch'), { step: 2, selectedPlaceId: 'antioch' });
});

test('pickStop: the step and its place (null for a stop with no place)', () => {
  assert.deepEqual(A.pickStop(base, 1, 'antioch'), { step: 1, selectedPlaceId: 'antioch' });
  assert.deepEqual(A.pickStop(base, 1, null), { step: 1, selectedPlaceId: null });
});

test('openStopCard: the card, player closed', () => {
  assert.deepEqual(A.openStopCard(base, 'antioch'), { player: false, selectedPlaceId: 'antioch' });
});

test('releaseHold', () => {
  assert.deepEqual(A.releaseHold(base), { playerHold: false });
});

// ---------- bridge ----------

test('crossToSchematic: the schematic carries the journey on', () => {
  assert.deepEqual(A.crossToSchematic(base, 'bom-lehi-arabia'), { surface: 'schematic', bridge: 'bom-lehi-arabia', selectedJourneyId: null, player: false, step: 0 });
});

test('returnFromBridge: to the last stop, player open and held; with no journey, only the map', () => {
  assert.deepEqual(A.returnFromBridge(base, 'bom-lehi-arabia', 7), {
    surface: 'map', bridge: null, selectedJourneyId: 'bom-lehi-arabia', step: 7, player: true, playerHold: true, selectedPlaceId: null,
  });
  assert.deepEqual(A.returnFromBridge(base), { surface: 'map', bridge: null });
});

// ---------- places ----------

test('pickPlace: outside a journey the list shows 장소', () => {
  assert.deepEqual(A.pickPlace(base, 'jerusalem'), { selectedPlaceId: 'jerusalem', player: false, view: 'places' });
  assert.deepEqual(A.pickPlace({ ...base, selectedJourneyId: 'j' }, 'jerusalem'), { selectedPlaceId: 'jerusalem', player: false });
});

test('selectPlace: only the place', () => {
  assert.deepEqual(A.selectPlace(base, 'jerusalem'), { selectedPlaceId: 'jerusalem' });
});

test('pickResultPlace: ends the search use; ends the player only when open', () => {
  assert.deepEqual(A.pickResultPlace(base, 'jerusalem'), { selectedPlaceId: 'jerusalem', queryLive: false });
  assert.deepEqual(A.pickResultPlace({ ...base, player: true }, 'jerusalem'), { selectedPlaceId: 'jerusalem', queryLive: false, player: false });
});

test('linkPlace / closeCard / placeOnWorldMap', () => {
  assert.deepEqual(A.linkPlace(base, 'jerusalem'), { selectedPlaceId: 'jerusalem', player: false, view: 'places' });
  assert.deepEqual(A.closeCard(base), { selectedPlaceId: null });
  assert.deepEqual(A.placeOnWorldMap(base, 'jerusalem'), {
    surface: 'map', bridge: null, selectedJourneyId: null, player: false, step: 0, selectedPlaceId: 'jerusalem', view: 'places',
  });
});

// ---------- views ----------

test('showSchematic / showMap', () => {
  assert.deepEqual(A.showSchematic(base), { surface: 'schematic' });
  assert.deepEqual(A.showMap(base), { surface: 'map' });
});

test('closeInnermost: card, then player, then journey, then the schematic; null when nothing is open', () => {
  assert.deepEqual(A.closeInnermost({ ...base, selectedPlaceId: 'p' }), { selectedPlaceId: null });
  // the player's own stop is not a card layer of its own
  assert.deepEqual(A.closeInnermost({ ...base, selectedPlaceId: 'p', selectedJourneyId: 'j', player: true }), { player: false });
  assert.deepEqual(A.closeInnermost({ ...base, selectedJourneyId: 'j', step: 3 }), { selectedJourneyId: null, step: 0 });
  assert.deepEqual(A.closeInnermost({ ...base, surface: 'schematic' }), { surface: 'map' });
  assert.equal(A.closeInnermost({ ...base, surface: 'schematic' }, { zooming: true }), null);
  assert.equal(A.closeInnermost(base), null);
});

test('restoreHistory: the snapshot; the step resets only for another journey', () => {
  const s = { ...base, selectedJourneyId: 'j', step: 4 };
  assert.deepEqual(A.restoreHistory(s, { surface: 'map', journey: 'j', player: 1 }, { placeId: null, journeyId: 'j', bridge: null }), {
    surface: 'map', selectedPlaceId: null, selectedJourneyId: 'j', player: true, bridge: null,
  });
  assert.deepEqual(A.restoreHistory(s, { surface: 'schematic', journey: null, place: 'z' }, { placeId: 'z', journeyId: null, bridge: 'b' }), {
    surface: 'schematic', selectedPlaceId: 'z', selectedJourneyId: null, player: false, step: 0, bridge: 'b',
  });
});

test('settleView: the view a linked journey needs, else null', () => {
  assert.deepEqual(A.settleView({ ...base, selectedJourneyId: 'bom-alma-flight' }, ctx), { surface: 'schematic' });
  assert.equal(A.settleView({ ...base, selectedJourneyId: 'paul-journey-1' }, ctx), null);
});

test('endIntro / showAllJourneys', () => {
  assert.deepEqual(A.endIntro(base), { intro: false });
  assert.deepEqual(A.showAllJourneys(base), { intro: false, view: 'journeys' });
});

// ---------- search and filters ----------

test('setQuery: live while the box holds text', () => {
  assert.deepEqual(A.setQuery(base, '행 17'), { query: '행 17', queryLive: true });
  assert.deepEqual(A.setQuery(base, '  '), { query: '  ', queryLive: false });
  assert.deepEqual(A.clearQuery(base), { query: '', queryLive: false });
  assert.deepEqual(A.runExample(base, '나부'), { query: '나부', queryLive: true, intro: false });
});

test('a search pick keeps the journey the results showed over (Task 47 m-3)', () => {
  const { store, act } = app({ selectedJourneyId: 'paul-journey-1' });
  act.setQuery('예루');
  assert.equal(store.get().selectedJourneyId, 'paul-journey-1');
  act.pickResultPlace('jerusalem');
  assert.deepEqual([store.get().selectedJourneyId, store.get().selectedPlaceId, store.get().queryLive], ['paul-journey-1', 'jerusalem', false]);
});

test('toggleCollection / toggleAllCollections build a new Set', () => {
  const p = A.toggleCollection(base, 'nt');
  assert.deepEqual([...p.collections].sort(), ['bom', 'ot']);
  assert.notEqual(p.collections, base.collections);
  assert.deepEqual([...A.toggleCollection({ ...base, collections: new Set(['ot']) }, 'nt').collections].sort(), ['nt', 'ot']);
  assert.deepEqual([...A.toggleAllCollections(base, ['ot', 'nt', 'bom']).collections], []);
  assert.deepEqual([...A.toggleAllCollections({ ...base, collections: new Set(['ot']) }, ['ot', 'nt', 'bom']).collections], ['ot', 'nt', 'bom']);
});

test('year range', () => {
  assert.deepEqual(A.setYearRange(base, [-1000, 0]), { yearRange: [-1000, 0] });
  assert.deepEqual(A.clearYearRange(base), { yearRange: null });
});

// ---------- layers, data ----------

test('map layers', () => {
  assert.deepEqual(A.setSatellite(base, true), { satellite: true });
  assert.deepEqual(A.setEras(base, false), { eras: false });
  assert.deepEqual(A.setEraChoice(base, 'auto'), { eraChoice: 'auto' });
});

test('detailArrived bumps the counter', () => {
  assert.deepEqual(A.detailArrived({ ...base, detail: 4 }), { detail: 5 });
});

// ---------- dispatcher ----------

test('bindActions binds every action; a null patch writes nothing', () => {
  const { store, act } = app();
  assert.deepEqual(Object.keys(act).sort(), [...A.ACTION_NAMES].sort());
  let writes = 0;
  store.subscribe(() => { writes++; });
  assert.equal(act.closeInnermost(), null);
  assert.equal(writes, 0);
  assert.deepEqual(act.openPlayer(), { player: true });
  assert.equal(writes, 1);
  assert.throws(() => { act.extra = 1; });
});
