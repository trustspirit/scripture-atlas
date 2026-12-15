// URL hash deep links: "#view=schematic&place=zarahemla", "#view=schematic&journey=bom-alma-flight",
// "#journey=paul-journey-1" (map is the default view and is left out). Pure, no DOM.

import { unwrapLngs } from './path.js';

const SURFACES = ['map', 'schematic'];

/** {surface, placeId, journeyId} from a location hash; anything unknown falls back to the map. */
export function parseHash(hash) {
  const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const view = params.get('view');
  return {
    surface: SURFACES.includes(view) ? view : 'map',
    placeId: params.get('place') || null,
    journeyId: params.get('journey') || null,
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

/** Camera {center, zoom} that shows a linked place; null when it has no map coordinate. */
export function placeCamera(place, currentZoom = 0) {
  if (!place || !Array.isArray(place.coord)) return null;
  return { center: place.coord, zoom: Math.max(currentZoom || 0, PLACE_LINK_ZOOM) };
}

/**
 * Startup view for a linked map selection, usable before the map has loaded (camera changes need no
 * style): {camera} for a place, {bounds: [[w, s], [e, n]]} for a journey's mapped stops (unwrapped
 * across the antimeridian), or null when nothing on the map is linked.
 */
export function linkedView(state, { placeById, journeyById }) {
  if (state.surface !== 'map') return null;
  if (state.selectedJourneyId) {
    const j = journeyById.get(state.selectedJourneyId);
    const coords = unwrapLngs((j ? j.stops : []).map(s => placeById.get(s.placeId)).filter(p => p && Array.isArray(p.coord)).map(p => p.coord));
    if (!coords.length) return null;
    const lngs = coords.map(c => c[0]);
    const lats = coords.map(c => c[1]);
    return { bounds: [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]] };
  }
  const camera = state.selectedPlaceId ? placeCamera(placeById.get(state.selectedPlaceId)) : null;
  return camera ? { camera } : null;
}
