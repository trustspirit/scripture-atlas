// Pure filtering/index helpers (no DOM).
//
// Task 54: the collections are the four eras only. A hymn and a 「성도들」 chapter are information attached
// to the cards of their era, not collections of their own:
// - a hymn's link to a place (`places[]`) may name the event it belongs to (`eventId`); the link then shows
//   inside that event on the place card and has the event's era and years. A link with no event has its
//   own `era` (교회 역사 when unset: where a hymn was written or sung) and `year` ([start, end]).
// - a 「성도들」 chapter is 교회 역사. It shows inside the events whose own sources cite it (`eventIds`), and on
//   the cards of its places (`placeIds`).
import { compileQuery, textLevel, wordsMatch, someWord, refsMatch, keyOf } from './match.js';
import { SAINTS_ERA } from './collections.js';
import { isOldTemple } from './temples.js';
import { compareEvents, compareJourneys, inSpan } from './chrono.js';

function push(map, key, value) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

/**
 * A hymn's number as shown: the 1985 Korean hymnbook "16장", else the Hymns—For Home and Church number "1009번"
 * (the Korean HFHC pages print the bare number); '' when it has neither.
 */
export function hymnNumber(h) {
  const n = h && h.numbers;
  if (!n) return '';
  return n.ko ? `${n.ko}장` : n.hfhc ? `${n.hfhc}번` : '';
}

/**
 * The number line a card shows: the Korean number, or — for a hymn only in the English hymnbook (아담-온다이-
 * 아만) — "영어 찬송가 49장" with a note that the Korean hymnbook has no such hymn. Never a bare "49장": that
 * is another hymn in the Korean book.
 */
export function hymnNumberLabel(h) {
  const no = hymnNumber(h);
  if (no) return no;
  const en = h && h.numbers && h.numbers.en;
  return en ? `영어 찬송가 ${en}장 (한국어 찬송가에는 없음)` : '';
}

/** Search strings for a hymn's number with its title; an HFHC number also answers to "1009장". */
export function hymnNumberKeys(h) {
  const no = hymnNumber(h);
  if (!no) return [];
  const keys = [`${no} ${h.titleKo}`];
  if (!h.numbers.ko) keys.push(`${h.numbers.hfhc}장 ${h.titleKo}`);
  return keys;
}

export function buildIndex(ds) {
  const placeById = new Map(ds.places.map(p => [p.id, p]));
  const eventById = new Map(ds.events.map(e => [e.id, e]));
  const eventsByPlace = new Map();
  const journeysByPlace = new Map();
  const hymnsByPlace = new Map();
  const saintsByPlace = new Map();
  const hymnsByEvent = new Map();
  const saintsByEvent = new Map();
  const relatedEventsByPlace = new Map();
  for (const e of ds.events) if (e.placeId) push(eventsByPlace, e.placeId, e); // placeId null: see unplacedEvents
  // relatedPlaceIds: places an event is about but did not happen at (the eunuch's 구스, pinned at 가사)
  for (const e of ds.events) for (const id of new Set(e.relatedPlaceIds || [])) push(relatedEventsByPlace, id, e);
  const journeys = [...ds.journeys].sort(compareJourneys(eventById)); // the lists show them in time order (core/chrono.js)
  for (const j of journeys) {
    for (const id of new Set(j.stops.map(s => s.placeId))) push(journeysByPlace, id, j);
  }
  for (const h of ds.hymns || []) {
    for (const id of new Set(h.places.map(p => p.placeId))) push(hymnsByPlace, id, h);
    for (const id of new Set(h.places.map(p => p.eventId).filter(Boolean))) push(hymnsByEvent, id, h);
  }
  for (const s of ds.saints || []) {
    for (const id of new Set(s.placeIds)) push(saintsByPlace, id, s);
    for (const id of new Set(s.eventIds || [])) push(saintsByEvent, id, s);
  }
  const namesByEvent = new Map(); // the people an event names, for a search of several words (모세 홍해)
  for (const p of ds.people || []) for (const id of p.eventIds || []) push(namesByEvent, id, p.nameKo);
  for (const list of [...eventsByPlace.values(), ...relatedEventsByPlace.values()]) list.sort(compareEvents);
  return {
    placeById,
    eventById,
    eventsByPlace,
    relatedEventsByPlace,
    journeys,
    journeyById: new Map(ds.journeys.map(j => [j.id, j])),
    journeysByPlace,
    hymnById: new Map((ds.hymns || []).map(h => [h.id, h])),
    saintsById: new Map((ds.saints || []).map(s => [s.id, s])),
    hymnsByPlace,
    saintsByPlace,
    hymnsByEvent,
    saintsByEvent,
    namesByEvent,
    personIds: new Set((ds.people || []).map(p => p.id)),
  };
}

