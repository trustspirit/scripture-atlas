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
/** The label on phones: one short line, so the box stays small on a narrow map. */
export const PORTAL_SHORT = '몰몬경 개략도 →';

// A ")" bracket at sea in the Atlantic, from south of Greenland to the Drake Passage. Every waypoint
// (and the smoothed curve between them) was checked against OpenMapTiles water at zoom 6–7.
const BRACKET = [[-38, 57], [-33, 40], [-27, 22], [-24.5, 4], [-25.5, -10], [-32, -28], [-44, -45], [-54, -56]];
// Short hooks at both ends turn back toward the continents, so the line reads as a bracket.
const HOOK_TOP = [-46, 58.2];
const HOOK_BOTTOM = [-62, -57.5];
/** Where the label hangs off the bracket (its outermost point, at sea). */
export const PORTAL_ANCHOR = [-24.5, -3];
/**
 * Below this zoom the label at PORTAL_ANCHOR would run onto West Africa (the bulge reaches −17°), so
 * a smaller label hangs off the bracket further south instead, in the wide South Atlantic.
 */
export const PORTAL_LOW_ZOOM = 1.5;
export const PORTAL_ANCHOR_LOW = [-30.5, -27];

/** GeoJSON for the portal: the bracket line and the label point. */
export function portalGeoJSON() {
  return {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { part: 'bracket' }, geometry: { type: 'LineString', coordinates: [HOOK_TOP, ...smoothPath(BRACKET, 10), HOOK_BOTTOM] } },
      { type: 'Feature', properties: { part: 'label', text: PORTAL_LINES.join('\n'), short: PORTAL_SHORT }, geometry: { type: 'Point', coordinates: PORTAL_ANCHOR } },
      { type: 'Feature', properties: { part: 'label-low', text: PORTAL_LINES.join('\n'), short: PORTAL_SHORT }, geometry: { type: 'Point', coordinates: PORTAL_ANCHOR_LOW } },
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

/** The edge cue shows up to this zoom (the default Bible-lands view is about 4.7 on a desktop). */
export const CUE_MAX_ZOOM = 6;
const AMERICAS_MID = (AMERICAS.west + AMERICAS.east) / 2;

/**
 * Edge cue for when the Americas are off screen: 'west' or 'east' (the side they lie on, the nearer
 * way round the globe) or null. Shown while zoomed out to regional views (zoom ≤ CUE_MAX_ZOOM) when
 * the portal would not show even zoomed out — i.e. the Americas are not fairly on screen — and, like
 * the portal, never while a journey from another collection is open.
 */
export function portalCue(view, zoom, { journeyCollection = null } = {}) {
  if (!view || !Number.isFinite(zoom) || zoom > CUE_MAX_ZOOM) return null;
  if (journeyCollection && journeyCollection !== 'bom') return null;
  if (portalVisible(view, Math.min(zoom, PORTAL_MAX_ZOOM), { journeyCollection })) return null;
  const mid = (view.west + view.east) / 2;
  return nearestCopy(AMERICAS_MID, mid) < mid ? 'west' : 'east';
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

// ---------- the sea-crossing bridge ----------

/** The schematic arrival continuing a world-map journey, or null. */
export function arrivalOf(sch, journeyId) {
  const list = (sch && Array.isArray(sch.arrivals)) ? sch.arrivals : [];
  return (journeyId && list.find(a => a.journeyId === journeyId)) || null;
}

/**
 * Phases a bridge goes through, in order: 'sail' (the ship goes on along the illustrative crossing on
 * the world map; only with a crossing and full motion), 'zoom' (zoom-through into the schematic; a
 * cross-fade under reduced motion) and 'arrive' (the landfall on the schematic, which then stays).
 */
export function bridgePhases(arrival, { reduced = false } = {}) {
  if (!arrival) return [];
  const sail = Array.isArray(arrival.crossing) && arrival.crossing.length >= 2 && !reduced;
  return [...(sail ? ['sail'] : []), 'zoom', 'arrive'];
}

/**
 * The landfall to restore when the browser goes back/forward to a history entry: entries made while a
 * landfall was showing keep its journey id (`state.bridge`), so Back from the world map (e.g. after
 * the origin chip) returns to the landfall, banner and chip included. Only on the schematic, and only
 * for a journey that still has an arrival.
 */
export function bridgeFromHistory(state, surface, sch) {
  const id = state && typeof state.bridge === 'string' ? state.bridge : null;
  return surface === 'schematic' && id && arrivalOf(sch, id) ? id : null;
}

export const IDLE = Object.freeze({ phase: 'idle', journeyId: null, phases: [] });

/**
 * Bridge sequence reducer. Events:
 *   {type: 'start', journeyId, phases}  begin (from idle or after a finished/cancelled run)
 *   {type: 'done', phase}               the named phase finished → next phase (stale events ignored)
 *   {type: 'cancel'}                     anything else was chosen → idle
 * 'arrive' is the last phase and lasts until cancelled.
 */
export function bridgeNext(seq, event) {
  const s = seq || IDLE;
  switch (event && event.type) {
    case 'start': {
      const phases = Array.isArray(event.phases) ? event.phases : [];
      if (!event.journeyId || !phases.length) return IDLE;
      return { phase: phases[0], journeyId: event.journeyId, phases };
    }
    case 'done': {
      if (s.phase === 'idle' || event.phase !== s.phase) return s;
      const i = s.phases.indexOf(s.phase);
      if (i < 0 || i >= s.phases.length - 1) return s;
      return { ...s, phase: s.phases[i + 1] };
    }
    case 'cancel':
      return IDLE;
    default:
      return s;
  }
}

/**
 * The world-map crossing only shows the ship leaving: from the port out to open sea, fading away. It
 * never reaches another coast (the Church takes no position on where the voyage ended). Splits the
 * path into `n` pieces whose opacity falls from `max` to 0 over the last `fadeFrom` share of it, and
 * gives the ship's opacity at fraction `u` along the same path.
 */
export function crossingFade(coords, { n = 12, max = 0.6, fadeFrom = 0.45 } = {}) {
  const pts = Array.isArray(coords) ? coords : [];
  if (pts.length < 2) return [];
  const pieces = [];
  const per = (pts.length - 1) / n;
  for (let k = 0; k < n; k++) {
    const a = Math.round(k * per), b = Math.round((k + 1) * per);
    if (b <= a) continue;
    pieces.push({ coords: pts.slice(a, b + 1), opacity: max * fadeAt((k + 0.5) / n, fadeFrom) });
  }
  return pieces;
}

/** 1 until `fadeFrom`, then down linearly to 0 at the end (u in [0, 1]). */
export function fadeAt(u, fadeFrom = 0.45) {
  if (u <= fadeFrom) return 1;
  return Math.max(0, Math.min(1, (1 - u) / (1 - fadeFrom)));
}

/** Store patch keys that cancel a ship still sailing on the world map (any new choice). */
export const SAIL_CANCEL_KEYS = ['selectedJourneyId', 'selectedPlaceId', 'surface', 'step', 'player'];

/** True when `patch` should cancel the sailing phase of `seq`. */
export function cancelsSailing(seq, patch) {
  return !!seq && seq.phase === 'sail' && !!patch && SAIL_CANCEL_KEYS.some(k => k in patch);
}

/**
 * The top of the world map's edge cue (js/ui/portal.js): its `centre` slot when `clear(y)` (no place name or
 * selected place under it), else the nearest clear slot `step` px up or down (down first on a tie) within
 * [min, max]. `must(y)`: clear of what it may never cover (the selected place, the scale): kept to even where the names
 * leave no slot, as on a small window. The centre when there is no slot at all.
 */
export function cueTop({ centre, min, max, step, clear, must = () => true }) {
  const c = Math.min(max, Math.max(min, centre));
  const slots = [c];
  for (let d = step; d <= max - min; d += step) slots.push(...[c + d, c - d].filter(y => y >= min && y <= max));
  return slots.find(y => must(y) && clear(y)) ?? slots.find(must) ?? c;
}
