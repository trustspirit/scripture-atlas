// js/core/actions.js: every named transition's exact patch (its key set matters to core/surface.js), the
// selection rules once the store applies them, and the dispatcher.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/core/actions.js';
import { createStore, initialState, ReadonlySet } from '../js/ui/state.js';
import { surfacePatch } from '../js/core/surface.js';

// the app's own initial state (a new state key reaches these tests by itself)
const base = initialState({ collections: [{ id: 'ot' }, { id: 'nt' }, { id: 'bom' }] });
const ctx = {
  journeyView: (id) => ({ 'paul-journey-1': 'map', 'paul-journey-2': 'map', 'bom-alma-flight': 'schematic' }[id] || null),
  placeKind: (id) => ({ jerusalem: 'map', antioch: 'map', zarahemla: 'schematic' }[id] || 'none'),
};
/** A store with the app's normalize, starting from base + `over`, and its actions. */
const app = (over = {}) => {
  const store = createStore({ ...base, ...over }, { normalize: (n, p, prev) => surfacePatch(n, p, prev, ctx) });
  return { store, act: store.act };
};

// ---------- journeys ----------

test('openJourney: the journey at its first stop, player closed', () => {
  assert.deepEqual(A.openJourney(base, 'paul-journey-1'), { selectedJourneyId: 'paul-journey-1', step: 0, player: false });
});

test('a journey from the ruler, the start panel, a search result, a card: exactly the keys that place needs', () => {
  assert.deepEqual(A.journeyFromRuler(base, 'j'), { selectedJourneyId: 'j', step: 0, player: false, view: 'journeys' });
  assert.deepEqual(A.journeyFromCard(base, 'j'), { selectedJourneyId: 'j', step: 0, player: false, view: 'journeys', selectedPlaceId: null });
  assert.deepEqual(A.journeyFromStart(base, 'j'), { intro: false, selectedJourneyId: 'j', step: 0, player: false, view: 'journeys' });
  assert.deepEqual(A.journeyFromSearch(base, 'j'), { selectedJourneyId: 'j', step: 0, player: false, view: 'journeys', queryLive: false });
});

test('closeJourney: onto the 여정 tab by default, or the tab named', () => {
  assert.deepEqual(A.closeJourney(base), { selectedJourneyId: null, player: false, step: 0, view: 'journeys' });
  assert.deepEqual(A.closeJourney(base, 'places'), { selectedJourneyId: null, player: false, step: 0, view: 'places' });
});

test('showTab: the tab, journey closed, start panel over', () => {
  assert.deepEqual(A.showTab(base, 'places'), { view: 'places', selectedJourneyId: null, player: false, step: 0, intro: false, selectedPersonId: null, personStep: 0, query: '', queryLive: false, queryKind: null });
});

test('showTab during a search: the search stays, narrowed to the kind the tab counts; pressed again, every kind', () => {
  const searching = { ...base, query: '바울', queryLive: true };
  const p = A.showTab(searching, 'people');
  assert.deepEqual(p, { view: 'people', intro: false, queryKind: 'people' });
  assert.equal(A.showTab({ ...searching, ...p }, 'people').queryKind, null);
  assert.equal(A.showTab({ ...searching, ...p }, 'journeys').queryKind, 'journeys');
});

test('showTab with a result open and its text still in the box: back to the results of that kind, never past them', () => {
  const open = { ...base, query: '바울', selectedJourneyId: 'paul-journey-1', queryKind: 'journeys' };
  const p = A.showTab(open, 'journeys');
  assert.deepEqual([p.selectedJourneyId, p.queryKind], [null, 'journeys'], 'the list was hidden: it is shown, not widened');
  assert.ok(!('query' in p));
  // on tablets a card hides the list too
  const card = { ...base, query: '바울', selectedPlaceId: 'jerusalem', queryKind: 'places' };
  assert.deepEqual([A.showTab(card, 'places', { closeCard: true }).queryKind, A.showTab(card, 'places').queryKind], ['places', null]);
});