/** The era of one of a hymn's place links: its event's collection, else its own `era`, else 교회 역사. */
export function hymnLinkEra(index, link) {
  const e = link && link.eventId ? index.eventById.get(link.eventId) : null;
  return e ? e.collection : (link && link.era) || 'history';
}

/** The era is on and `item` (an event, a journey, a link or a chapter with a `year`) may lie in the years chosen. */
const passes = (collection, item, state) =>
  state.collections.has(collection) && inSpan(item, state.yearRange);

/**
 * A hymn's place link passes the filters: its era is on and its years (its event's, or its own) are in the era
 * chosen. A link with no event and no year stays out while a year range is chosen: it must not show up in
 * every era.
 */
export function hymnLinkPasses(index, link, state) {
  const e = link.eventId ? index.eventById.get(link.eventId) : null;
  if (e) return passes(e.collection, e, state); // as its event shows
  return passes(hymnLinkEra(index, link), link, state);
}

/** A 「성도들」 chapter passes the filters: 교회 역사 is on and its years are in the era chosen. */
export const saintsPasses = (c, state) => passes(SAINTS_ERA, c, state);

/** The first of `h`'s links to `placeId` that passes the filters (null: none). */
export function hymnLinkAt(index, h, placeId, state) {
  return (h.places || []).find(l => l.placeId === placeId && hymnLinkPasses(index, l, state)) || null;
}

/**
 * Events pinned elsewhere that name `placeId` as a related place (relatedPlaceIds), passing the filters.
 * They are shown on its card only: they do not list the place on the map or count as its items.
 */
export function relatedEventsAt(index, placeId, state) {
  return ((index.relatedEventsByPlace && index.relatedEventsByPlace.get(placeId)) || []).filter(e => passes(e.collection, e, state));
}

/** The places an event names as related (relatedPlaceIds), in data order; unknown ids are skipped. */
export function relatedPlacesOf(index, event) {
  return ((event && event.relatedPlaceIds) || []).map(id => index.placeById.get(id)).filter(Boolean);
}

export function placeItems(index, placeId, state) {
  const get = (map) => map.get(placeId) || [];
  return {
    events: get(index.eventsByPlace).filter(e => passes(e.collection, e, state)),
    journeys: get(index.journeysByPlace).filter(j => passes(j.collection, j, state)),
    hymns: get(index.hymnsByPlace).filter(h => hymnLinkAt(index, h, placeId, state)),
    saints: get(index.saintsByPlace).filter(s => saintsPasses(s, state)),
  };
}

/**
 * Where a search pick or an old `#hymn=` link opens a hymn: {placeId, eventId, era} of its first link
 * passing the filters (the data lists the main one first); null when none passes.
 */
export function hymnHost(index, h, state) {
  const link = (h && h.places || []).find(l => index.placeById.has(l.placeId) && hymnLinkPasses(index, l, state));
  return link ? { placeId: link.placeId, eventId: link.eventId || null, era: hymnLinkEra(index, link) } : null;
}

/**
 * Where a 「성도들」 chapter opens: the first citing event set at one of its places, else its first place,
 * else the first citing event's place. null when the filters hide it.
 */
export function saintsHost(index, c, state) {
  if (!c || !saintsPasses(c, state)) return null;
  const events = (c.eventIds || []).map(id => index.eventById.get(id)).filter(e => e && e.placeId && index.placeById.has(e.placeId));
  const at = events.find(e => (c.placeIds || []).includes(e.placeId));
  if (at) return { placeId: at.placeId, eventId: at.id, era: SAINTS_ERA };
  const first = (c.placeIds || []).find(id => index.placeById.has(id));
  if (first) return { placeId: first, eventId: null, era: SAINTS_ERA };
  return events.length ? { placeId: events[0].placeId, eventId: events[0].id, era: SAINTS_ERA } : null;
}

const EVERYTHING = { collections: { has: () => true }, yearRange: null };
export const linkedCount = (items) => items.events.length + items.journeys.length + items.hymns.length + items.saints.length;

