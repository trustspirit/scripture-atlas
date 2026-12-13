// Pure screen-space helpers for selecting map places (no DOM / no MapLibre).
// A candidate is {id, x, y} in screen pixels; `point` is {x, y}.

const dist = (p, c) => Math.hypot(c.x - p.x, c.y - p.y);

/** Id of the candidate closest to `point`, or null when there are none. First wins ties. */
export function pickNearest(point, candidates) {
  let best = null;
  let bestD = Infinity;
  for (const c of candidates) {
    const d = dist(point, c);
    if (d < bestD) { best = c; bestD = d; }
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