test('other words are asked of every kind again', () => {
  const s = { ...base, query: '바울', queryLive: true, queryKind: 'people' };
  assert.equal(A.setQuery(s, '바울의').queryKind, null);
  assert.equal(A.clearQuery(s).queryKind, null);
  assert.equal(A.runExample(s, '행 17').queryKind, null);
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
  act.journeyFromRuler('paul-journey-1');
  assert.equal(store.get().selectedPlaceId, null);
  assert.equal(store.get().step, 0);
});

test('rule: choosing a place inside a journey keeps the journey', () => {
  const { store, act } = app({ selectedJourneyId: 'paul-journey-1', step: 2 });
  act.placeFromMap('antioch');
  assert.equal(store.get().selectedJourneyId, 'paul-journey-1');
  assert.equal(store.get().selectedPlaceId, 'antioch');
  assert.equal(store.get().view, 'journeys'); // inside a journey the tab stays
  act.placeFromList('jerusalem');
  assert.equal(store.get().selectedJourneyId, 'paul-journey-1');
  act.stopFromList(4, 'jerusalem');
  assert.deepEqual([store.get().selectedJourneyId, store.get().step, store.get().selectedPlaceId], ['paul-journey-1', 4, 'jerusalem']);
});

test('rule: a schematic journey opens the schematic, a schematic place too', () => {
  const { store, act } = app();
  act.openJourney('bom-alma-flight');
  assert.equal(store.get().surface, 'schematic');
  act.closeJourney();
  act.placeFromMap('jerusalem');
  assert.equal(store.get().surface, 'map');
  act.placeFromMap('zarahemla');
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

test('stopFromMap: with the player open only the step, else the stop card too', () => {
  assert.deepEqual(A.stopFromMap({ ...base, player: true }, 2, 'antioch'), { step: 2 });
  assert.deepEqual(A.stopFromMap(base, 2, 'antioch'), { step: 2, selectedPlaceId: 'antioch' });
});

test('stopFromList: the step and its place (null for a stop with no place)', () => {
  assert.deepEqual(A.stopFromList(base, 1, 'antioch'), { step: 1, selectedPlaceId: 'antioch' });
  assert.deepEqual(A.stopFromList(base, 1, null), { step: 1, selectedPlaceId: null });
});

test('stopCardFromPlayer: the card, player closed', () => {
  assert.deepEqual(A.stopCardFromPlayer(base, 'antioch'), { player: false, selectedPlaceId: 'antioch' });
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

test('placeFromMap: outside a journey the list shows 장소', () => {
  assert.deepEqual(A.placeFromMap(base, 'jerusalem'), { selectedPlaceId: 'jerusalem', player: false, view: 'places' });
  assert.deepEqual(A.placeFromMap({ ...base, selectedJourneyId: 'j' }, 'jerusalem'), { selectedPlaceId: 'jerusalem', player: false });
});

test('placeFromList: only the place', () => {
  assert.deepEqual(A.placeFromList(base, 'jerusalem'), { selectedPlaceId: 'jerusalem' });
});

test('sectionFromSearch: a hymn or 「성도들」 pick opens its card and names the section to scroll to (Task 54)', () => {
  const p = A.sectionFromSearch(base, 'carthage-il', { kind: 'hymn', id: 'a-poor-wayfaring-man-of-grief', extra: 1 });
  assert.deepEqual(p, { selectedPlaceId: 'carthage-il', queryLive: false, cardFocus: { kind: 'hymn', id: 'a-poor-wayfaring-man-of-grief' } });
  assert.ok(Object.isFrozen(p.cardFocus));
  assert.deepEqual(A.sectionFromSearch({ ...base, player: true }, 'x', { kind: 'saints', id: 's' }), { selectedPlaceId: 'x', queryLive: false, player: false, cardFocus: { kind: 'saints', id: 's' } });
  // a new object each pick: picking the same one again scrolls again
  assert.notEqual(A.sectionFromSearch(base, 'x', { kind: 'saints', id: 's' }).cardFocus, A.sectionFromSearch(base, 'x', { kind: 'saints', id: 's' }).cardFocus);
});

test('focusSection: an old #hymn= / #saints= link typed while the app runs scrolls the card it opened', () => {
  assert.deepEqual(A.focusSection(base, { kind: 'saints', id: 'saints-1-30' }), { cardFocus: { kind: 'saints', id: 'saints-1-30' } });
});

test('filtersFromLink: the eras and year range an old link needs to open its card', () => {
  assert.deepEqual(A.filtersFromLink(base, { collections: ['nt', 'ot'], yearRange: null }), { collections: new Set(['nt', 'ot']), yearRange: null });
  assert.deepEqual(A.filtersFromLink(base, { collections: new Set(['nt']) }), { collections: new Set(['nt']) });
  assert.equal(A.filtersFromLink(base, null), null);
});

test('placeFromSearch: ends the search use; ends the player only when open', () => {
  assert.deepEqual(A.placeFromSearch(base, 'jerusalem'), { selectedPlaceId: 'jerusalem', queryLive: false });
  assert.deepEqual(A.placeFromSearch({ ...base, player: true }, 'jerusalem'), { selectedPlaceId: 'jerusalem', queryLive: false, player: false });
});

test('placeFromLink / closeCard / placeFromLandfall', () => {
  assert.deepEqual(A.placeFromLink(base, 'jerusalem'), { selectedPlaceId: 'jerusalem', player: false, view: 'places' });
  assert.deepEqual(A.closeCard(base), { selectedPlaceId: null });
  assert.deepEqual(A.placeFromLandfall(base, 'jerusalem'), {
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
    selectedPersonId: null, personStep: 0, stacked: 0, surface: 'map', selectedPlaceId: null, selectedTempleId: null, selectedJourneyId: 'j', player: true, playerHold: true, bridge: null,
  });
  assert.deepEqual(A.restoreHistory(s, { surface: 'schematic', journey: null, place: 'z' }, { placeId: 'z', journeyId: null, bridge: 'b' }), {
    selectedPersonId: null, personStep: 0, stacked: 0, surface: 'schematic', selectedPlaceId: 'z', selectedTempleId: null, selectedJourneyId: null, player: false, step: 0, bridge: 'b',
  });
  // F4: a temple card comes back with its layer
  assert.deepEqual(A.restoreHistory(base, { surface: 'map', journey: null, temple: 't' }, { placeId: null, journeyId: null, bridge: null, templeId: 't' }), {
    selectedPersonId: null, personStep: 0, stacked: 0, surface: 'map', selectedPlaceId: null, selectedTempleId: 't', temples: true, selectedJourneyId: null, player: false, bridge: null,
  });
});

test('restoreHistory: the player comes back at the stop its entry remembers', () => {
  const to = (s, snap) => A.restoreHistory(s, { surface: 'map', journey: 'j', ...snap }, { placeId: null, journeyId: 'j', bridge: null });
  assert.equal(to(base, { player: true, step: 9 }).step, 9);
  assert.equal(to({ ...base, selectedJourneyId: 'j', step: 2 }, { player: true, step: 9 }).step, 9);
  assert.ok(!('step' in to({ ...base, selectedJourneyId: 'j', step: 2 }, { player: false, step: 0 })), 'the player closed: the step stays');
  // paused, whether its journey was open (a link with a stop typed over it) or not
  assert.equal(to({ ...base, selectedJourneyId: 'j', step: 2 }, { player: true, step: 9 }).playerHold, true);
  assert.equal(to(base, { player: true, step: 9 }).playerHold, true);
  assert.ok(!('playerHold' in to({ ...base, selectedJourneyId: 'j', player: true, step: 2 }, { player: true, step: 9 })), 'already open: as it is');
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
  assert.deepEqual(A.setQuery(base, '행 17'), { query: '행 17', queryLive: true, queryKind: null });
  assert.deepEqual(A.setQuery(base, '  '), { query: '  ', queryLive: false, queryKind: null });
  assert.deepEqual(A.clearQuery(base), { query: '', queryLive: false, queryKind: null });
  assert.deepEqual(A.runExample(base, '나부'), { query: '나부', queryLive: true, queryKind: null, intro: false });
  assert.deepEqual(A.showAllKinds(base), { queryKind: null });
});

test('a search pick keeps the journey the results showed over (Task 47 m-3)', () => {
  const { store, act } = app({ selectedJourneyId: 'paul-journey-1' });
  act.setQuery('예루');
  assert.equal(store.get().selectedJourneyId, 'paul-journey-1');
  act.placeFromSearch('jerusalem');
  assert.deepEqual([store.get().selectedJourneyId, store.get().selectedPlaceId, store.get().queryLive], ['paul-journey-1', 'jerusalem', false]);
});

test('toggleCollection: the first one picked shows alone, the next ones join it, and none is ever all of them', () => {
  const order = ['ot', 'nt', 'bom'];
  const p = A.toggleCollection(base, 'nt', order);
  assert.deepEqual([...p.collections], ['nt']);
  assert.notEqual(p.collections, base.collections);
  const with_ = (...ids) => ({ ...base, collections: new Set(ids) });
  assert.deepEqual([...A.toggleCollection(with_('ot'), 'nt', order).collections].sort(), ['nt', 'ot']);
  assert.deepEqual([...A.toggleCollection(with_('ot', 'nt'), 'nt', order).collections], ['ot']);
  assert.deepEqual([...A.toggleCollection(with_('ot'), 'ot', order).collections], order, 'the last one off: every one, never an empty list');
});

test('allCollections: every collection again', () => {
  assert.deepEqual([...A.allCollections({ ...base, collections: new Set(['ot']) }, ['ot', 'nt', 'bom']).collections], ['ot', 'nt', 'bom']);
});

test('year range', () => {
  assert.deepEqual(A.setYearRange(base, [-1000, 0]), { yearRange: [-1000, 0] });
  assert.deepEqual(A.clearYearRange(base), { yearRange: null });
});

test('showTab over a card that hides the list (tablets): the card closes too', () => {
  const p = A.showTab({ ...base, selectedPlaceId: 'jerusalem' }, 'people', { closeCard: true });
  assert.deepEqual([p.view, p.selectedPlaceId, p.selectedTempleId], ['people', null, null]);
  assert.ok(!('selectedPlaceId' in A.showTab(base, 'people')), 'beside the list the card stays');
});

test('unfoldIndex: a rail button opens the index on its tab, or on what is open there', () => {
  const j = { ...base, selectedJourneyId: 'j', player: true, step: 5 };
  assert.deepEqual(A.unfoldIndex(j, 'journeys'), { player: false }, 'the journey the player was playing');
  assert.deepEqual(A.unfoldIndex(j, 'places'), { player: false, view: 'places', selectedJourneyId: null, step: 0, selectedPersonId: null, personStep: 0, query: '', queryLive: false, queryKind: null }, 'the list, not an old search over it');
  assert.deepEqual(A.unfoldIndex({ ...base, selectedPersonId: 'paul', selectedPlaceId: 'rome' }, 'people', { closeCard: true }), { player: false, selectedPlaceId: null, selectedTempleId: null });
  assert.equal(A.unfoldIndex({ ...base, selectedPlaceId: 'rome' }, 'places', { closeCard: true }).view, 'places');
});

test('clearFilters: every collection and every year; the search stays', () => {
  const p = A.clearFilters({ ...base, collections: new Set(['ot']), yearRange: [1, 2], query: '갈릴리' }, ['ot', 'nt']);
  assert.deepEqual([...p.collections], ['ot', 'nt']);
  assert.equal(p.yearRange, null);
  assert.ok(!('query' in p));
});

// ---------- layers, data ----------

test('map layers', () => {
  assert.deepEqual(A.setSatellite(base, true), { satellite: true });
  assert.deepEqual(A.setEras(base, false), { eras: false });
  assert.equal(base.dwellByText, false, 'playing holds every stop the same moment until the reader asks');
  assert.deepEqual(A.setDwellByText(base, true), { dwellByText: true });
  assert.deepEqual(A.setEraChoice(base, 'auto'), { eraChoice: 'auto' });
});

// ---------- temples (F4) ----------

test('temples: the 「성전」 switch; off closes an open temple card', () => {
  assert.equal(base.temples, false);
  assert.equal(base.selectedTempleId, null);
  assert.deepEqual(A.setTemples(base, true), { temples: true });
  assert.deepEqual(A.setTemples({ ...base, temples: true, selectedTempleId: 't' }, false), { temples: false, selectedTempleId: null });
});

test('temples: a card from the map, the search, a link; closeTemple', () => {
  assert.deepEqual(A.templeFromMap(base, 't'), { selectedTempleId: 't', selectedPlaceId: null, player: false });
  assert.deepEqual(A.templeFromSearch(base, 't'), { surface: 'map', temples: true, selectedTempleId: 't', selectedPlaceId: null, queryLive: false });
  assert.deepEqual(A.templeFromSearch({ ...base, player: true }, 't'), { surface: 'map', temples: true, selectedTempleId: 't', selectedPlaceId: null, queryLive: false, player: false });
  assert.deepEqual(A.templeFromLink(base, 't'), { surface: 'map', temples: true, selectedTempleId: 't', selectedPlaceId: null, player: false });
  assert.deepEqual(A.templeFromPlace({ ...base, selectedPlaceId: 'st-george-ut' }, 't'), { temples: true, selectedTempleId: 't', selectedPlaceId: null, player: false });
  assert.deepEqual(A.closeTemple(base), { selectedTempleId: null });
});

test('temples: Escape closes the temple card first', () => {
  assert.deepEqual(A.closeInnermost({ ...base, selectedTempleId: 't', selectedJourneyId: 'j' }), { selectedTempleId: null });
});

test('rule: a temple card and a place card share the drawer; a journey pick and the schematic close a temple card', () => {
  const { store, act } = app({ temples: true });
  act.templeFromMap('st-george-utah');
  assert.equal(store.get().selectedTempleId, 'st-george-utah');
  act.placeFromMap('jerusalem');
  assert.deepEqual([store.get().selectedPlaceId, store.get().selectedTempleId], ['jerusalem', null]);
  act.templeFromMap('st-george-utah');
  assert.deepEqual([store.get().selectedPlaceId, store.get().selectedTempleId], [null, 'st-george-utah']);
  act.openJourney('paul-journey-1');
  assert.equal(store.get().selectedTempleId, null);
  act.templeFromMap('st-george-utah');
  assert.equal(store.get().selectedJourneyId, 'paul-journey-1', 'a temple picked over a journey keeps the journey');
  act.showSchematic();
  assert.equal(store.get().selectedTempleId, null);
  // a search pick over the schematic comes back to the map with its card
  act.templeFromSearch('seoul-korea');
  assert.deepEqual([store.get().surface, store.get().selectedTempleId, store.get().temples], ['map', 'seoul-korea', true]);
  // the switch through the store
  act.setTemples(false);
  assert.equal(store.get().temples, false);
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

// ---------- the store hands out no writer ----------

test('the store offers a read-only view and its actions, nothing else', () => {
  const { store } = app();
  assert.deepEqual(Object.keys(store).sort(), ['act', 'get', 'subscribe']);
  assert.ok(Object.isFrozen(store));
  assert.throws(() => { store.set = () => {}; });
  assert.equal(store.act, store.act, 'one dispatcher, made once');
  const writes = [];
  store.subscribe((s, patch) => writes.push(patch));
  // every action reaches its writer through the dispatcher only
  store.act.openJourney('paul-journey-1');
  assert.equal(writes.length, 1);
});

test('the state handed out cannot be changed: frozen, its Sets and arrays read-only', () => {
  const { store, act } = app();
  const s = store.get();
  assert.ok(Object.isFrozen(s));
  assert.throws(() => { s.step = 3; }, TypeError);
  assert.ok(s.collections instanceof ReadonlySet);
  assert.ok(Object.isFrozen(s.collections));
  // no writer on the view at all, and none reachable through Set's own methods
  for (const m of ['add', 'delete', 'clear']) assert.equal(s.collections[m], undefined, m);
  assert.throws(() => Set.prototype.add.call(s.collections, 'x'), TypeError);
  assert.throws(() => Set.prototype.delete.call(s.collections, 'ot'), TypeError);
  assert.throws(() => Set.prototype.clear.call(s.collections), TypeError);
  assert.throws(() => { s.collections.size = 0; }, TypeError);
  assert.deepEqual([...s.collections].sort(), ['bom', 'nt', 'ot'], 'unchanged after every attempt');
  // what views and actions use still works
  assert.equal(s.collections.has('ot'), true);
  assert.equal(s.collections.size, 3);
  assert.deepEqual([...new Set(s.collections)].sort(), ['bom', 'nt', 'ot']);
  const seen = []; s.collections.forEach((v) => seen.push(v));
  assert.deepEqual(seen.sort(), ['bom', 'nt', 'ot']);
  act.toggleCollection('ot', ['ot', 'nt', 'bom']);
  act.toggleCollection('nt', ['ot', 'nt', 'bom']);
  assert.deepEqual([...store.get().collections].sort(), ['nt', 'ot']);
  assert.ok(store.get().collections instanceof ReadonlySet);
  act.setYearRange([-1000, 30]);
  assert.ok(Object.isFrozen(store.get().yearRange));
  assert.throws(() => { store.get().yearRange[0] = 5; }, TypeError);
  assert.equal(s.step, 0, 'an old snapshot stays as it was');
});

test('a Set that is not changed keeps its identity across updates (views compare it)', () => {
  const { store, act } = app();
  const before = store.get().collections;
  act.openJourney('paul-journey-1');
  assert.equal(store.get().collections, before);
});

test('every subscriber is handed the same frozen patch: one cannot change what the next one reads', () => {
  const { store, act } = app();
  const got = [];
  store.subscribe((_s, patch) => {
    assert.ok(Object.isFrozen(patch));
    const key = Object.keys(patch)[0];
    assert.throws(() => { patch[key] = 'tampered'; }, TypeError);
    assert.throws(() => { delete patch[key]; }, TypeError);
    assert.throws(() => { patch.extra = 1; }, TypeError);
    got.push(patch);
  });
  store.subscribe((_s, patch) => got.push(patch));
  act.openJourney('paul-journey-1');
  assert.equal(got.length, 2);
  assert.equal(got[0], got[1]);
  assert.equal(got[1].selectedJourneyId, 'paul-journey-1');
  // a patch carrying a Set hands out the read-only view, not the Set the action built
  act.toggleCollection('ot', ['ot', 'nt', 'bom']);
  assert.ok(got.at(-1).collections instanceof ReadonlySet);
  assert.equal(got.at(-1).collections, store.get().collections);
});

test('eventOnCard: a related event opens the card it is pinned at, scrolled to that event', () => {
  const p = A.eventOnCard({ ...base, player: true }, 'libnah', 'tirhakah-libnah');
  assert.deepEqual(p, { selectedPlaceId: 'libnah', player: false, view: 'places', cardFocus: { kind: 'event', id: 'tirhakah-libnah' } });
  assert.ok(Object.isFrozen(p.cardFocus));
  assert.notEqual(A.eventOnCard(base, 'x', 'e').cardFocus, A.eventOnCard(base, 'x', 'e').cardFocus); // the same pick again scrolls again
});

test('actions: personFromList opens the person at the first event, closing the journey', () => {
  const p = A.personFromList({ ...base, selectedJourneyId: 'paul-journey-1', personStep: 4 }, 'paul');
  assert.equal(p.selectedPersonId, 'paul');
  assert.equal(p.personStep, 0);
  assert.equal(p.selectedJourneyId, null);
  assert.equal(p.intro, false);
  assert.ok(!('queryLive' in p));
});