/**
 * A place no item names, listed on its own (final review M9): a place an official Church map features
 * (Task 20 B, e.g. 사해, 갈릴리, 마게도냐) carries the `collection` of that map. It shows while its collection is
 * on and no era is chosen — it has no date of its own, so an era leaves it out. A place that names nothing and
 * has no `collection` stays off the lists and the map (it is reached only through 함께 보기). A temple of old is
 * listed while its collection is on, at any year range (Task 66).
 */
export function listedOnItsOwn(index, place, state) {
  // a temple of old (Task 66) is always listed while its collection is on, whatever the ruler: the list and the
  // search find all three temples on Mount Moriah, though the map draws the one standing then
  if (isOldTemple(place)) return !!place.collection && state.collections.has(place.collection);
  if (!place || !place.collection || state.yearRange || !state.collections.has(place.collection)) return false;
  return linkedCount(placeItems(index, place.id, EVERYTHING)) === 0;
}

/**
 * Collection id of the first passing linked item: events (by year) > journeys > hymns (their link's era) >
 * 「성도들」 chapters (교회 역사); for a place listed on its own, its `collection`.
 */
export function placeCollection(index, placeId, state) {
  const own = index.placeById.get(placeId);
  if (isOldTemple(own) && own.collection) return own.collection; // a temple of old: always its own colour
  const { events, journeys, hymns, saints } = placeItems(index, placeId, state);
  if (events.length) return events[0].collection;
  if (journeys.length) return journeys[0].collection;
  if (hymns.length) return hymnLinkEra(index, hymnLinkAt(index, hymns[0], placeId, state));
  if (saints.length) return SAINTS_ERA;
  const place = index.placeById.get(placeId);
  if (listedOnItsOwn(index, place, state)) return place.collection;
  return null;
}

/** The state the map's markers follow: the query filters them only while the search is in use (queryLive). */
export function mapFilterState(state) {
  return state.queryLive || !state.query ? state : { ...state, query: '' };
}

/** A place's own names: what it is called here and in English, the names scripture also gives it, and today's. */
export const placeNames = (p) => { const m = p.modern || {}; return [p.nameKo, p.nameEn, ...(p.altNames || []).map(a => a.name), m.nameKo, m.nameEn]; };

/**
 * How an event answers the query `m` (core/match.js): {level, by: 'title' | 'ref' | 'words'}, or null. Its title holds
 * it, one of its references meets it, or its title, place and people hold every word of it.
 */
export function eventMatch(index, e, m) {
  const level = textLevel([e.title], m);
  if (level !== null) return { level, by: 'title' };
  if (refsMatch(e.refs, m)) return { level: 4, by: 'ref' };
  if (m.words.length < 2) return null;
  const place = index.placeById.get(e.placeId);
  const names = (index.namesByEvent && index.namesByEvent.get(e.id)) || [];
  // a word of it is the event's own (its title, its people): a place's full name alone does not list all that happened there
  if (!wordsMatch([e.title, ...(place ? placeNames(place) : []), ...names], m) || !someWord([e.title, ...names], m)) return null;
  return { level: 5 + (wordsMatch([e.title, ...names], m) ? 0 : 1), by: 'words' };
}

/** How a journey answers: its title, the references of its stops and their events, or every word in its title, text and stops. */
export function journeyMatch(index, j, m) {
  const level = textLevel([j.title], m);
  if (level !== null) return { level, by: 'title' };
  if ((m.ref || m.vol) && refsMatch(journeyRefs(index, j), m)) return { level: 4, by: 'ref' };
  if (m.words.length > 1 && wordsMatch([j.title, j.summary, ...j.stops.flatMap(s => { const p = index.placeById.get(s.placeId); return [s.note, ...(p ? placeNames(p) : [])]; })], m)) return { level: 5, by: 'words' };
  return null;
}
/** The references a journey carries: its own, its stops' and its stop events' (교성 103 finds 시온 진영). */
export const journeyRefs = (index, j) => [...(j.refs || []), ...j.stops.flatMap(s => [...(s.refs || []), ...((index.eventById.get(s.eventId) || {}).refs || [])])];

/** How a 「성도들」 chapter answers: 「1권 14장 시현과 악몽들」 by its title or its number. */
export const saintsMatch = (c, m) => textLevel([c.titleKo, `${c.volume}권 ${c.chapter}장 ${c.titleKo}`], m);
/** How a hymn answers: its titles or its number (16장, 1009번). */
export const hymnMatch = (h, m) => textLevel([h.titleKo, h.titleEn, ...hymnNumberKeys(h)], m);

