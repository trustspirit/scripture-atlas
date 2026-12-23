// Search results across kinds (장소, 여정, 사건, 「성도들」, 찬송가, 인물, 성전) for the search box: one ordered list with a
// type badge per row, opened with ↑↓ and Enter. Pure, no DOM. Respects the scripture and era filters.
// What matches is core/match.js; this file says in what order, and what a row shows.
// A hymn or 「성도들」 chapter is information on a card (Task 54): its row opens the card that holds it
// (`placeId`), scrolled to it (`focus`), and carries that card's era colour.
import { placeItems, placeNames, eventMatch, journeyMatch, saintsMatch, hymnMatch, hymnNumberLabel, listedOnItsOwn, linkedCount, placeCollection, hymnHost, saintsHost } from './query.js';
import { inSpan, whenText, compareEvents } from './chrono.js';
import { compileQuery, textLevel, wordsMatch, nearNames, keyOf } from './match.js';
import { scriptureUrl, refSpans } from './refs.js';
import { matchTemples, dedicationLabel } from './temples.js';
import { matchPeople, displayName } from './people.js';
import { eventsOnTopic } from './study.js';

export const RESULT_TYPES = ['place', 'person', 'journey', 'event', 'saints', 'hymn', 'temple'];
/** The kind of row each tab counts (`counts` below) and, pressed during a search, shows alone. */
export const KIND_TYPE = Object.freeze({ journeys: 'journey', places: 'place', people: 'person' });
export const TYPE_KO = { place: '장소', person: '인물', journey: '여정', event: '사건', saints: '「성도들」', hymn: '찬송가', temple: '성전' };

const HYMN_NUMBER = /^\d+(장|번)$/;
const EMPTY = Object.freeze({ rows: Object.freeze([]), total: 0, hidden: 0, near: Object.freeze([]), counts: Object.freeze({ journeys: 0, places: 0, people: 0 }), groups: new Map(), temples: false, placeIds: new Set() });

/**
 * Everything that answers `state.query` under the filters: {rows, total, hidden, near, counts, groups, temples}.
 * - rows: [{type, id, title, meta, collection, level, placeId?, journeyId?, templeId?, personId?, coord?, url?, focus?, topic?}],
 *   in the order shown: a place named exactly as the query, the people, the other places, the journeys, the events,
 *   the 「성도들」 chapters, the hymns, the temples. A reference (행 17) lists the events first, in the order of the
 *   text; 「30장」 the hymns before the chapters. Within a kind the closest match first (core/match.js textLevel).
 *   `topic`: an event found because the Topical Guide lists its verses under the topic typed (침례), after the titles
 * - hidden: how many more would answer without the collections and years chosen
 * - near: nothing answered; the names a slip away (예루살램 → 예루살렘)
 * - counts: what the 여정, 장소 and 인물 tabs say while the search is on
 * - placeIds: the places of the rows, which are what the map shows meanwhile (core/query.js visiblePlaces)
 * `temples`, `people`, `study`: data/temples.json, the people and data/study.json once loaded. People and temples
 * answer whatever the filters are: their views set them aside.
 */
export function searchAll(index, ds, state, { temples = null, people = null, study = null } = {}) {
  const m = compileQuery(state.query);
  if (!m.key) return EMPTY;
  const key = `${m.query}|${[...state.collections].sort().join(',')}|${state.yearRange ? state.yearRange.join(',') : ''}`;
  let memo = memos.get(index);
  if (!memo || memo.ds !== ds || memo.temples !== temples || memo.people !== people || memo.study !== study) memos.set(index, memo = { ds, temples, people, study, entries: new Map() });
  const hit = memo.entries.get(key);
  if (hit) return hit;
  const { groups, rows, asksTemples } = collect(index, ds, state, m, { temples, people, study });
  const every = { ...state, collections: new Set((ds.collections || []).map(c => c.id)), yearRange: null };
  const narrowed = !!state.yearRange || [...every.collections].some(c => !state.collections.has(c));
  const hidden = narrowed ? Math.max(0, collect(index, ds, every, m, { temples, people, study }).rows.length - rows.length) : 0;
  const names = () => [...ds.places.flatMap(p => [p.nameKo, ...(p.altNames || []).map(a => a.name)]), ...(people || []).map(p => p.nameKo)].map(n => n.replace(/\s*\(.*\)$/, ''));
  const n = (t) => (groups.get(t) || []).length;
  const out = Object.freeze({
    rows, total: rows.length, hidden, groups, temples: asksTemples, placeIds: new Set(rows.map(r => r.placeId).filter(Boolean)),
    near: !rows.length && !hidden ? nearNames(m.query, names()) : [],
    counts: Object.freeze({ journeys: n('journey'), places: n('place'), people: n('person') }),
  });
  memo.entries.set(key, out);
  if (memo.entries.size > 8) memo.entries.delete(memo.entries.keys().next().value);
  return out;
}
const memos = new WeakMap(); // index → {the documents it was made from, entries: query and filters → result}

