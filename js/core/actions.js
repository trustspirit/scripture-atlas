// Named store transitions. Pure, no DOM: each action is a patch builder `(state, ...args) => patch | null`
// (null: nothing to change). Their names say where the reader acted (placeFromMap, journeyFromCard, …); the
// UI passes intent (ids, steps), never patch shape. The store binds them once (js/ui/state.js createStore →
// bindActions) and hands out only that `act` and a read-only view, so the flow is one way: UI → act.* →
// store (core/surface.js rules in its normalize) → subscribers render. tests/actions.test.mjs pins every
// patch; tests/layering.test.mjs pins who may reach this module.
// Every builder takes the state first, as the dispatcher passes it (`_state` where the patch does not read it).
//
// The key set of a patch matters, not only its values: core/surface.js reads which keys a patch names (a
// non-null selectedJourneyId without selectedPlaceId closes the place card; a selectedPlaceId without
// surface picks the view), and the bridge watches named keys (core/bridge.js SAIL_CANCEL_KEYS). So each
// action names exactly the keys it means to.
import { settleInitial } from './surface.js';
import { snapOf, depthOf } from './backstack.js';

// ---------- journeys ----------

// Journeys open from five places, named by where the reader is: the list (and the map / schematic tags), the
// ruler, the start panel, a search result, a place card. Each says what else that place needs; the UI passes
// only the id. The open place card closes either way (core/surface.js), unless the same update picks a place.

/** The journey at its first stop, player closed. */
const journeyAt = (id) => ({ selectedJourneyId: id, step: 0, player: false });

/** A journey row in a list, or a journey tag on the map or the schematic. */
export function openJourney(_state, id) {
  return journeyAt(id);
}

/** A bar on the era ruler: the journey, on the 여정 tab. */
export function journeyFromRuler(_state, id) {
  return { ...journeyAt(id), view: 'journeys' };
}

/** A journey on the start panel: the start panel ends, the journey shows on the 여정 tab. */
export function journeyFromStart(_state, id) {
  return { intro: false, ...journeyAt(id), view: 'journeys' };
}

/** A journey search result: on the 여정 tab; the pick ends the search's use (its text stays). */
export function journeyFromSearch(_state, id) {
  return { ...journeyAt(id), view: 'journeys', queryLive: false };
}

/** 「이곳을 지나는 여정」 on a place card: the journey on the 여정 tab, the card closed in the same update. */
export function journeyFromCard(_state, id) {
  return { ...journeyAt(id), view: 'journeys', selectedPlaceId: null };
}

/** Closes the open journey (and its player) onto the list tab `view`. */
export function closeJourney(_state, view = 'journeys') {
  return { selectedJourneyId: null, player: false, step: 0, view };
}

const noCard = (closeCard) => (closeCard ? { selectedPlaceId: null, selectedTempleId: null } : {});

/** The index at its lists: no journey, player or person over them. */
const LISTS = Object.freeze({ selectedJourneyId: null, player: false, step: 0, selectedPersonId: null, personStep: 0 });
const NO_QUERY = Object.freeze({ query: '', queryLive: false, queryKind: null });

/**
 * 여정 / 장소 / 인물 tab in the top bar or the drawer head: closes the journey and ends the start panel. `closeCard`:
 * the open card hides the list (tablets), so it closes too. With words in the search box the tab counts its kind of
 * the results, and shows just those; pressed again it shows every kind. A search typed over an open journey keeps it.
 */
export function showTab(state, view, { closeCard = false } = {}) {
  if (!(state.query || '').trim()) return { view, ...LISTS, intro: false, ...NO_QUERY, ...noCard(closeCard) };
  const hidden = !state.queryLive && !!(state.selectedJourneyId || state.selectedPersonId || (closeCard && (state.selectedPlaceId || state.selectedTempleId)));
  const queryKind = !hidden && state.queryKind === view ? null : view;
  return { view, intro: false, queryKind, ...(state.queryLive ? {} : { ...LISTS, ...noCard(closeCard) }) };
}

