// Named store transitions. Pure, no DOM: each action is a patch builder `(state, ...args) => patch | null`
// (null: nothing to change). The UI never writes the store directly — it calls these through the one
// dispatcher, bindActions(store) — so the flow is one way: UI → action → store (core/surface.js rules in
// its normalize) → subscribers render. tests/actions.test.mjs pins every patch; tests/layering.test.mjs
// keeps raw `store.set(` out of every other module.
//
// The key set of a patch matters, not only its values: core/surface.js reads which keys a patch names (a
// non-null selectedJourneyId without selectedPlaceId closes the place card; a selectedPlaceId without
// surface picks the view), and the bridge watches named keys (core/bridge.js SAIL_CANCEL_KEYS). So each
// action names exactly the keys it means to.
import { settleInitial } from './surface.js';

// ---------- journeys ----------

/**
 * Opens journey `id` at its first stop, player closed. Options add to the patch:
 * `tab` shows the 여정 tab, `clearPlace` closes the card in the same update (the card's own journey links),
 * `endIntro` ends the start panel, `endSearch` ends the search's use (a pick: its text stays).
 * The open place card closes either way (core/surface.js), unless the same update picks a place.
 */
export function openJourney(state, id, { tab = false, clearPlace = false, endIntro = false, endSearch = false } = {}) {
  return {
    ...(endIntro ? { intro: false } : {}),
    selectedJourneyId: id, step: 0, player: false,
    ...(tab ? { view: 'journeys' } : {}),
    ...(endSearch ? { queryLive: false } : {}),
    ...(clearPlace ? { selectedPlaceId: null } : {}),
  };
}

/** Closes the open journey (and its player) onto the list tab `view`. */
export function closeJourney(state, view = 'journeys') {
  return { selectedJourneyId: null, player: false, step: 0, view };
}

/** 여정 / 장소 tab in the top bar or the drawer head: closes the journey and ends the start panel. */
export function showTab(state, view) {
  return { view, selectedJourneyId: null, player: false, step: 0, intro: false };
}

// ---------- player ----------

export function openPlayer() { return { player: true }; }
export function closePlayer() { return { player: false }; }

/** Step `n`, kept within the journey's stops [0, last]. */
export function goToStep(state, n, last) {
  return { step: Math.max(0, Math.min(last, n)) };
}

/** Autoplay: one stop on. */
export function nextStep(state) {
  return { step: state.step + 1 };
}

/** A numbered stop picked (map, schematic, the stop list): that step; with the player closed, its card too. */
export function showStop(state, step, placeId) {
  return state.player ? { step } : { step, selectedPlaceId: placeId };
}

/** A stop row in the journey detail: that step and its place's card (null: a stop with no place). */
export function pickStop(state, step, placeId) {
  return { step, selectedPlaceId: placeId };
}

/** 「장소 카드 보기」 in the player: the stop's card, player closed. */
export function openStopCard(state, placeId) {
  return { player: false, selectedPlaceId: placeId };
}

/** The player has opened paused once (returning over the bridge): later opens play. */
export function releaseHold() {
  return { playerHold: false };
}

// ---------- the Lehi bridge ----------

/** The ship has sailed: the schematic takes over the journey `id` (its landfall plays there). */
export function crossToSchematic(state, id) {
  return { surface: 'schematic', bridge: id, selectedJourneyId: null, player: false, step: 0 };
}

/** 「← 세계 지도로」 on the landfall banner: back to journey `id`'s last stop (`last`), player open and paused. */
export function returnFromBridge(state, id = null, last = 0) {
  if (!id) return { surface: 'map', bridge: null };
  return { surface: 'map', bridge: null, selectedJourneyId: id, step: last, player: true, playerHold: true, selectedPlaceId: null };
}

// ---------- places ----------

/** A place picked on the map or the schematic: its card; outside a journey the list shows 장소. */
export function pickPlace(state, id) {
  return { selectedPlaceId: id, player: false, ...(state.selectedJourneyId ? {} : { view: 'places' }) };
}

/** A place row in a list: its card, nothing else changes. */
export function selectPlace(state, id) {
  return { selectedPlaceId: id };
}

/** A place search result: its card; the pick ends the search's use and the player. */
export function pickResultPlace(state, id) {
  return { selectedPlaceId: id, queryLive: false, ...(state.player ? { player: false } : {}) };
}

/** A `#place=` link arriving while the app runs. */
export function linkPlace(state, id) {
  return { selectedPlaceId: id, player: false, view: 'places' };
}

