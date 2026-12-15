// 여성들의 이야기 (Task 35): women of scripture and Church history (data/women.json), in file order, each with
// the events of her story that have a place — the browse group lists them; a row opens her first place, a chip
// opens that event's place, a journey chip opens the journey. Built the same way as 후기의 선지자 (prophets.js).

const isStr = v => typeof v === 'string' && v.trim() !== '';
/** [start, end] years, start ≤ end, BC negative, no year 0. */
const isYear = v => Number.isInteger(v) && v !== 0;
const isSpan = s => Array.isArray(s) && s.length === 2 && isYear(s[0]) && isYear(s[1]) && s[0] <= s[1];

/** "1804–1879", or "약 1822–1908" when the birth year is approximate. */
export function lifeLabel(w) {
  if (!w.life) return '';
  return `${w.lifeCirca ? '약 ' : ''}${w.life[0]}–${w.life[1]}`;
}

/** Years her story covers: her life when given, else the span of her dated events (null = undated). */
function storySpan(w, events) {
  if (w.life) return w.life;
  const ys = events.filter(e => e.year).flatMap(e => e.year);
  return ys.length ? [Math.min(...ys), Math.max(...ys)] : null;
}

function overlaps(span, range) {
  if (!range || !span) return true;
  return span[0] <= range[1] && span[1] >= range[0];
}

/**
 * Women to list for the current filters (her collection on, her story overlapping the era range), in file
 * order, each with `stops`: her events that have a place, oldest first ({event, place}); undated events keep
 * their order after the dated ones.
 */
export function womenRows(ds, index, state) {
  const women = ds.women || [];
  if (!women.length) return [];
  const eventById = new Map(ds.events.map(e => [e.id, e]));
  return women
    .filter(w => state.collections.has(w.collection))
    .map(w => {
      const events = w.eventIds.map(id => eventById.get(id)).filter(Boolean);
      return { w, events };
    })
    .filter(({ w, events }) => overlaps(storySpan(w, events), state.yearRange))
    .map(({ w, events }) => {
      const stops = events
        .map(event => ({ event, place: event.placeId ? index.placeById.get(event.placeId) : null }))
        .filter(s => s.place)
        .sort((a, b) => (a.event.year ? a.event.year[0] : Infinity) - (b.event.year ? b.event.year[0] : Infinity));
      return { woman: w, stops };
    });
}

/** Errors in data/women.json against the rest of the dataset (ids it names must exist). */
export function womenErrors(women, { collectionIds, eventIds, journeyIds }) {
  const errs = [];
  if (!Array.isArray(women)) return ['invalid women'];
  const seen = new Set();
  for (const w of women) {
    const id = w && w.id;
    if (!w || typeof w !== 'object' || !isStr(id)) { errs.push('invalid woman entry'); continue; }
    if (seen.has(id)) errs.push(`duplicate woman: ${id}`);
    seen.add(id);
    if (!isStr(w.nameKo) || !isStr(w.nameEn)) errs.push(`invalid name: ${id}`);
    if (!collectionIds.has(w.collection)) errs.push(`unknown collection: ${w.collection} in ${id}`);
    if (w.life !== undefined && !isSpan(w.life)) errs.push(`invalid life: ${id}`);
    if (w.lifeCirca !== undefined && (w.lifeCirca !== true || w.life === undefined)) errs.push(`invalid lifeCirca: ${id}`);
    if (!isStr(w.summary)) errs.push(`no summary: ${id}`);
    if (!Array.isArray(w.eventIds) || !w.eventIds.length) errs.push(`no eventIds: ${id}`);
    for (const e of Array.isArray(w.eventIds) ? w.eventIds : []) if (!eventIds.has(e)) errs.push(`unknown event: ${e} in ${id}`);
    if (w.journeyIds !== undefined) {
      if (!Array.isArray(w.journeyIds)) errs.push(`invalid journeyIds: ${id}`);
      else for (const j of w.journeyIds) if (!journeyIds.has(j)) errs.push(`unknown journey: ${j} in ${id}`);
    }
    if (typeof w.url !== 'string' || !/^https:\/\/www\.churchofjesuschrist\.org\//.test(w.url)) errs.push(`invalid url: ${id}`);
    if (!Array.isArray(w.sources) || !w.sources.length || w.sources.some(s => !s || !isStr(s.label) || typeof s.url !== 'string' || !/^https:\/\//.test(s.url))) {
      errs.push(`no sources: ${id}`);
    }
  }
  return errs;
}
