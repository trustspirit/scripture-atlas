// Journey distance and elevation (F2), UI side: reads data/journey-metrics.json, which
// scripts/build-journey-metrics.mjs writes offline (its pure helpers are in scripts/lib/metrics-build.mjs).
// No DOM, no fetch, no external calls.

// the file's path lives with the other data paths (core/load.js), so main.js names it without loading this
// module, which comes with the first journey opened (review I2)
export { METRICS_FILE } from './load.js';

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

/**
 * "약 ↑120 m ↓80 m" (a zero side is left out; both zero → ""). Ascent and descent are estimates from a
 * smoothed DEM along an approximate drawn line, so the label always reads as approximate.
 */
export function climbLabel(ascent, descent) {
  const parts = [];
  if (ascent > 0) parts.push(`↑${Math.round(ascent).toLocaleString('en-US')} m`);
  if (descent > 0) parts.push(`↓${Math.round(descent).toLocaleString('en-US')} m`);
  return parts.length ? `약 ${parts.join(' ')}` : '';
}

/** The leg that leaves stop `i` (legs are keyed by their stops: a stop with no map position has none), or null. */
export function legFrom(entry, i) {
  return (entry && entry.legs.find(l => l.from === i)) || null;
}

/** "총 약 2,685 km" for a journey's metrics entry ('' without one). */
export function totalLabel(entry) {
  return entry && Number.isFinite(entry.totalKm) ? `총 ${kmLabel(entry.totalKm)}` : '';
}

/** Note for a leg measured stop to stop in a straight line (no drawn route to follow). */
export const STRAIGHT_LINE_NOTE = '직선 거리 기준';

/**
 * The stop list's line for the leg from stop `i`: "다음 정거장까지 약 925 km · 약 ↑660 m" (the climb only when
 * there is one), with "직선 거리 기준" for a straight-line leg. '' when the stop has no measured leg.
 */
export function legLabel(entry, i) {
  const leg = legFrom(entry, i);
  if (!leg) return '';
  return [`다음 정거장까지 ${kmLabel(leg.km)}`, climbLabel(leg.ascent, 0), leg.straightLine ? STRAIGHT_LINE_NOTE : ''].filter(Boolean).join(' · ');
}

/**
 * Where stop `i` sits on the profile (km along the drawn route): the start of the leg it leaves, else the end
 * of the leg that reaches it; null for a stop no measured leg touches.
 */
export function stopKm(entry, i) {
  if (!entry) return null;
  const out = entry.legs.find(l => l.from === i);
  if (out) return out.atKm;
  const into = entry.legs.find(l => l.to === i);
  return into ? into.atKm + into.pathKm : null;
}

/**
 * The elevation profile drawn in a `w`×`h` box (`pad` px inside each edge): the line's path `d`, the height
 * axis [lo, hi] and `x(km)` / `y(m)` to place marks. The axis runs from the journey's lowest to its highest
 * elevation (entry.minM / entry.maxM, the measured extremes; the downsampled points when they are missing),
 * at least 100 m tall so a flat journey reads flat; the figure labels exactly `lo` and `hi`. null without a
 * profile.
 */
export function profileShape(entry, { w, h, pad = 2 }) {
  const pts = entry && entry.profile;
  if (!pts || pts.length < 2) return null;
  const maxKm = pts[pts.length - 1][0] || 1;
  const ms = pts.map(p => p[1]);
  const lo = Number.isFinite(entry.minM) ? entry.minM : Math.min(...ms);
  const hi = Math.max(Number.isFinite(entry.maxM) ? entry.maxM : Math.max(...ms), lo + 100);
  const x = (km) => pad + (Math.max(0, Math.min(maxKm, km)) / maxKm) * (w - 2 * pad);
  const y = (m) => h - pad - ((Math.max(lo, Math.min(hi, m)) - lo) / (hi - lo)) * (h - 2 * pad);
  const r = (v) => Math.round(v * 10) / 10;
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${r(x(p[0]))} ${r(y(p[1]))}`).join('');
  return { d, lo, hi, x, y, maxKm, labels: { top: axisLabel(hi), bottom: axisLabel(lo) } };
}

/** An end of the profile's height axis: "2,386 m". */
export function axisLabel(m) {
  return `${Math.round(m).toLocaleString('en-US')} m`;
}

/** The profile's elevation (m) at `km`, read off the line between its two nearest points; null without one. */
export function elevationAt(entry, km) {
  const pts = entry && entry.profile;
  if (!pts || !pts.length || !Number.isFinite(km)) return null;
  if (km <= pts[0][0]) return pts[0][1];
  for (let k = 1; k < pts.length; k++) {
    const [k1, m1] = pts[k];
    if (km <= k1) {
      const [k0, m0] = pts[k - 1];
      return k1 === k0 ? m1 : m0 + ((km - k0) / (k1 - k0)) * (m1 - m0);
    }
  }
  return pts[pts.length - 1][1];
}

/**
 * The stop the profile marks: the current step, kept within the stops — stop 0 too, before the journey is
 * stepped and with the player closed, as the player marks it (review M4). null without stops.
 */
export function markedStop(step, stopCount) {
  if (!(stopCount > 0)) return null;
  return Math.max(0, Math.min(stopCount - 1, Number.isFinite(step) ? step : 0));
}
