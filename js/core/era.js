// Pure helpers for the era ruler (no DOM): a piecewise-linear time scale, era bands, journey lanes
// and year-range conversion. Years are integers, BC negative, there is no year 0.

/** Ruler segments: each spans years [a, b] and gets relative width w (dense periods get more room). */
export const SEGMENTS = [
  { a: -2100, b: -1000, w: 13 },
  { a: -1000, b: -400, w: 9 },
  { a: -400, b: -10, w: 4 },
  { a: -10, b: 70, w: 24 },
  { a: 70, b: 430, w: 4 },
  { a: 430, b: 1800, w: 2.2, gap: true },
  { a: 1800, b: 2026, w: 12 },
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

export const TICKS = [-2000, -1500, -1000, -500, 1, 30, 50, 1830, 1900, 2000];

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

/**
 * Packs year spans into lanes so bars don't overlap. `items` need `year: [a, b]`; returns
 * [{item, a, b, lane}] with a/b as ruler fractions (bars get a minimum visible width).
 */
export function packLanes(items, { minWidth = 0.012, gap = 0.004 } = {}) {
  const sorted = items.filter(i => i.year).slice().sort((x, y) => x.year[0] - y.year[0]);
  const ends = [];
  return sorted.map(item => {
    const a = yearToFraction(item.year[0]);
    const b = Math.max(yearToFraction(item.year[1]), a + minWidth);
    let lane = ends.findIndex(e => e + gap < a);
    if (lane < 0) { lane = ends.length; ends.push(b); } else ends[lane] = b;
    return { item, a, b, lane };
  });
}

/** Year span covered by each collection's dated events/journeys/saints chapters: {id: [min, max]}. */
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
  for (const s of ds.saints || []) add('saints', s.year);
  return spans;
}
