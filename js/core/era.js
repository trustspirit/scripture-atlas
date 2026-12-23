// Pure helpers for the era ruler (no DOM): a piecewise-linear time scale, era bands and year-range
// conversion (journey lanes: lanes.js). Years are integers, BC negative, there is no year 0.
import { SAINTS_ERA } from './collections.js';

/**
 * Ruler segments: each spans years [a, b], gets relative width w and moves by `step` years an arrow key. The widths
 * follow what there is to show (2026-12-22): the Restoration holds half of the dated events, 1820–1850 a quarter of
 * them, the New Testament a sixth.
 */
export const SEGMENTS = [
  { a: -2100, b: -1000, w: 11, step: 10 },
  { a: -1000, b: -400, w: 8, step: 10 },
  { a: -400, b: -10, w: 5, step: 10 },
  { a: -10, b: 70, w: 18, step: 1 },
  { a: 70, b: 430, w: 3, step: 10 },
  { a: 430, b: 1800, w: 2, gap: true },
  { a: 1800, b: 1820, w: 1, step: 1 },
  { a: 1820, b: 1850, w: 12, step: 1 },
  { a: 1850, b: 1900, w: 5, step: 1 },
  { a: 1900, b: 2026, w: 6, step: 1 },
];

export const MIN_YEAR = SEGMENTS[0].a;
export const MAX_YEAR = SEGMENTS[SEGMENTS.length - 1].b;

/** Era bands. `short` is used when the full name does not fit; '' hides the label. */
export const ERAS = [
  { name: '족장', a: -2100, b: -1490 },
  { name: '출애굽', short: '', a: -1490, b: -1380 },
  { name: '사사', a: -1380, b: -1050 },
  { name: '왕국', a: -1050, b: -586 },
  { name: '포로·귀환', short: '포로', a: -586, b: -400 },
  { name: '중간기', a: -400, b: -5 },
  { name: '예수 그리스도와 사도', short: '신약', a: -5, b: 70 },
  { name: '', a: 70, b: 430 },
  { name: '', a: 430, b: 1800, gap: true },
  { name: '회복', a: 1800, b: 2026 },
];

/**
 * World-history background bands (Task 32), drawn faintly behind the journey lanes. Dates follow the
 * Church's Bible Dictionary where it gives them: Egypt "New Empire" from Ahmes about 1700 BC (Egypt);
 * Assyria from Assurnazirpal (884) to the fall of Nineveh about 607 BC, Babylon from then to its fall to
 * Cyrus in 538 BC (Assyria and Babylonia); Judea under Persia until Alexander, 334 BC (Persia); Rome from
 * Pompey's taking of Jerusalem, 63 BC (Roman Empire). The two ends the Dictionary does not give are the
 * usual ones: the New Kingdom's end about 1070 BC and the fall of the Western Empire, AD 476.
 * `short` is used when the name does not fit the band; '' hides the label.
 */
export const WORLD_BANDS = [
  { name: '애굽 신왕국', short: '애굽', a: -1700, b: -1070 },
  { name: '앗수르', short: '', a: -884, b: -607 },
  { name: '바벨론', short: '', a: -607, b: -538 },
  { name: '바사', short: '', a: -538, b: -334 },
  { name: '헬라', short: '', a: -334, b: -63 },
  { name: '로마', short: '', a: -63, b: 476 },
];

export const TICKS = [-2000, -1500, -1000, -500, 1, 30, 50, 1820, 1830, 1840, 1850, 1900, 2000];
/** Which axis years give way first when the ruler is too narrow for all of them: these are kept first. */
export const TICK_KEEP = [-2000, -1000, 1, 1830, 1900, 50, -1500, -500, 30, 2000, 1850, 1840, 1820];

/**
 * Axis labels that fit side by side (UI audit, finding 7): `ticks` = [{year, x, w}] (centre x and width,
 * px); the years of TICK_KEEP are placed in that order and a label that would touch one already placed
 * (closer than `gap`) is left out. Returns the set of years shown.
 */
