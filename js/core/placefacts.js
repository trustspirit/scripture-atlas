// The place card's info table (d3 「박물관 도록」): which scriptures the place appears in, the span of its
// events, its modern name and where it is. Pure — js/ui/detail.js draws the rows.
import { SAINTS_ERA } from './collections.js';

/**
 * `items` = query.placeItems(...) for the place; `order` = collection ids in display order; `hymnEra(h)` =
 * the era of a hymn's link here (Task 54: a hymn counts in its era, a 「성도들」 chapter in 교회 역사).
 * Returns {collections: [id] (in `order`), year: [first, last] | null, circa}.
 */
export function placeFacts(items, order = [], hymnEra = () => 'history') {
  const seen = new Set();
  for (const e of items.events || []) seen.add(e.collection);
  for (const j of items.journeys || []) seen.add(j.collection);
  if ((items.saints || []).length) seen.add(SAINTS_ERA);
  for (const h of items.hymns || []) seen.add(hymnEra(h));
  const collections = [...order.filter(id => seen.has(id)), ...[...seen].filter(id => !order.includes(id))];
  let lo = Infinity, hi = -Infinity, circa = false;
  for (const e of items.events || []) {
    if (!Array.isArray(e.year)) continue;
    lo = Math.min(lo, e.year[0]);
    hi = Math.max(hi, e.year[1] ?? e.year[0]);
    if (e.circa) circa = true;
  }
  return { collections, year: Number.isFinite(lo) ? [lo, hi] : null, circa };
}

/** "예루살렘 (구시가) · Jerusalem, Old City" — the English name's own brackets flattened, never nested. */
export function modernLabel(m) {
  if (!m) return '';
  const en = (m.nameEn || '').replace(/\s*\(([^)]*)\)/g, ', $1').trim();
  return en && en !== m.nameKo ? `${m.nameKo} · ${en}` : m.nameKo;
}

/** "31.78°N 35.22°E". */
export function formatCoord([lng, lat]) {
  const f = (v, pos, neg) => `${Math.abs(v).toFixed(2)}°${v < 0 ? neg : pos}`;
  return `${f(lat, 'N', 'S')} ${f(lng, 'E', 'W')}`;
}
