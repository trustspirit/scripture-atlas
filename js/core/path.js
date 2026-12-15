// Pure path geometry for journey legs (no DOM): smoothing, length, interpolation, footprints.
// Coordinates are [lng, lat] degrees. Bearings are visual bearings on the Web Mercator map
// (degrees clockwise from north), which is what `icon-rotate` with map alignment needs.

const R_KM = 6371.0088;
const RAD = Math.PI / 180;

const samePoint = (a, b) => a[0] === b[0] && a[1] === b[1];

/** Drops consecutive duplicate points (they would make zero-length spline knots). */
function dedupe(coords) {
  const out = [];
  for (const c of coords) if (!out.length || !samePoint(out[out.length - 1], c)) out.push(c);
  return out;
}

/**
 * Shifts each longitude by whole turns so it lies within 180° of the one before it. A line that
 * crosses the antimeridian (e.g. 179.5° → -149.5°) then runs the short way across it (to 210.5°);
 * the map draws longitudes past ±180 on the neighbouring world copy. `fromLng` (optional) is the
 * longitude the line continues from, so the first point is unwrapped relative to it too.
 */
export function unwrapLngs(coords, fromLng) {
  const out = [];
  for (const c of coords || []) {
    const prev = out.length ? out[out.length - 1][0] : (Number.isFinite(fromLng) ? fromLng : c[0]);
    out.push([c[0] + 360 * Math.round((prev - c[0]) / 360), c[1]]);
  }
  return out;
}

const lerp = (a, b, wa, wb) => [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb];

/** One centripetal Catmull–Rom point on P1→P2 at knot time t (Barry–Goldman pyramid). */
function crPoint(p0, p1, p2, p3, t0, t1, t2, t3, t) {
  const a1 = lerp(p0, p1, (t1 - t) / (t1 - t0), (t - t0) / (t1 - t0));
  const a2 = lerp(p1, p2, (t2 - t) / (t2 - t1), (t - t1) / (t2 - t1));
  const a3 = lerp(p2, p3, (t3 - t) / (t3 - t2), (t - t2) / (t3 - t2));
  const b1 = lerp(a1, a2, (t2 - t) / (t2 - t0), (t - t0) / (t2 - t0));
  const b2 = lerp(a2, a3, (t3 - t) / (t3 - t1), (t - t1) / (t3 - t1));
  return lerp(b1, b2, (t2 - t) / (t2 - t1), (t - t1) / (t2 - t1));
}

const knot = (a, b) => Math.max(1e-9, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));

/**
 * Centripetal Catmull–Rom spline through every point. Endpoints and waypoints are kept exactly;
 * each span gets `samplesPerSegment` samples. Centripetal parametrisation avoids cusps and the
 * loops/overshoot of the uniform variant. Two points give a straight, evenly sampled line.
 */
export function smoothPath(coords, samplesPerSegment = 8) {
  return smoothPathKnots(coords, samplesPerSegment).coords;
}

/**
 * smoothPath, plus `knots[i]`: the index in `coords` of input point i (repeated input points share
 * an index). Lets a leg be smoothed once and then cut at its waypoints.
 */
export function smoothPathKnots(input, samplesPerSegment = 8) {
  const src = input || [];
  const knotOf = [];
  let k = -1;
  src.forEach((c, i) => { if (i === 0 || !samePoint(src[i - 1], c)) k++; knotOf.push(k); });
  const pts = dedupe(src);
  const n = Math.max(1, Math.floor(samplesPerSegment));
  const knots = knotOf.map(i => i * n);
  if (pts.length < 2) return { coords: pts.map(p => [p[0], p[1]]), knots };
  const last = pts.length - 1;
  // Phantom end points continue the first/last span straight on.
  const at = (i) => {
    if (i < 0) return [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]];
    if (i > last) return [2 * pts[last][0] - pts[last - 1][0], 2 * pts[last][1] - pts[last - 1][1]];
    return pts[i];
  };
  const out = [];
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const t0 = 0;
    const t1 = t0 + knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);
    out.push([p1[0], p1[1]]);
    for (let k = 1; k < n; k++) out.push(crPoint(p0, p1, p2, p3, t0, t1, t2, t3, t1 + (t2 - t1) * (k / n)));
  }
  out.push([pts[last][0], pts[last][1]]);
  return { coords: out, knots };
}

