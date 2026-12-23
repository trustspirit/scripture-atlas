// When an item happened, and in what order: the one rule that place cards, person views, the 인물 tab and the
// year filter share. Pure, no DOM.
//
// A year is written only where a source gives one. The Church's Bible Chronology calls the dates of the Judges
// 「very uncertain」 and computes none before Abram, so an event of those times has no year but a `period`: the
// years it must lie within (for the filter and the order, never shown as a date) and the name shown instead.
import { formatYear } from './commons.js';
import { parseScriptureRef, bookRank } from './refs.js';

/**
 * Periods an undated event or journey may name. `years`: the widest span the sources allow; `label`: shown for the
 * date (without one the item stays 「연대 미상」).
 * - early: before Abram (Bible Chronology, 「Days of the Early Patriarchs」); the Jaredites left at the tower
 * - settled: after the land was divided (the atlas's BC 1440), to the ruler's band of the Judges
 * - judges: from there to Saul, BC 1095 (Bible Chronology)
 * - jaredites: in the new land until Coriantumr was found by the people of Zarahemla (옴 1:21)
 * - uzziah: his reign, BC 811 in the chronology's first column to BC 740 in the revised one (Isa. 6:1)
 * - obadiah: Jehoram's reign (848–844) or the fall of Jerusalem, 586 (경전 안내서, 오바댜)
 * - apostles: 「계시의 정확한 일자는 알려져 있지 않다」 (경전 안내서, 요한계시록): after Paul's churches in Asia, to the
 *   end of the century
 */
export const PERIODS = Object.freeze({
  early: { label: '아브라함 이전', years: [-4000, -2000] },
  settled: { label: '가나안 정복 뒤', years: [-1440, -1380] },
  judges: { label: '사사 시대', years: [-1380, -1095] },
  jaredites: { label: '야렛인 시대', years: [-2000, -130] },
  uzziah: { label: '웃시야 왕 때', years: [-811, -740] },
  obadiah: { label: null, years: [-848, -586] },
  apostles: { label: null, years: [55, 100] },
});

const periodOf = (item) => (item && !item.year && Object.hasOwn(PERIODS, item.period || '') ? PERIODS[item.period] : null);

/** The years an item lies in, [from, to]: its own, else its period's; null when nothing is known. */
export function spanOf(item) {
  if (item && Array.isArray(item.year)) return item.year;
  const p = periodOf(item);
  return p ? p.years : null;
}

/** The item may lie in `range` (null: every year). One with neither year nor period shows only with every year. */
export function inSpan(item, range) {
  if (!range) return true;
  const span = spanOf(item);
  return !!span && span[0] <= range[1] && span[1] >= range[0];
}

/** Its date as shown: the year, else its period's name, else 「연대 미상」. */
export function whenText(item) {
  const p = periodOf(item);
  return p && p.label ? p.label : formatYear(item && item.year, item && item.circa);
}

// Books that tell one account are one book here: the four Gospels (ordered by `seq`), and Moses with Genesis
// (모세 2–8 retell 창 1–6; Enoch's chapters 6–7 stand at 창 5).
const GOSPELS = new Set(['마', '막', '눅', '요']);
const mosesChapter = (c) => (c <= 6 ? c - 1 : c === 7 ? 5.5 : 6);

/** [year it begins, account, place in the account] */
function chronoKey(e) {
  const span = spanOf(e);
  const start = span ? span[0] : Infinity;
  // Church history has dates, not one text to follow: `seq` (month × 100 + day) where the day matters
  if (e.collection === 'history') return [start, Infinity, e.seq ?? 0];
  const ref = parseScriptureRef(e.at || (e.refs || [])[0]);
  if (!ref) return [start, Infinity, e.seq ?? 0];
  const moses = ref.book === '모세';
  const book = moses ? '창' : GOSPELS.has(ref.book) ? '마' : ref.book;
  const chapter = moses ? mosesChapter(ref.chapter) : ref.chapter;
  return [start, bookRank(book), e.seq ?? chapter * 1000 + (ref.verse || 0)];
}

const keys = new WeakMap();
const keyOf = (e) => {
  let k = keys.get(e);
  if (!k) keys.set(e, k = chronoKey(e));
  return k;
};

/**
 * Time order for a stable sort: by the year an event begins, then, within one year, by where its account tells it
 * (the book, chapter and verse of its first reference, or of `at` where that is not its place in the story). The Gospels
 * go by `seq`, the part × 1000 + row of the Church's harmony. Equal events keep the order they were given.
 */
export function compareEvents(a, b) {
  return compareKeys(keyOf(a), keyOf(b));
}
const compareKeys = (ka, kb) => {
  for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
  return 0;
};

/**
 * Time order for journeys: by the year (or period) one begins, then by where its account begins — the first event or
 * reference among its stops — as compareEvents does. One shown as 「연대 미상」 (a period with no name) stands at the end
 * of the years it may lie in, not among journeys whose dates are known. `eventById`: the events its stops name.
 */
export function compareJourneys(eventById) {
  const order = new Map();
  const key = (j) => {
    let k = order.get(j);
    if (!k) {
      const span = spanOf(j);
      const p = periodOf(j);
      const stop = j.stops.find(s => eventById.has(s.eventId) || (s.refs || []).length);
      const at = stop && (eventById.get(stop.eventId) || { refs: stop.refs, collection: j.collection });
      order.set(j, k = [!span ? Infinity : p && !p.label ? span[1] : span[0], ...(at ? keyOf(at).slice(1) : [Infinity, 0])]);
    }
    return k;
  };
  return (a, b) => compareKeys(key(a), key(b));
}

/** Data errors in an item's `period`, `seq` and `at`. */
export function chronoErrors(name, item) {
  const errs = [];
  if (item.period !== undefined) {
    if (!Object.hasOwn(PERIODS, item.period)) errs.push(`unknown period: ${item.period} in ${name}`);
    if (item.year) errs.push(`period on a dated item: ${name}`);
  }
  if (item.seq !== undefined && !Number.isInteger(item.seq)) errs.push(`invalid seq: ${name}`);
  if (item.at !== undefined && !parseScriptureRef(item.at)) errs.push(`invalid at: ${item.at} in ${name}`);
  return errs;
}