export function closeCard() {
  return { selectedPlaceId: null };
}

/** The landfall's origin chip: that place on the world map, the journey closed. */
export function placeOnWorldMap(state, id) {
  return { surface: 'map', bridge: null, selectedJourneyId: null, player: false, step: 0, selectedPlaceId: id, view: 'places' };
}

// ---------- views ----------

export function showSchematic() { return { surface: 'schematic' }; }
export function showMap() { return { surface: 'map' }; }

/**
 * Escape: closes the innermost layer the store holds — the card (unless it is the player's stop), then
 * the player, then the journey, then the schematic (back to the map; not while it is still unfolding,
 * `zooming`). null when nothing is open.
 */
export function closeInnermost(state, { zooming = false } = {}) {
  if (state.selectedPlaceId && !(state.selectedJourneyId && state.player)) return { selectedPlaceId: null };
  if (state.player) return { player: false };
  if (state.selectedJourneyId) return { selectedJourneyId: null, step: 0 };
  if (state.surface === 'schematic' && !zooming) return { surface: 'map' };
  return null;
}

/**
 * Back / Forward onto a history snapshot (ui/backstack.js). `placeId` / `journeyId` are the snapshot's ids
 * the index still knows (else null), `bridge` the bridge state to restore. The step resets when the
 * snapshot names another journey than the one open.
 */
export function restoreHistory(state, snap, { placeId, journeyId, bridge }) {
  return {
    surface: snap.surface,
    selectedPlaceId: placeId,
    selectedJourneyId: journeyId,
    player: !!snap.player,
    ...(snap.journey !== state.selectedJourneyId ? { step: 0 } : {}),
    bridge,
  };
}

/** The view a linked or restored selection needs (core/surface.js settleInitial), or null. */
export function settleView(state, ctx) {
  return settleInitial(state, ctx);
}

/** The start panel is over (seen, or a journey opened). */
export function endIntro() {
  return { intro: false };
}

/** 「여정 N개 모두 보기」 on the start panel. */
export function showAllJourneys() {
  return { intro: false, view: 'journeys' };
}

// ---------- search and filters ----------

/** Typing in the search box: the search is in use while it holds text. */
export function setQuery(state, query) {
  return { query, queryLive: !!query.trim() };
}

export function clearQuery() {
  return { query: '', queryLive: false };
}

/** A search example on the start panel (행 17, 나부, …): runs it. */
export function runExample(state, query) {
  return { query, queryLive: true, intro: false };
}

/** A collection chip: that collection on or off. */
export function toggleCollection(state, id) {
  const next = new Set(state.collections);
  if (next.has(id)) next.delete(id); else next.add(id);
  return { collections: next };
}

/** 「모두」: every collection in `order` on, or — when all are on already — none. */
export function toggleAllCollections(state, order) {
  const allOn = state.collections.size === order.length;
  return { collections: new Set(allOn ? [] : order) };
}

export function setYearRange(state, range) {
  return { yearRange: range };
}

export function clearYearRange() {
  return { yearRange: null };
}

// ---------- map layers ----------

export function setSatellite(state, on) { return { satellite: on }; }
export function setEras(state, on) { return { eras: on }; }
export function setEraChoice(state, choice) { return { eraChoice: choice }; }

// ---------- data ----------

/** Card-only detail arrived (js/core/load.js): the views that show it draw again. */
export function detailArrived(state) {
  return { detail: state.detail + 1 };
}

const ACTIONS = {
  openJourney, closeJourney, showTab,
  openPlayer, closePlayer, goToStep, nextStep, showStop, pickStop, openStopCard, releaseHold,
  crossToSchematic, returnFromBridge,
  pickPlace, selectPlace, pickResultPlace, linkPlace, closeCard, placeOnWorldMap,
  showSchematic, showMap, closeInnermost, restoreHistory, settleView, endIntro, showAllJourneys,
  setQuery, clearQuery, runExample, toggleCollection, toggleAllCollections, setYearRange, clearYearRange,
  setSatellite, setEras, setEraChoice, detailArrived,
};
export const ACTION_NAMES = Object.freeze(Object.keys(ACTIONS));

/**
 * The dispatcher: the store's actions, bound — `act.openJourney(id, opts)` builds the patch from the
 * current state and applies it (store.set runs core/surface.js and notifies). Returns the patch applied,
 * or null when the action had nothing to change. The only place that writes the store.
 */
export function bindActions(store) {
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