/** A place shows on the map for a query: by its own names, or because something that answers happened there. */
function placeAnswers(index, place, items, m) {
  if (!m.key) return true;
  const names = [...placeNames(place), place.modern && place.modern.note];
  return textLevel(names, m) !== null || wordsMatch(names, m) || (!!m.land && placeNames(place).some(n => n && keyOf(n) === m.land))
    || items.events.some(e => eventMatch(index, e, m)) || items.saints.some(c => saintsMatch(c, m) !== null) || items.hymns.some(h => hymnMatch(h, m) !== null);
}

export function visiblePlaces(index, ds, state, answers = null) {
  const query = state.query || '';
  const m = compileQuery(query); // once, not per place (review optimization 3a)
  // the map, the list and the counts ask for the same filters on one change: worked out once per filter key
  const key = `${[...state.collections].sort().join(',')}|${state.yearRange ? state.yearRange.join(',') : ''}|${query}`;
  let memo = visibleMemo.get(index);
  if (!memo || memo.ds !== ds) visibleMemo.set(index, memo = { ds, entries: new Map() });
  const hit = memo.entries.get(key);
  if (hit && hit.answers === answers) return hit.out;
  const found = m.key && answers ? answers.placeIds : null;
  const mapped = [];
  const unmapped = [];
  for (const place of ds.places) {
    const items = placeItems(index, place.id, state);
    if (found ? !found.has(place.id) : (!linkedCount(items) && !listedOnItsOwn(index, place, state)) || !placeAnswers(index, place, items, m)) continue;
    (place.coord ? mapped : unmapped).push(place);
  }
  const out = Object.freeze({ mapped: Object.freeze(mapped), unmapped: Object.freeze(unmapped) });
  memo.entries.set(key, { answers, out });
  if (memo.entries.size > 8) memo.entries.delete(memo.entries.keys().next().value); // the oldest goes
  return out;
}
const visibleMemo = new WeakMap(); // index → {ds, entries: filter key → result}

/**
 * How many places the 장소 list holds under `state` (on the map and 위치 미상): the one number every place
 * count shows (the start panel and the 장소 tab), never the places linked to nothing.
 */
export function placeCount(index, ds, state) {
  const { mapped, unmapped } = visiblePlaces(index, ds, state);
  return mapped.length + unmapped.length;
}

/**
 * Events the text records without naming a place (placeId null, e.g. 아브 3), passing the collection + era
 * filters and the search query. Listed with the 위치 미상 places, never drawn on the map.
 */
export function unplacedEvents(index, ds, state) {
  const m = compileQuery(state.query);
  return ds.events.filter(e => e.placeId === null && passes(e.collection, e, state) && (!m.key || eventMatch(index, e, m)));
}

/** Journeys linked by `related`, in either direction (a journey lists the other, or the other lists it). */
export function relatedJourneys(j, journeys) {
  const ids = new Set(j.related || []);
  return journeys.filter(o => o !== j && (ids.has(o.id) || (o.related || []).includes(j.id)));
}

/** Journeys passing the collection + era filters and the search query, in time order. */
export function visibleJourneys(index, ds, state) {
  const m = compileQuery(state.query);
  return index.journeys.filter(j => passes(j.collection, j, state) && (!m.key || journeyMatch(index, j, m)));
}

/**
 * Groups items by collection id in `order` (collections without items are dropped).
 * `collectionOf(item)` gives the id; items with no collection land in a trailing group with id null.
 */
export function groupByCollection(items, order, collectionOf) {
  const buckets = new Map(order.map(id => [id, []]));
  const rest = [];
  for (const it of items) {
    const id = collectionOf(it);
    if (buckets.has(id)) buckets.get(id).push(it); else rest.push(it);
  }
  const groups = order.filter(id => buckets.get(id).length).map(id => ({ id, items: buckets.get(id) }));
  if (rest.length) groups.push({ id: null, items: rest });
  return groups;
}

/**
 * The dataset with only collections that have something to show (events, journeys, or the hymns and
 * 「성도들」 chapters of that era). Empty collections get no chip, list group or ruler row until data arrives.
 */
export function withContent(ds) {
  const used = new Set([...(ds.events || []), ...(ds.journeys || [])].map(x => x.collection));
  if ((ds.saints || []).length) used.add(SAINTS_ERA);
  const eventById = new Map((ds.events || []).map(e => [e.id, e]));
  for (const h of ds.hymns || []) for (const l of h.places || []) used.add(hymnLinkEra({ eventById }, l));
  return { ...ds, collections: ds.collections.filter(c => used.has(c.id)) };
}
