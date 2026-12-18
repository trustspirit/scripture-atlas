// Pure screen-space helpers for selecting map places (no DOM / no MapLibre).
// A candidate is {id, x, y} in screen pixels; `point` is {x, y}.

const dist = (p, c) => Math.hypot(c.x - p.x, c.y - p.y);

// Two candidates this close (px) count as the same distance: places drawn at one point (or nearly).
const TIE_PX = 3;

/**
 * Id of the candidate closest to `point`, or null when there are none. On a tie (within TIE_PX) the candidate
 * with the higher importance score (`w`: events plus journey stops, absent = 0) wins, so a busy place is not hidden by a quiet one drawn on top of
 * it; on a full tie the first wins.
 */
export function pickNearest(point, candidates) {
  let best = null;
  let bestD = Infinity;
  for (const c of candidates) {
    const d = dist(point, c);
    if (d < bestD - TIE_PX || (Math.abs(d - bestD) <= TIE_PX && (c.w || 0) > (best.w || 0))) {
      best = c;
      bestD = Math.min(d, bestD);
    }
  }
  return best ? best.id : null;
}

/**
 * Number of distinct place ids within `radius` px of `point`. A lifted temple of old (`lifted`) is not counted: it
 * stands on its host place's point and belongs with it, so it never turns a tap on that place into a zoom (Task 66).
 */
export function countWithin(point, candidates, radius) {
  return new Set(candidates.filter(c => !c.lifted && dist(point, c) <= radius).map(c => c.id)).size;
}

// ---- Task 66: a temple of old lifted above another place's point (js/map/places.js) ----
/** The place symbols' icon-size by zoom (js/map/places.js: interpolate linear, 3 → 0.86, 8 → 1.08, clamped). */
export const PLACE_ICON_SIZE = Object.freeze([[3, 0.86], [8, 1.08]]);
/** The lift in icon units (js/map/places.js icon-offset [0, -LIFT]); MapLibre multiplies it by icon-size. */
export const LIFT = 12;
export function iconSizeAt(zoom) {
  const [[z0, s0], [z1, s1]] = PLACE_ICON_SIZE;
  if (zoom <= z0) return s0;
  if (zoom >= z1) return s1;
  return s0 + ((zoom - z0) / (z1 - z0)) * (s1 - s0);
}
/** How many px a lifted mark is drawn above its point at `zoom` (the icon-offset times the icon-size). */
export const liftPx = (zoom) => LIFT * iconSizeAt(zoom);
/**
 * Whether a place with `liftz` (core/temples.js templeLiftZooms; 0: never) is lifted at map zoom `zoom`: below
 * that zoom, as the map's step on whole zooms draws it (lifted while liftz > floor(zoom)).
 */
export const liftedAt = (liftz, zoom) => (Number(liftz) || 0) > Math.floor(zoom);

/**
 * A rendered place feature as a screen candidate ({id, x, y, w}): a lifted temple of old — its mark and its name
 * alike — stands where its mark is drawn, `liftPx` above its point, and is marked `lifted`. So a tap on the host
 * place's dot opens the host, and a tap on the temple's mark opens the temple.
 */
export function placeCandidate({ id, x, y, w = 0, liftz = 0 }, zoom) {
  if (!liftedAt(liftz, zoom)) return { id, x, y, w };
  return { id, x, y: y - liftPx(zoom), w, lifted: true };
}

/** A dense cluster (3+ places inside the tolerance) at a low zoom should zoom in, not select. */
export function shouldZoomIn(point, candidates, radius, zoom, { minPlaces = 3, maxZoom = 7 } = {}) {
  return zoom < maxZoom && countWithin(point, candidates, radius) >= minPlaces;
}

/**
 * Which place a click means. A dot centre under the pointer (within `dotRadius` px, the dot core) wins; else a label hit
 * exactly at the pointer (`labelIds`, topmost first) wins; else the nearest candidate in tolerance.
 * Without the label step, clicking the middle of a long label picks whatever dot is nearest to it.
 */
export function pickPlace(point, candidates, labelIds = [], dotRadius = 4) {
  const onDot = candidates.filter(c => dist(point, c) <= dotRadius);
  if (onDot.length) return pickNearest(point, onDot);
  if (labelIds.length) return labelIds[0];
  return pickNearest(point, candidates);
}

/**
 * Whether a click means the temple (F4) at `temple` ({x, y}, or null) rather than a place among `candidates`. A label
 * hit exactly under the pointer (`labelIds`) means that place; otherwise the temple wins when it is at least as near
 * the pointer as every place dot, so a temple drawn beside a city of Church history can still be opened.
 */
export function templeWins(point, temple, candidates, labelIds = []) {
  if (!temple) return false;
  if (labelIds.length) return false;
  const td = dist(point, temple);
  return candidates.every(c => td <= dist(point, c));
}
