// Journey distance and elevation (F2), UI side: reads data/journey-metrics.json, which
// scripts/build-journey-metrics.mjs writes offline (its pure helpers are in scripts/lib/metrics-build.mjs).
// No DOM, no fetch, no external calls.

export const METRICS_FILE = 'data/journey-metrics.json';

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