/** The rows of every kind that answers `m` under `state`: {groups: Map(kind → rows), rows, asksTemples}. */
function collect(index, ds, state, m, { temples, people, study }) {
  const on = (c) => state.collections.has(c);
  const byRef = !!(m.ref || m.vol);
  const out = new Map(RESULT_TYPES.map(t => [t, []]));
  const add = (type, level, row) => out.get(type).push({ type, level, ...row });

  // a place the 장소 list shows under these filters
  const shown = (id) => { const t = index.placeById.get(id); if (!t) return false; const it = placeItems(index, id, state); return linkedCount(it) > 0 || listedOnItsOwn(index, t, state); };
  for (const p of ds.places) {
    const own = textLevel([p.nameKo, p.nameEn], m);
    // another name scripture gives it (altNames): the row says which, "가다라 → 거라사인의 땅" — when the query is
    // that name exactly (살렘 also sits inside 예루살렘), or when the place's own names do not match
    const today = textLevel([p.modern && p.modern.nameKo, p.modern && p.modern.nameEn], m);
    const alts = (p.altNames || []).map(a => ({ a, level: textLevel([a.name], m) })).filter(x => x.level !== null).sort((x, y) => x.level - y.level);
    const alt = alts.length && (alts[0].level === 0 || (own === null && today === null)) ? alts[0] : null;
    // a name it has only today (니파이, a town in Utah) is not the query's own place: never exact
    let level = Math.min(own ?? 9, alt ? alt.level : 9, today === null ? 9 : Math.max(1, today));
    if (level === 9) {
      if (m.land && placeNames(p).some(n => n && keyOf(n) === m.land)) level = 1; // 밧모섬
      else if (wordsMatch(placeNames(p), m)) level = 5;
      else continue;
    }
    const items = placeItems(index, p.id, state);
    const alone = listedOnItsOwn(index, p, state);
    const linked = linkedCount(items);
    // a place reached only by 함께 보기 (it shares its point with the place it names) is found by its own
    // name too, under that place's collection (Task 47 review m-1)
    const via = !linked && !alone ? (p.seeAlso || []).find(id => shown(id)) : null;
    if (!linked && !alone && !via) continue;
    const first = items.events[0] || items.journeys[0];
    add('place', level, {
      id: p.id, placeId: p.id, title: alt ? `${alt.a.name}${alt.a.kind === 'nearby' ? ' (근처)' : ''} → ${p.nameKo}` : p.nameKo,
      meta: [p.nameEn, p.modern && p.modern.nameKo ? `오늘날 ${p.modern.nameKo}` : null].filter(Boolean).join(' · '),
      collection: first ? first.collection : linked ? placeCollection(index, p.id, state) : via ? placeCollection(index, via, state) : p.collection,
    });
  }
  for (const j of ds.journeys) {
    if (!on(j.collection) || !inSpan(j, state.yearRange)) continue;
    const hit = journeyMatch(index, j, m);
    if (hit) add('journey', hit.level, { id: j.id, journeyId: j.id, title: j.title, meta: [whenText(j), `${j.stops.length}곳`].filter(Boolean).join(' · '), collection: j.collection });
  }
  // an event with no recorded place opens its first ref in 복음 자료실 (like a chapter tied to no place)
  const eventRow = (e, topic = null) => {
    const place = index.placeById.get(e.placeId);
    return {
      id: e.id, placeId: e.placeId || null, title: e.title,
      meta: [topic ? `주제 ${topic}` : null, (e.refs || []).join('; '), place ? place.nameKo : e.placeId === null ? '장소 기록 없음' : null].filter(Boolean).join(' · '), collection: e.collection,
      ...(e.placeId === null ? { url: scriptureUrl((e.refs || [])[0]) } : {}), ...(topic ? { topic } : {}),
    };
  };
  const passing = ds.events.filter(e => on(e.collection) && inSpan(e, state.yearRange));
  const events = [];
  for (const e of passing) { const hit = eventMatch(index, e, m); if (hit) events.push({ e, level: byRef ? refLevel(e, m) : hit.level }); }
  if (byRef) events.sort((a, b) => a.level - b.level || compareEvents(a.e, b.e));
  for (const { e, level } of events) add('event', level, eventRow(e));
  // a topic by its name: the events whose verses the Topical Guide lists under it
  if (study) {
    const topic = study.topics.find(t => keyOf(t.name) === m.key);
    const seen = new Set(events.map(x => x.e.id));
    if (topic) for (const e of eventsOnTopic(study, topic, passing)) if (!seen.has(e.id)) add('event', 8, eventRow(e, topic.name));
  }
  // the card a chapter or hymn opens on, by name for the row (null: no card; the row opens 복음 자료실)
  const where = (host) => {
    if (!host) return null;
    const e = host.eventId ? index.eventById.get(host.eventId) : null;
    const p = index.placeById.get(host.placeId);
    return [p && p.nameKo, e && e.title].filter(Boolean).join(' · ');
  };
  for (const c of ds.saints || []) {
    const level = saintsMatch(c, m);
    if (level === null) continue;
    const host = saintsHost(index, c, state);
    // a chapter tied to no place (or to none the filters show) still answers while 교회 역사 is on
    if (!host && !(on('history') && inSpan(c, state.yearRange))) continue;
    add('saints', level, {
      id: c.id, placeId: host ? host.placeId : null, url: c.url || null, title: c.titleKo,
      meta: [`${c.volume}권 ${c.chapter}장`, where(host)].filter(Boolean).join(' · '), collection: 'history', ...(host ? { focus: { kind: 'saints', id: c.id } } : {}),
    });
  }
  for (const h of ds.hymns || []) {
    const level = hymnMatch(h, m);
    const host = level === null ? null : hymnHost(index, h, state);
    if (!host) continue;
    add('hymn', level, {
      id: h.id, placeId: host.placeId, url: h.url || null, title: h.titleKo,
      meta: [hymnNumberLabel(h), h.titleEn, where(host)].filter(Boolean).join(' · '), collection: host.era, focus: { kind: 'hymn', id: h.id },
    });
  }
  const colName = new Map((ds.collections || []).map(c => [c.id, c.nameKo]));
  for (const { p, level } of matchPeople(people, m)) {
    add('person', level, {
      id: p.id, personId: p.id, title: displayName(p),
      meta: [p.nameEn, p.collections.map(c => colName.get(c) || c).join('·'), `사건 ${p.eventIds.length}`].filter(Boolean).join(' · '),
      collection: p.collections[0],
    });
  }
  for (const { t, level } of matchTemples(temples, m)) {
    add('temple', level, {
      id: t.id, templeId: t.id, coord: t.coord, title: t.nameKo,
      meta: [t.locationKo, dedicationLabel(t.dedicated.date) ? `${dedicationLabel(t.dedicated.date)} 헌납` : null].filter(Boolean).join(' · '),
      collection: 'history',
    });
  }
  for (const rows of out.values()) rows.sort((a, b) => a.level - b.level); // stable: ties keep the order above
  // a search that asks for temples (「성전」, "temple") lists them first (F4)
  const asksTemples = TEMPLE_QUERY.test(m.query.toLowerCase());
  const places = out.get('place');
  const parts = { place: [places.filter(r => r.level > 0)], person: [places.filter(r => r.level === 0), out.get('person')] };
  const order = byRef ? ['person', 'place', 'event', 'journey', 'saints', 'hymn'] : HYMN_NUMBER.test(m.query.trim()) ? ['person', 'place', 'journey', 'event', 'hymn', 'saints'] : ['person', 'place', 'journey', 'event', 'saints', 'hymn'];
  const rest = order.flatMap(t => (parts[t] || [out.get(t)]).flat());
  const rows = Object.freeze(asksTemples ? [...out.get('temple'), ...rest] : [...rest, ...out.get('temple')]);
  return { groups: out, rows, asksTemples };
}