/** Great-circle distance in km. */
function haversine(a, b) {
  const dLat = (b[1] - a[1]) * RAD;
  const dLng = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Total length of a polyline in km. */
export function pathLength(coords) {
  let sum = 0;
  for (let i = 1; i < (coords || []).length; i++) sum += haversine(coords[i - 1], coords[i]);
  return sum;
}

const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;

/** Visual bearing a→b on a Web Mercator map, 0..360 clockwise from north. */
function bearing(a, b) {
  const dx = b[0] - a[0];
  const dy = mercY(b[1]) - mercY(a[1]);
  if (dx === 0 && dy === 0) return 0;
  const deg = Math.atan2(dx, dy) / RAD;
  return (deg + 360) % 360;
}

/** Cumulative km at each vertex. */
function cumulative(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));
  return cum;
}

/** Locates distance d (km) on the path: segment index i (coords[i]→coords[i+1]) and fraction f. */
function locate(coords, cum, d) {
  const total = cum[cum.length - 1];
  if (d <= 0) return { i: 0, f: 0 };
  if (d >= total) return { i: coords.length - 2, f: 1 };
  let i = 0;
  while (i < cum.length - 2 && cum[i + 1] < d) i++;
  const len = cum[i + 1] - cum[i];
  return { i, f: len > 0 ? (d - cum[i]) / len : 0 };
}

/** Segment direction at segment i, skipping zero-length segments. */
function segBearing(coords, i) {
  for (let k = i; k < coords.length - 1; k++) if (!samePoint(coords[k], coords[k + 1])) return bearing(coords[k], coords[k + 1]);
  for (let k = i - 1; k >= 0; k--) if (!samePoint(coords[k], coords[k + 1])) return bearing(coords[k], coords[k + 1]);
  return 0;
}

/** Point at fraction t (0..1, clamped) of the path's length, with the travel bearing there. */
export function pointAlong(coords, t) {
  if (!coords || !coords.length) return null;
  if (coords.length === 1) return { coord: [coords[0][0], coords[0][1]], bearing: 0 };
  const cum = cumulative(coords);
  const tt = Math.max(0, Math.min(1, t));
  if (tt === 0) return { coord: [coords[0][0], coords[0][1]], bearing: segBearing(coords, 0) };
  const last = coords.length - 1;
  if (tt === 1) return { coord: [coords[last][0], coords[last][1]], bearing: segBearing(coords, last - 1) };
  const { i, f } = locate(coords, cum, tt * cum[last]);
  return { coord: lerp(coords[i], coords[i + 1], 1 - f, f), bearing: segBearing(coords, i) };
}

/**
 * Footprints every `spacingKm` along the path (the first half a step in), alternating left/right.
 * Each print carries the bearing of the path where it sits.
 */
export function footprintsAlong(coords, spacingKm) {
  if (!coords || coords.length < 2 || !(spacingKm > 0)) return [];
  const cum = cumulative(coords);
  const total = cum[cum.length - 1];
  const out = [];
  let side = 'L';
  for (let d = spacingKm / 2; d <= total; d += spacingKm) {
    const { i, f } = locate(coords, cum, d);
    out.push({ coord: lerp(coords[i], coords[i + 1], 1 - f, f), bearing: segBearing(coords, i), side });
    side = side === 'L' ? 'R' : 'L';
  }
  return out;
}

/** The path from its start to fraction t of its length (t ≥ 1 returns the whole path). */
export function pathUpTo(coords, t) {
  if (!coords || coords.length < 2) return (coords || []).slice();
  if (t >= 1) return coords.slice();
  const cum = cumulative(coords);
  if (t <= 0) return [coords[0]];
  const { i, f } = locate(coords, cum, t * cum[cum.length - 1]);
  const out = coords.slice(0, i + 1);
  if (f > 0) out.push(lerp(coords[i], coords[i + 1], 1 - f, f));
  return out;
}

/**
 * Where a ship is drawn along a sea leg (0..1) so it never sits on a stop's numbered badge: an
 * arriving ship waits `restKm` short of the stop, a leaving one (the open leg after the last stop)
 * starts `restKm` out. Never more than half the leg.
 */
export function shipRestT(t, lenKm, restKm, { arriving = false, leaving = false } = {}) {
  if (!(lenKm > 0)) return t;
  const f = Math.min(0.5, restKm / lenKm);
  if (arriving) return Math.min(t, 1 - f);
  if (leaving) return Math.max(t, f);
  return t;
}
