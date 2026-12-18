// Pure helpers for journey distance and elevation (F2). No DOM, no fetch.
// scripts/build-journey-metrics.mjs uses them offline to write data/journey-metrics.json; the UI
// only reads that file (journeyMetricsOf / kmLabel / climbLabel below) and makes no external calls.
// Coordinates are [lng, lat] degrees, distances km, elevations metres.

const R_KM = 6371.0088;
const RAD = Math.PI / 180;

export const METRICS_FILE = 'data/journey-metrics.json';

/** Great-circle distance between two [lng, lat] points in km. */
export function haversineKm(a, b) {
  const dLat = (b[1] - a[1]) * RAD;
  const dLng = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Length of a polyline in km (0 for fewer than two points). */
export function polylineKm(coords) {
  let sum = 0;
  for (let i = 1; i < (coords || []).length; i++) sum += haversineKm(coords[i - 1], coords[i]);
  return sum;
}

/**
 * Points every `stepKm` along a polyline, both ends included: [{coord, km}] with `km` measured from
 * the start. Interpolation is linear in degrees inside each (short) segment.
 */
export function resample(coords, stepKm) {
  if (!coords || !coords.length) return [];
  if (coords.length === 1 || !(stepKm > 0)) return [{ coord: [coords[0][0], coords[0][1]], km: 0 }];
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversineKm(coords[i - 1], coords[i]));
  const total = cum[cum.length - 1];
  const n = Math.max(1, Math.ceil(total / stepKm));
  const out = [];
  let i = 0;
  for (let k = 0; k <= n; k++) {
    const d = (total * k) / n;
    while (i < coords.length - 2 && cum[i + 1] < d) i++;
    const len = cum[i + 1] - cum[i];
    const f = len > 0 ? Math.min(1, Math.max(0, (d - cum[i]) / len)) : 0;
    const a = coords[i], b = coords[i + 1];
    out.push({ coord: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], km: d });
  }
  return out;
}

/**
 * Total climb and descent of an elevation series, ignoring wiggles smaller than `threshold` metres
 * (hysteresis: a change counts once the series has moved `threshold` away from the last turning
 * point). DEM noise would otherwise add metres of "climb" on flat ground.
 */
export function climb(elevations, threshold = 10) {
  const xs = (elevations || []).filter(Number.isFinite);
  let ascent = 0, descent = 0;
  if (xs.length < 2) return { ascent, descent };
  let ref = xs[0];
  for (let i = 1; i < xs.length; i++) {
    const d = xs[i] - ref;
    if (d >= threshold) { ascent += d; ref = xs[i]; } else if (d <= -threshold) { descent -= d; ref = xs[i]; }
  }
  return { ascent, descent };
}

/**
 * Moving average over `radius` neighbours on each side (the window shrinks at the ends). Used before
 * climb(): a drawn route crosses every gully a real road would go round, so the raw DEM series would
 * pile up metres of climb that no traveller made; a few km of smoothing keeps the real relief (an
 * escarpment, a pass) and drops the small wiggles.
 */
export function smooth(values, radius) {
  const xs = values || [];
  const r = Math.max(0, Math.floor(radius || 0));
  if (!r) return xs.slice();
  const out = [];
  for (let i = 0; i < xs.length; i++) {
    let sum = 0, n = 0;
    for (let k = Math.max(0, i - r); k <= Math.min(xs.length - 1, i + r); k++) { sum += xs[k]; n++; }
    out.push(sum / n);
  }
  return out;
}

/**
 * At most `max` points of a profile ([{km, m}] in km order), evenly spaced in distance, each value
 * linearly interpolated between its neighbours; both ends kept. A shorter profile is returned as is.
 */
export function downsampleProfile(points, max = 64) {
  const pts = points || [];
  if (pts.length <= max || max < 2) return pts.map(p => ({ km: p.km, m: p.m }));
  const total = pts[pts.length - 1].km;
  const start = pts[0].km;
  const out = [];
  let i = 0;
  for (let k = 0; k < max; k++) {
    const d = start + ((total - start) * k) / (max - 1);
    while (i < pts.length - 2 && pts[i + 1].km < d) i++;
    const a = pts[i], b = pts[i + 1];
    const f = b.km > a.km ? Math.min(1, Math.max(0, (d - a.km) / (b.km - a.km))) : 0;
    out.push({ km: d, m: a.m + (b.m - a.m) * f });
  }
  return out;
}

/** Elevation in metres from one terrarium-encoded pixel (Mapzen / AWS Terrain Tiles). */
export const terrariumMetres = (r, g, b) => r * 256 + g + b / 256 - 32768;

/** The lowest dry land on earth (the Dead Sea shore) is about 430 m below sea level. */
export const LOWEST_LAND_M = -440;

/**
 * Ground height a traveller stands on: the DEM also carries sea-floor depths, so a leg whose recorded mode
 * is not 'sea' but that is drawn over open water (many history legs record no mode at all) would climb
 * thousands of metres up and down the ocean floor. Anything deeper than the lowest dry land reads as sea
 * level; shallower values, the Jordan valley and the Dead Sea included, are kept.
 */
export const groundMetres = (m) => (m < LOWEST_LAND_M ? 0 : m);

/** Web Mercator tile coordinates (fractional) of [lng, lat] at zoom z. */
export function tileXY(coord, z) {
  const n = 2 ** z;
  const lat = Math.max(-85.0511, Math.min(85.0511, coord[1])) * RAD;
  const x = ((coord[0] + 180) / 360) * n;
  const y = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n;
  return { x: ((x % n) + n) % n, y };
}

// ---- runtime (UI) side: reading data/journey-metrics.json ----

/** The metrics entry for a journey id, or null (BoM schematic and stop-less journeys have none). */
export function journeyMetricsOf(metrics, journeyId) {
  return (metrics && metrics.journeys && metrics.journeys[journeyId]) || null;
}

/** "약 1,234 km" (under 10 km: one decimal, e.g. "약 3.4 km"). */
export function kmLabel(km) {
  if (!Number.isFinite(km)) return '';
  const v = km < 10 ? Math.round(km * 10) / 10 : Math.round(km);
  return `약 ${v.toLocaleString('en-US')} km`;
}

/** "↑120 m ↓80 m" (a zero side is left out; both zero → ""). */
export function climbLabel(ascent, descent) {
  const parts = [];
  if (ascent > 0) parts.push(`↑${Math.round(ascent).toLocaleString('en-US')} m`);
  if (descent > 0) parts.push(`↓${Math.round(descent).toLocaleString('en-US')} m`);
  return parts.join(' ');
}
