// URL hash deep links: "#view=schematic&place=zarahemla", "#view=schematic&journey=bom-alma-flight",
// "#journey=paul-journey-1" (map is the default view and is left out). Pure, no DOM.

import { unwrapLngs } from './path.js';
import { minZoomOf } from './symbols.js';

const SURFACES = ['map', 'schematic'];

/**
 * Ids retired by a content merge → the id of the item that now carries their content, one map per kind
 * (a place and a journey may share an id, so each link kind resolves only in its own map). Task 40: D&C
 * merged into Church history. Old deep links keep working: `#journey=<old>` opens the surviving journey.
 * Add an entry whenever two items are merged; tests check every target exists and no old id is left.
 * The D&C → 교회 역사 move itself kept every id, so it needs no entry. Events are not deep-linked; their
 * map keeps the record for journey stops and future links.
 * Task 44 (collections by era, no `pgp`): 바벨 is 바벨론; the 아브라함서 journey and its five same-story
 * events are one with the 창세기 ones; 조셉 스미스—마태's Olivet event is one with 마 24.
 */
export const MERGED_IDS = Object.freeze({
  place: Object.freeze({ babel: 'babylon' }),
  journey: Object.freeze({ 'pgp-abraham': 'ot-abraham' }),
  event: Object.freeze({
    'abraham-ur-pgp': 'abraham-ur',
    'abraham-haran-pgp': 'abraham-haran',
    'abraham-shechem-pgp': 'abraham-shechem',
    'abraham-bethel-pgp': 'abraham-bethel',
    'abraham-egypt-pgp': 'abraham-egypt',
    'js-matthew-olivet': 'olivet-discourse',
  }),
});

/** The live id for `id` in one kind's map: its survivor when merged away (following chains), else `id`. */
export function resolveId(id, aliases = {}) {
  let cur = id;
  for (let i = 0; cur && Object.prototype.hasOwnProperty.call(aliases, cur) && i < 8; i++) cur = aliases[cur];
  return cur;
}

/** {surface, placeId, journeyId} from a location hash; anything unknown falls back to the map. Merged ids resolve. */
export function parseHash(hash, aliases = MERGED_IDS) {
  const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const view = params.get('view');
  return {
    surface: SURFACES.includes(view) ? view : 'map',
    placeId: resolveId(params.get('place') || null, aliases.place),
    journeyId: resolveId(params.get('journey') || null, aliases.journey),
  };
}

/** Hash for the parts of `state` worth linking to ('' for the plain map). */
export function hashFor(state) {
  const parts = [];
  if (state.surface === 'schematic') parts.push(['view', 'schematic']);
  if (state.selectedJourneyId) parts.push(['journey', state.selectedJourneyId]);
  if (state.selectedPlaceId) parts.push(['place', state.selectedPlaceId]);
  if (!parts.length) return '';
  return `#${parts.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

/** Zoom a place deep link opens at (or the current zoom, if already closer). */
export const PLACE_LINK_ZOOM = 6;

/**
 * Camera {center, zoom} that shows a place (a deep link, a list or search pick); null when it has no map
 * coordinate. Never zooms out; a detail place (`minzoom`) opens at least at the zoom it is drawn from.
 */
export function placeCamera(place, currentZoom = 0, floor = PLACE_LINK_ZOOM) {
  if (!place || !Array.isArray(place.coord)) return null;
  return { center: place.coord, zoom: Math.max(currentZoom || 0, floor, minZoomOf(place)) };
}

/**
 * Startup view for a linked map selection, usable before the map has loaded (camera changes need no
 * style): {camera} for a place, {bounds: [[w, s], [e, n]]} for a journey's mapped stops (unwrapped
 * across the antimeridian), or null when nothing on the map is linked. A merged (old) id frames its survivor.
 */
export function linkedView(state, { placeById, journeyById }, aliases = MERGED_IDS) {
  if (state.surface !== 'map') return null;
  if (state.selectedJourneyId) {
    const j = journeyById.get(resolveId(state.selectedJourneyId, aliases.journey));
    const coords = unwrapLngs((j ? j.stops : []).map(s => placeById.get(s.placeId)).filter(p => p && Array.isArray(p.coord)).map(p => p.coord));
    if (!coords.length) return null;
    const lngs = coords.map(c => c[0]);
    const lats = coords.map(c => c[1]);
    return { bounds: [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]] };
  }
  const camera = state.selectedPlaceId ? placeCamera(placeById.get(resolveId(state.selectedPlaceId, aliases.place))) : null;
  return camera ? { camera } : null;
}