/**
 * A button of the rail the index is folded to (beside the player, or on tablets beside a card): the index opens on
 * tab `view`; the journey or person open there stays open. `closeCard` as in showTab.
 */
export function unfoldIndex(state, view, { closeCard = false } = {}) {
  const here = view === 'journeys' ? state.selectedJourneyId : view === 'people' ? state.selectedPersonId : null;
  return { player: false, ...noCard(closeCard), ...(here ? {} : { view, selectedJourneyId: null, step: 0, selectedPersonId: null, personStep: 0, ...NO_QUERY }) };
}

// ---------- player ----------

export function openPlayer(_state) { return { player: true }; }
export function closePlayer(_state) { return { player: false }; }

/** Step `n`, kept within the journey's stops [0, last]. */
export function goToStep(_state, n, last) {
  return { step: Math.max(0, Math.min(last, n)) };
}

/** Autoplay: one stop on. */
export function nextStep(state) {
  return { step: state.step + 1 };
}

// Stops, named by where they are picked.

/** A numbered stop on the map or the schematic: that step; with the player closed, its card too. */
export function stopFromMap(state, step, placeId) {
  return state.player ? { step } : { step, selectedPlaceId: placeId };
}

/** A stop row in the journey detail: that step and its place's card (null: a stop with no place). */
export function stopFromList(_state, step, placeId) {
  return { step, selectedPlaceId: placeId };
}

/** 「장소 카드 보기」 in the player: the stop's card, player closed. */
export function stopCardFromPlayer(_state, placeId) {
  return { player: false, selectedPlaceId: placeId };
}

/** The player has opened paused once (returning over the bridge): later opens play. */
export function releaseHold(_state) {
  return { playerHold: false };
}

// ---------- the Lehi bridge ----------

/** The ship has sailed: the schematic takes over the journey `id` (its landfall plays there). */
export function crossToSchematic(_state, id) {
  return { surface: 'schematic', bridge: id, selectedJourneyId: null, player: false, step: 0 };
}

/** 「← 세계 지도로」 on the landfall banner: back to journey `id`'s last stop (`last`), player open and paused. */
export function returnFromBridge(_state, id = null, last = 0) {
  if (!id) return { surface: 'map', bridge: null };
  return { surface: 'map', bridge: null, selectedJourneyId: id, step: last, player: true, playerHold: true, selectedPlaceId: null };
}

// ---------- places ----------
// A place card opens from five places, named by where the reader picked it.

/** A place on the map or the schematic: its card; outside a journey the list shows 장소. */
export function placeFromMap(state, id) {
  return { selectedPlaceId: id, player: false, ...(state.selectedJourneyId ? {} : { view: 'places' }) };
}

/** A place row in a list: its card, nothing else changes. */
export function placeFromList(_state, id) {
  return { selectedPlaceId: id };
}

/** A place search result: its card; the pick ends the search's use and the player. */
export function placeFromSearch(state, id) {
  return { selectedPlaceId: id, queryLive: false, ...(state.player ? { player: false } : {}) };
}

// A hymn or 「성도들」 chapter (Task 54) is a section of a card: picking one opens the card that holds it and
// names the section the card scrolls to (`cardFocus`: {kind: 'hymn' | 'saints' | 'event', id}; a new object each
// pick, so picking the same one again scrolls again).
const focusOf = (focus) => Object.freeze({ kind: focus.kind, id: focus.id });

/** A hymn or 「성도들」 search result: the card that holds it, scrolled to it; as placeFromSearch otherwise. */
export function sectionFromSearch(state, placeId, focus) {
  return { ...placeFromSearch(state, placeId), cardFocus: focusOf(focus) };
}

/** An old `#hymn=` / `#saints=` link typed while the app runs (ui/backstack.js): scroll the card it opened to it. */
export function focusSection(_state, focus) {
  return { cardFocus: focusOf(focus) };
}

/**
 * A related event on a place card (다른 곳에 표시된 관련 사건): the card of the place it is pinned at, scrolled to
 * that event (`cardFocus` {kind: 'event', id}); as a `#place=` link otherwise.
 */
