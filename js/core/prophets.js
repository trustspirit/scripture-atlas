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
 * order, each with `stops`: his events that have a mapped place, oldest first ({event, place}) — those the list
 * picked for him (`eventIds`, `journeyIds` in data/prophets.json, a few of the person's), else all of his. `prophet` is the person
 * (data/people.json) with his group fields (n, presidency, birthPlaceId, birthLabel, eventIds) on it.
 */
export function prophetRows(ds, index, state) {
  const prophets = ds.prophets || [];
  if (!prophets.length || !state.collections.has('history')) return [];
  const personById = new Map((ds.people || []).map(p => [p.id, p]));
  const eventById = new Map(ds.events.map(e => [e.id, e]));
  return prophets.slice().sort((a, b) => a.n - b.n)
    .map(g => { const person = personById.get(g.personId); return person ? { ...person, ...g } : null; })
    .filter(p => p && overlaps(p.life, state.yearRange))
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

/**
 * Errors in data/prophets.json against the rest of the dataset: each entry points at a person (`personId`) with a
 * life, a Church page and sources, and holds only the group's own fields.
 */
const PROPHET_FIELDS = new Set(['personId', 'n', 'presidency', 'birthPlaceId', 'birthLabel', 'eventIds', 'journeyIds']);
export function prophetErrors(prophets, { placeIds, personById }) {
  const errs = [];
  if (!Array.isArray(prophets)) return ['invalid prophets'];
  const ns = new Set();
  const seen = new Set();
  for (const g of prophets) {
    const id = g && g.personId;
    if (!g || typeof g !== 'object' || !isStr(id)) { errs.push('invalid prophet entry'); continue; }
    if (seen.has(id)) errs.push(`duplicate prophet: ${id}`);
    seen.add(id);
    for (const k of Object.keys(g)) if (!PROPHET_FIELDS.has(k)) errs.push(`prophet ${id}: ${k} belongs in data/people.json`);
    const p = personById.get(id);
    if (!p) { errs.push(`unknown person: ${id} in prophets`); continue; }
    if (!isInt(g.n) || ns.has(g.n)) errs.push(`invalid n: ${id}`);
    ns.add(g.n);
    if (!isSpan(p.life) || !isSpan(g.presidency)) errs.push(`invalid years: ${id}`);
    else if (g.presidency[0] < p.life[0] || (p.life[1] !== null && (g.presidency[1] === null || g.presidency[1] > p.life[1]))) {
      errs.push(`presidency outside life: ${id}`);
    }
    if (!placeIds.has(g.birthPlaceId)) errs.push(`unknown birthPlaceId: ${g.birthPlaceId} in ${id}`);
    // birthLabel: the town the bio names when the place is a wider one (솔트레이크시티 on 솔트레이크밸리)
    if (g.birthLabel !== undefined && !isStr(g.birthLabel)) errs.push(`invalid birthLabel: ${id}`);
    if (!Array.isArray(p.eventIds) || !p.eventIds.length) errs.push(`no eventIds: ${id}`);
    // the events the row shows: a few of the person's
    for (const e of Array.isArray(g.eventIds) ? g.eventIds : []) if (!(p.eventIds || []).includes(e)) errs.push(`prophet ${id}: event ${e} is not the person’s`);
    for (const j of Array.isArray(g.journeyIds) ? g.journeyIds : []) if (!(p.journeyIds || []).includes(j)) errs.push(`prophet ${id}: journey ${j} is not the person’s`);
    if (typeof p.url !== 'string' || !/^https:\/\/www\.churchofjesuschrist\.org\//.test(p.url)) errs.push(`invalid url: ${id}`);
  }
  const order = prophets.map(p => p && p.n).filter(isInt).sort((a, b) => a - b);
  if (order.some((n, i) => n !== i + 1)) errs.push('prophet numbers must run 1..N');
  return errs;
}