/** How near an event stands to the reference typed: 0 it is told there, 1 it cites it too; [then in time order]. */
function refLevel(e, m) {
  const first = refSpans((e.refs || [])[0])[0];
  if (!m.ref) return 0;
  return first && first.book === m.ref.book && first.from <= m.ref.to && first.to >= m.ref.from ? 0 : 1;
}

/**
 * The first `limit` rows of `searchAll`; `kind` (KIND_TYPE): only the rows of that tab. A list that is cut keeps some of every side of it: TEMPLE_QUOTA temples at the
 * end of any other search, OTHER_QUOTA rows of the other kinds after the temples of a search for temples.
 */
export function searchResults(index, ds, state, { limit = 40, kind = null, ...docs } = {}) {
  const { rows, groups, temples: asksTemples } = searchAll(index, ds, state, docs);
  if (kind) return rows.filter(r => r.type === KIND_TYPE[kind]).slice(0, limit);
  if (rows.length <= limit) return [...rows];
  const temples = groups.get('temple');
  const others = rows.filter(r => r.type !== 'temple');
  if (!asksTemples) {
    const head = others.slice(0, limit - Math.min(TEMPLE_QUOTA, temples.length, limit));
    return [...head, ...temples.slice(0, limit - head.length)];
  }
  // temples lead; the last slots are shared out a row at a time over the kinds that have answers, so a long list of
  // places cannot crowd out the events, then shown in the usual order
  const room = Math.min(others.length, Math.max(OTHER_QUOTA, limit - temples.length));
  const kinds = [...new Set(others.map(r => r.type))].map(t => others.filter(r => r.type === t));
  const kept = new Set();
  for (let i = 0; kept.size < room; i++) for (const rs of kinds) if (kept.size < room && rs[i]) kept.add(rs[i]);
  return [...temples.slice(0, limit - room), ...others.filter(r => kept.has(r))];
}

/** Temple rows kept at the end of a long result list (F4). */
export const TEMPLE_QUOTA = 8;
/** Rows kept for places, events, … under a temple query (「성전」), after the temples (F4). */
export const OTHER_QUOTA = 10;
const TEMPLE_QUERY = /성전|temple/;

/** Next highlighted row for ↑/↓ from `cur` (-1 = none) in a list of `n`, wrapping around. */
export function stepActive(cur, delta, n) {
  if (!n) return -1;
  if (cur < 0) return delta > 0 ? 0 : n - 1;
  return (cur + delta + n) % n;
}
