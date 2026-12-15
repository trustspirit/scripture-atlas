// 후기의 선지자 (Task 34): the Presidents of the Church in order (data/prophets.json), each with the events of
// his life that have a place — the browse group lists them; a row opens the birthplace, a chip opens a place.

const isInt = v => Number.isInteger(v) && v > 0;
const isStr = v => typeof v === 'string' && v.trim() !== '';
/** [start, end|null] with start ≤ end; null end = still living / still serving. */
const isSpan = s => Array.isArray(s) && s.length === 2 && isInt(s[0]) && (s[1] === null || (isInt(s[1]) && s[1] >= s[0]));

/** "1805–1844", or "1932–" while the span is open. */
export function spanLabel(span) {
  return `${span[0]}–${span[1] === null ? '' : span[1]}`;
}

function overlaps(span, range) {
  if (!range) return true;
  const end = span[1] === null ? Infinity : span[1];
  return span[0] <= range[1] && end >= range[0];
}

/**
 * Presidents to list for the current filters (history collection on, life overlapping the era range), in
 * order, each with `stops`: his events that have a mapped place, oldest first ({event, place}).
 */
export function prophetRows(ds, index, state) {
  const prophets = ds.prophets || [];
  if (!prophets.length || !state.collections.has('history')) return [];
  const eventById = new Map(ds.events.map(e => [e.id, e]));
  return prophets.slice().sort((a, b) => a.n - b.n)
    .filter(p => overlaps(p.life, state.yearRange))
    .map(p => {
      const stops = p.eventIds.map(id => eventById.get(id)).filter(Boolean)
        .map(event => ({ event, place: event.placeId ? index.placeById.get(event.placeId) : null }))
        .filter(s => s.place)
        .sort((a, b) => (a.event.year ? a.event.year[0] : Infinity) - (b.event.year ? b.event.year[0] : Infinity));
      return { prophet: p, birthPlace: index.placeById.get(p.birthPlaceId) || null, stops };
    });
}

/** Key of one clickable target in a president's row: his name (→ birthplace) or one of his event chips. */
export function prophetKey(prophetId, eventId = null) {
  return eventId ? `${prophetId}:${eventId}` : prophetId;
}

/**
 * Whether target `key` (on place `placeId`) is the current one: it is the one last clicked (`pick` = {key, placeId})
 * and its place is still the selected place. Several presidents share a place (seven were born in the Salt Lake
 * Valley), so the selected place alone must not mark every row on it.
 */
export function isProphetCurrent(pick, key, placeId, selectedPlaceId) {
  return !!pick && pick.key === key && pick.placeId === placeId && selectedPlaceId === placeId;
}

/** Errors in data/prophets.json against the rest of the dataset (ids it names must exist). */
export function prophetErrors(prophets, { placeIds, eventIds, journeyIds }) {
  const errs = [];
  if (!Array.isArray(prophets)) return ['invalid prophets'];
  const ns = new Set();
  for (const p of prophets) {
    const id = p && p.id;
    if (!p || typeof p !== 'object' || !isStr(id)) { errs.push('invalid prophet entry'); continue; }
    if (!isInt(p.n) || ns.has(p.n)) errs.push(`invalid n: ${id}`);
    ns.add(p.n);
    if (!isStr(p.nameKo) || !isStr(p.nameEn)) errs.push(`invalid name: ${id}`);
    if (!isSpan(p.life) || !isSpan(p.presidency)) errs.push(`invalid years: ${id}`);
    else if (p.presidency[0] < p.life[0] || (p.life[1] !== null && (p.presidency[1] === null || p.presidency[1] > p.life[1]))) {
      errs.push(`presidency outside life: ${id}`);
    }
    if (!placeIds.has(p.birthPlaceId)) errs.push(`unknown birthPlaceId: ${p.birthPlaceId} in ${id}`);
    // birthLabel: the town the bio names when the place is a wider one (솔트레이크시티 on 솔트레이크밸리)
    if (p.birthLabel !== undefined && !isStr(p.birthLabel)) errs.push(`invalid birthLabel: ${id}`);
    if (!Array.isArray(p.eventIds) || !p.eventIds.length) errs.push(`no eventIds: ${id}`);
    for (const e of Array.isArray(p.eventIds) ? p.eventIds : []) if (!eventIds.has(e)) errs.push(`unknown event: ${e} in ${id}`);
    if (p.journeyIds !== undefined) {
      if (!Array.isArray(p.journeyIds)) errs.push(`invalid journeyIds: ${id}`);
      else for (const j of p.journeyIds) if (!journeyIds.has(j)) errs.push(`unknown journey: ${j} in ${id}`);
    }
    if (typeof p.url !== 'string' || !/^https:\/\/www\.churchofjesuschrist\.org\//.test(p.url)) errs.push(`invalid url: ${id}`);
    if (!Array.isArray(p.sources) || !p.sources.length || p.sources.some(s => !s || typeof s.url !== 'string' || !/^https:\/\//.test(s.url))) {
      errs.push(`no sources: ${id}`);
    }
  }
  const order = prophets.map(p => p && p.n).filter(isInt).sort((a, b) => a - b);
  if (order.some((n, i) => n !== i + 1)) errs.push('prophet numbers must run 1..N');
  return errs;
}