export function eventOnCard(state, placeId, eventId) {
  return { ...placeFromLink(state, placeId), cardFocus: focusOf({ kind: 'event', id: eventId }) };
}

/** A `#place=` link arriving while the app runs. */
export function placeFromLink(_state, id) {
  return { selectedPlaceId: id, player: false, view: 'places' };
}

/** The landfall's origin chip (schematic): that place on the world map, the journey closed. */
export function placeFromLandfall(_state, id) {
  return { surface: 'map', bridge: null, selectedJourneyId: null, player: false, step: 0, selectedPlaceId: id, view: 'places' };
}

export function closeCard(_state) {
  return { selectedPlaceId: null };
}

// ---------- views ----------

export function showSchematic(_state) { return { surface: 'schematic' }; }
export function showMap(_state) { return { surface: 'map' }; }

/**
 * Escape: closes the innermost layer the store holds — a temple card, the card (unless it is the player's stop), then
 * the player, then the journey, then the person (F3), then the schematic (back to the map; not while it is still unfolding,
 * `zooming`). null when nothing is open.
 */
export function closeInnermost(state, { zooming = false } = {}) {
  if (state.selectedTempleId && !(state.selectedJourneyId && state.player)) return { selectedTempleId: null };
  if (state.selectedPlaceId && !(state.selectedJourneyId && state.player)) return { selectedPlaceId: null };
  if (state.player) return { player: false };
  if (state.selectedJourneyId) return { selectedJourneyId: null, step: 0 };
  if (state.selectedPersonId) return { selectedPersonId: null, personStep: 0 };
  if (state.surface === 'schematic' && !zooming) return { surface: 'map' };
  return null;
}

/**
 * Back / Forward onto a history snapshot (ui/backstack.js). `placeId` / `journeyId` are the snapshot's ids
 * the index still knows (else null), `templeId` its temple card (F4), `personId` its person (F3), `bridge` the bridge state to restore. The step resets when the
 * snapshot names another journey than the one open.
 */
export function restoreHistory(state, snap, { placeId, journeyId, bridge, templeId = null, personId = null }) {
  return {
    // F3: the person comes back at the step the entry remembers (`pstep`; else the step it is on when it is the
    // one open), and an entry stacked over a card or a person stays stacked
    selectedPersonId: personId,
    personStep: !personId ? 0 : Number.isInteger(snap.pstep) ? snap.pstep : personId === state.selectedPersonId ? state.personStep : 0,
    stacked: personId || journeyId ? Number(snap.stacked) || 0 : 0,
    surface: snap.surface,
    selectedPlaceId: placeId,
    selectedTempleId: templeId,
    // a temple card comes back with the layer that holds it
    ...(templeId && !state.temples ? { temples: true } : {}),
    selectedJourneyId: journeyId,
    player: !!(snap.player && journeyId),
    // a player that was not open comes back paused, at its stop
    ...(snap.player && journeyId && (!state.player || snap.journey !== state.selectedJourneyId) ? { playerHold: true } : {}),
    // the player comes back at the stop the entry remembers
    ...(snap.player && Number.isInteger(snap.step) ? { step: snap.step } : snap.journey !== state.selectedJourneyId ? { step: 0 } : {}),
    bridge,
  };
}

/**
 * The view a linked or restored selection needs (core/surface.js settleInitial), or null. `fromHistory`: Back or
 * Forward onto an entry, whose view is the one it remembers (an open person does not pick it again).
 */
export function settleView(state, ctx, opts = {}) {
  return settleInitial(state, ctx, opts);
}

/** The start panel is over (seen, or a journey opened). */
export function endIntro(_state) {
  return { intro: false };
}

/** 「여정 N개 모두 보기」 on the start panel. */
export function showAllJourneys(_state) {
  return { intro: false, view: 'journeys' };
}

// ---------- search and filters ----------

/** Typing in the search box: the search is in use while it holds text. Other words are asked of every kind again. */
export function setQuery(_state, query) {
  return { query, queryLive: !!query.trim(), queryKind: null };
}

export function clearQuery(_state) {
  return { ...NO_QUERY };
}

