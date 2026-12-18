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

/** Number of distinct place ids within `radius` px of `point`. */
export function countWithin(point, candidates, radius) {
  return new Set(candidates.filter(c => dist(point, c) <= radius).map(c => c.id)).size;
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
