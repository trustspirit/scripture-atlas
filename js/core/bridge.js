// World map ↔ Book of Mormon schematic: the "portal" over the Americas, the zoom-through timing and
// the sea-crossing bridge sequence. Pure, no DOM.
//
// Book of Mormon geography: the Church takes no position on where the events took place, so nothing
// here points at a region of the Americas. The portal is a bracket drawn out in the Atlantic beside
// both continents as a whole, and its label sits on open sea.
import { smoothPath } from './path.js';

/** The two American continents as a whole (degrees). Only used to decide whether they are on screen. */
export const AMERICAS = { west: -170, east: -34, south: -56, north: 72 };

/** Camera box for "flying toward the Americas": both continents and the portal label beside them. */
export const AMERICAS_VIEW = [[-128, -54], [-6, 60]];

/** Portal shows while the map is zoomed out at least this far. */
export const PORTAL_MAX_ZOOM = 4.2;

export const PORTAL_TEXT = '몰몬경 미 대륙 · 개략도로 보기';
/** The label as drawn on the map (two lines). */
export const PORTAL_LINES = ['몰몬경 미 대륙', '개략도로 보기  →'];

// A ")" bracket at sea in the Atlantic, from south of Greenland to the Drake Passage. Every waypoint
// (and the smoothed curve between them) was checked against OpenMapTiles water at zoom 6–7.
const BRACKET = [[-38, 57], [-33, 40], [-27, 22], [-24.5, 4], [-25.5, -10], [-32, -28], [-44, -45], [-54, -56]];
// Short hooks at both ends turn back toward the continents, so the line reads as a bracket.
const HOOK_TOP = [-46, 58.2];
const HOOK_BOTTOM = [-62, -57.5];
/** Where the label hangs off the bracket (its outermost point, at sea). */
export const PORTAL_ANCHOR = [-24.5, -3];

/** GeoJSON for the portal: the bracket line and the label point. */
export function portalGeoJSON() {
  return {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { part: 'bracket' }, geometry: { type: 'LineString', coordinates: [HOOK_TOP, ...smoothPath(BRACKET, 10), HOOK_BOTTOM] } },
      { type: 'Feature', properties: { part: 'label', text: PORTAL_LINES.join('\n') }, geometry: { type: 'Point', coordinates: PORTAL_ANCHOR } },
    ],
  };
}

/** `lng` moved by whole turns to the world copy nearest `centerLng` (the map repeats every 360°). */
export function nearestCopy(lng, centerLng) {
  return lng + 360 * Math.round((centerLng - lng) / 360);
}

/** Degrees of [a0, a1] covered by [b0, b1], trying b on every world copy that could touch a. */
function lngOverlap(a0, a1, b0, b1) {
  let best = 0;
  for (let k = Math.floor((a0 - b1) / 360); k <= Math.ceil((a1 - b0) / 360); k++) {
    const lo = Math.max(a0, b0 + 360 * k);
    const hi = Math.min(a1, b1 + 360 * k);
    best = Math.max(best, hi - lo);
  }
  return Math.max(0, best);
}

/**
 * Whether the portal shows. `view` = {west, south, east, north} of the visible map (west/east may run
 * past ±180 on a wrapped world). Shown when zoomed out (zoom ≤ PORTAL_MAX_ZOOM) with a fair part of
 * the Americas on screen — a quarter of their width, or a quarter of the screen — and never while a
 * journey from another collection is open (`journeyCollection`, null when none).
 */
export function portalVisible(view, zoom, { journeyCollection = null } = {}) {
  if (!view || !Number.isFinite(zoom) || zoom > PORTAL_MAX_ZOOM) return false;
  if (journeyCollection && journeyCollection !== 'bom') return false;
  const latLo = Math.max(view.south, AMERICAS.south);
  const latHi = Math.min(view.north, AMERICAS.north);
  if (latHi - latLo < 10) return false;
  const width = view.east - view.west;
  const over = lngOverlap(view.west, view.east, AMERICAS.west, AMERICAS.east);
  return over >= Math.min((AMERICAS.east - AMERICAS.west) * 0.25, width * 0.25);
}

// ---------- zoom-through timing ----------
export const FLY_MS = 800;
export const UNFOLD_MS = 460;
const FOLD_LEAD_MS = 260; // the map starts zooming back out this long into the fold
export const FADE_MS = 220;

/**
 * Timeline (ms) of a view switch. 'in' = map → schematic: the map flies toward the Americas, then the
 * plate unfolds from the portal; 'out' = schematic → map: the plate folds back toward the portal while
 * the map zooms out to where it was. Reduced motion: a plain cross-fade, no camera move.
 * Returns {kind, fly: [start, ms] | null, plate: [start, ms], total}.
 */
export function zoomTimeline(direction, { reduced = false } = {}) {
  if (reduced) return { kind: 'fade', fly: null, plate: [0, FADE_MS], total: FADE_MS };
  if (direction === 'in') {
    const plateStart = FLY_MS - 120; // the plate starts opening as the flight settles
    return { kind: 'zoom', fly: [0, FLY_MS], plate: [plateStart, UNFOLD_MS], total: plateStart + UNFOLD_MS };
  }
  return { kind: 'zoom', fly: [FOLD_LEAD_MS, FLY_MS], plate: [0, UNFOLD_MS], total: FOLD_LEAD_MS + FLY_MS };
}