/** 「모든 결과 보기」 over the results of one kind (showTab). */
export function showAllKinds(_state) {
  return { queryKind: null };
}

/** A search example on the start panel (행 17, 나부, …): runs it. */
export function runExample(_state, query) {
  return { query, queryLive: true, queryKind: null, intro: false };
}

/**
 * A collection chip. With every collection in `order` on, the one pressed shows alone (what a reader who presses 구약
 * is after); then each joins or leaves. The last one off brings them all back: the lists are never empty for it.
 */
export function toggleCollection(state, id, order) {
  if (state.collections.size === order.length) return { collections: new Set([id]) };
  const next = new Set(state.collections);
  if (next.has(id)) next.delete(id); else next.add(id);
  return { collections: next.size ? next : new Set(order) };
}

/** 「모두 보기」 beside the chips. */
export function allCollections(_state, order) {
  return { collections: new Set(order) };
}

export function setYearRange(_state, range) {
  return { yearRange: range };
}

export function clearYearRange(_state) {
  return { yearRange: null };
}

/** Every collection and every year again (「모두 보기」 on a search the filters cut short). */
export function clearFilters(_state, order) {
  return { collections: new Set(order), yearRange: null };
}

/**
 * An old `#hymn=` / `#saints=` / `collections=` link typed in while the app runs: the eras and year range it
 * needs (core/hash.js linkFilters) so its card can open. `filters`: {collections, yearRange?}.
 */
export function filtersFromLink(_state, filters) {
  if (!filters) return null;
  return {
    collections: new Set(filters.collections),
    ...('yearRange' in filters ? { yearRange: filters.yearRange } : {}),
  };
}

// ---------- map layers ----------

export function setSatellite(_state, on) { return { satellite: on }; }
export function setEras(_state, on) { return { eras: on }; }
export function setEraChoice(_state, choice) { return { eraChoice: choice }; }

/** 「글이 길수록 오래 머무르기」: autoplay stays on a stop as long as its text takes to read. */
export function setDwellByText(_state, on) { return { dwellByText: on }; }

// ---------- temples (F4) ----------
// A temple card is a card of its own (`selectedTempleId`), never at the same time as a place card
// (core/surface.js closes the one the other replaces). Temples are drawn only while the 「성전」 layer is on.

/** 「성전」 in the 「지도 설정·기호」 menu. Switching it off closes an open temple card with it. */
export function setTemples(_state, on) {
  return on ? { temples: true } : { temples: false, selectedTempleId: null };
}

/** A temple marker on the map: its card (the place card closes), the player ends. */
export function templeFromMap(_state, id) {
  return { selectedTempleId: id, selectedPlaceId: null, player: false };
}

/**
 * 「성전 정보 보기」 on a temple-place's card (a place of kind "temple" with a `templeId`): the temple's card
 * replaces the place card, with the layer that holds it switched on (as a link or a search pick).
 */
export function templeFromPlace(_state, id) {
  return { temples: true, selectedTempleId: id, selectedPlaceId: null, player: false };
}

/**
 * A temple search result: its card with the layer switched on, on the map (also when picked over the
 * schematic); the pick ends the search's use and the player.
 */
export function templeFromSearch(state, id) {
  return { surface: 'map', temples: true, selectedTempleId: id, selectedPlaceId: null, queryLive: false, ...(state.player ? { player: false } : {}) };
}

/** A `#temple=` link arriving while the app runs: its card with the layer on, on the map. */
export function templeFromLink(_state, id) {
  return { surface: 'map', temples: true, selectedTempleId: id, selectedPlaceId: null, player: false };
}

export function closeTemple(_state) {
  return { selectedTempleId: null };
}

// ---------- people (F3) ----------
// A person (data/people.json) opens in the index where a journey's detail shows, never with a journey open
// (core/surface.js closes the person a journey pick replaces). Their events are stepped through like a
// journey's stops (`personStep`), shown on the map, or on the schematic for the Book of Mormon. While a person
// is open the eras and the year range are set aside and come back when it closes (core/people.js
// personFilterPatch, a store rule). Every opening closes the journey, the player, the place card and the
// temple card, and starts at the person's first event.
const personAt = (id) => ({
  selectedPersonId: id, personStep: 0, selectedJourneyId: null, player: false, step: 0,
  selectedPlaceId: null, selectedTempleId: null, intro: false,
});

