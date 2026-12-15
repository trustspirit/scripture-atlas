// Journey totals for the journey header (Task 17): approximate distance along the drawn route and the
// duration the data documents. Pure, no DOM.
import { pathLength } from './path.js';

/** "1846-07-20" (a day) or "1846-07" (a month: the date is only known to the month). */
const DATE = /^(\d{4})-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/;

/** {y, m, d|null} from a journey date, or null when malformed. */
export function parseJourneyDate(s) {
  const m = typeof s === 'string' ? DATE.exec(s) : null;
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = m[3] ? Number(m[3]) : null;
  if (d !== null && new Date(Date.UTC(y, mo - 1, d)).getUTCMonth() !== mo - 1) return null; // 1847-02-30
  return { y, m: mo, d };
}

/** Rounds a distance for display: 5 km steps under 100, 10 under 1000, then 100. */
export function roundKm(km) {
  if (!(km > 0)) return 0;
  if (km < 10) return Math.max(1, Math.round(km));
  if (km < 100) return Math.round(km / 5) * 5;
  if (km < 1000) return Math.round(km / 10) * 10;
  return Math.round(km / 100) * 100;
}

/**
 * Length (km) of the route as drawn: the sum of every leg's path. Null when the route is not all drawn —
 * a schematic journey, a stop with no known place, a leg shown only as a picture — since a partial sum
 * would understate the journey. A stop that stays at the same place (욥바 → 욥바) needs no leg.
 */
export function routeKm(journey, segs) {
  const stops = (journey && journey.stops) || [];
  if (journey.view === 'schematic' || stops.length < 2 || !segs.length) return null;
  const drawn = new Set(segs.filter(s => !s.open).map(s => s.index));
  for (let i = 0; i < stops.length - 1; i++) {
    if (stops[i].placeId === stops[i + 1].placeId) continue;
    if (!drawn.has(i)) return null;
  }
  return segs.reduce((sum, s) => sum + pathLength(s.coords), 0);
}

const DAY_MS = 86400000;
const utc = (p) => Date.UTC(p.y, p.m - 1, p.d || 15);

/**
 * Duration text from `journey.dates` [start, end]: "47일" when both are whole dates within two months,
 * otherwise rounded months ("약 6개월", "약 1년 5개월"); a month-only date counts from mid-month and
 * always reads 약. `journey.duration` (a length the sources state, e.g. "약 6개월") wins as written.
 */
export function journeyDuration(journey) {
  if (typeof journey.duration === 'string' && journey.duration.trim()) return journey.duration;
  const [a, b] = Array.isArray(journey.dates) ? journey.dates.map(parseJourneyDate) : [];
  if (!a || !b) return null;
  const days = Math.round((utc(b) - utc(a)) / DAY_MS);
  if (days <= 0) return null;
  if (a.d && b.d && days <= 60) return `${days}일`;
  const months = Math.round((b.y - a.y) * 12 + (b.m - a.m) + ((b.d || 15) - (a.d || 15)) / 30);
  if (months < 2) return `약 ${Math.max(1, Math.round(days / 7))}주`;
  if (months < 12) return `약 ${months}개월`;
  const y = Math.floor(months / 12);
  const r = months % 12;
  return `약 ${y}년${r ? ` ${r}개월` : ''}`;
}

/**
 * Header facts for a journey: ["약 1,200km", "약 6개월"] (each only when known). A distance the sources
 * state (`distanceKm`, e.g. 몰몬 대대 "약 3,200km") is shown instead of the drawn route's length, so the
 * header never contradicts the summary.
 */
export function journeyTotals(journey, segs) {
  const stated = Number.isFinite(journey.distanceKm) && journey.distanceKm > 0 ? journey.distanceKm : null;
  const km = stated !== null ? stated : routeKm(journey, segs);
  const out = [];
  if (km !== null && km >= 1) out.push(`약 ${(stated !== null ? stated : roundKm(km)).toLocaleString('en-US')}km`);
  const dur = journeyDuration(journey);
  if (dur) out.push(dur);
  return out;
}