export function fitTicks(ticks, gap = 6) {
  const rank = (y) => { const i = TICK_KEEP.indexOf(y); return i < 0 ? TICK_KEEP.length : i; };
  const placed = [];
  const shown = new Set();
  for (const t of [...ticks].sort((a, b) => rank(a.year) - rank(b.year))) {
    const lo = t.x - t.w / 2;
    const hi = t.x + t.w / 2;
    if (placed.some(([a, b]) => lo < b + gap && hi > a - gap)) continue;
    placed.push([lo, hi]);
    shown.add(t.year);
  }
  return shown;
}

const TOTAL_W = SEGMENTS.reduce((s, x) => s + x.w, 0);

/** Year → position 0..1 along the ruler (clamped). */
export function yearToFraction(y) {
  let acc = 0;
  for (const s of SEGMENTS) {
    if (y <= s.b) return Math.max(0, (acc + Math.max(0, (y - s.a) / (s.b - s.a)) * s.w) / TOTAL_W);
    acc += s.w;
  }
  return 1;
}

/** Inverse of yearToFraction: position 0..1 → integer year (never 0; clamped to the ruler). */
export function fractionToYear(f) {
  const t = Math.min(1, Math.max(0, f)) * TOTAL_W;
  let acc = 0;
  for (const s of SEGMENTS) {
    if (t <= acc + s.w || s === SEGMENTS[SEGMENTS.length - 1]) {
      const y = Math.round(s.a + ((t - acc) / s.w) * (s.b - s.a));
      return y === 0 ? 1 : y;
    }
    acc += s.w;
  }
  return MAX_YEAR;
}

/**
 * The year `n` arrow keys on from year `y` (n < 0: back), by the step of the period it lies in: it stops where the
 * period ends, crosses the empty centuries at once, and never lands on 0.
 */
export function stepYear(y, n) {
  const on = n > 0;
  const s = SEGMENTS.find(x => (on ? y >= x.a && y < x.b : y > x.a && y <= x.b));
  if (!s) return on ? MAX_YEAR : MIN_YEAR;
  if (s.gap) return on ? s.b : s.a;
  const next = y + n * s.step;
  // there is no year 0: a step that reaches or crosses it is one longer
  const real = next === 0 || (y < 0) !== (next < 0) ? next + (on ? 1 : -1) : next;
  return on ? Math.min(s.b, real) : Math.max(s.a, real);
}

/**
 * Store yearRange from ruler handle positions. The full extent means "no filter" (null); an open end
 * becomes ±Infinity so items beyond the ruler (e.g. undated or later) keep passing on that side.
 */
export function rangeFromFractions(f0, f1) {
  const lo = Math.min(f0, f1);
  const hi = Math.max(f0, f1);
  const atStart = lo <= 0;
  const atEnd = hi >= 1;
  if (atStart && atEnd) return null;
  return [atStart ? -Infinity : fractionToYear(lo), atEnd ? Infinity : fractionToYear(hi)];
}

/** Handle positions [0..1, 0..1] for a store yearRange (null = whole ruler). */
export function fractionsFromRange(range) {
  if (!range) return [0, 1];
  const [a, b] = range;
  return [Number.isFinite(a) ? yearToFraction(a) : 0, Number.isFinite(b) ? yearToFraction(b) : 1];
}

/** The year range of an era band (ERAS), as its two ends dragged there would give it. */
export const eraRange = (era) => rangeFromFractions(yearToFraction(era.a), yearToFraction(era.b));

/** `range` (the store's yearRange) is exactly this era's. */
export function isEraRange(era, range) {
  const own = eraRange(era);
  return !!range && !!own && own[0] === range[0] && own[1] === range[1];
}

/** Year span covered by each collection's dated events/journeys (and 「성도들」 chapters, in 교회 역사): {id: [min, max]}. */
export function collectionSpans(ds) {
  const spans = {};
  const add = (id, year) => {
    if (!year) return;
    const s = spans[id] || (spans[id] = [Infinity, -Infinity]);
    s[0] = Math.min(s[0], year[0]);
    s[1] = Math.max(s[1], year[1]);
  };
  for (const e of ds.events || []) add(e.collection, e.year);
  for (const j of ds.journeys || []) add(j.collection, j.year);
  for (const s of ds.saints || []) add(SAINTS_ERA, s.year); // a 「성도들」 chapter is 교회 역사 (Task 54)
  return spans;
}