/** A 「인물」 search result: the pick ends the search's use (its text stays). */
export function personFromSearch(_state, id) {
  return { ...personAt(id), queryLive: false };
}

/** A row of the 인물 tab: closing the person returns to that list. */
export function personFromList(_state, id) {
  return personAt(id);
}

/** What a stacked pick sits on: the depth of what is open now (core/backstack.js), at least one layer. */
const stackOn = (state) => Math.max(1, depthOf(snapOf(state)));

/**
 * A name tapped in an event's text (a place card, the person card, the unplaced events): `stacked`, so it is a
 * Back entry of its own over what it replaces (as F1's popover is) and Back returns there — the card, or the
 * person whose card held the name, at its step.
 */
export function personFromCard(state, id) {
  return { ...personAt(id), stacked: stackOn(state) };
}

/** 「이 인물의 여정」 on a person card: the journey, stacked over the person (Back returns to it, at its step). */
export function journeyFromPerson(state, id) {
  return { ...journeyAt(id), view: 'journeys', stacked: stackOn(state) };
}

/** A `#person=` link arriving while the app runs: closed, it leaves the reader on the people. */
export function personFromLink(_state, id) {
  return { ...personAt(id), view: 'people' };
}

/**
 * Event `n` of the open person, kept within [0, last]. A place card left open follows to the event's place
 * (`placeId`; null closes it: an event with no place).
 */
export function personStepTo(state, n, last, placeId = null) {
  return { personStep: Math.max(0, Math.min(last, n)), ...(state.selectedPlaceId ? { selectedPlaceId: placeId } : {}) };
}

export function closePerson(_state) {
  return { selectedPersonId: null, personStep: 0 };
}

// ---------- data ----------

/** Card-only detail arrived (js/core/load.js): the views that show it draw again. */
export function detailArrived(state) {
  return { detail: state.detail + 1 };
}

/** @type {Record<string, (state: any, ...args: any[]) => (object | null)>} */
const ACTIONS = {
  openJourney, journeyFromRuler, journeyFromStart, journeyFromSearch, journeyFromCard, closeJourney, showTab, unfoldIndex,
  openPlayer, closePlayer, goToStep, nextStep, stopFromMap, stopFromList, stopCardFromPlayer, releaseHold,
  crossToSchematic, returnFromBridge,
  placeFromMap, placeFromList, placeFromSearch, sectionFromSearch, focusSection, eventOnCard, placeFromLink, placeFromLandfall, closeCard,
  showSchematic, showMap, closeInnermost, restoreHistory, settleView, endIntro, showAllJourneys,
  setQuery, clearQuery, showAllKinds, runExample, toggleCollection, allCollections, setYearRange, clearYearRange, clearFilters,
  filtersFromLink, setSatellite, setEras, setEraChoice, setDwellByText, detailArrived,
  setTemples, templeFromMap, templeFromPlace, templeFromSearch, templeFromLink, closeTemple,
  personFromSearch, personFromList, personFromCard, personFromLink, personStepTo, closePerson, journeyFromPerson,
};
export const ACTION_NAMES = Object.freeze(Object.keys(ACTIONS));

/**
 * The dispatcher: the actions bound to the store's own reader and writer — `act.openJourney(id)` builds the
 * patch from the current state and applies it (the writer runs core/surface.js and notifies). Returns the
 * patch applied, or null when the action had nothing to change. Called once, inside createStore.
 */
export function bindActions(store) { // { get, set }: the store's own reader and writer (js/ui/state.js)
  const act = {};
  for (const [name, build] of Object.entries(ACTIONS)) {
    act[name] = (...args) => {
      const patch = build(store.get(), ...args);
      if (patch) store.set(patch);
      return patch;
    };
  }
  return Object.freeze(act);
}
