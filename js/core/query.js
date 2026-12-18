// Pure filtering/index helpers (no DOM).
//
// Task 54: the collections are the four eras only. A hymn and a 「성도들」 chapter are information attached
// to the cards of their era, not collections of their own:
// - a hymn's link to a place (`places[]`) may name the event it belongs to (`eventId`); the link then shows
//   inside that event on the place card and has the event's era and years. A link with no event has its
//   own `era` (교회 역사 when unset: where a hymn was written or sung) and `year` ([start, end]).
// - a 「성도들」 chapter is 교회 역사. It shows inside the events whose own sources cite it (`eventIds`), and on
//   the cards of its places (`placeIds`).
import { normalizeQuery, refMatches } from './aliases.js';
import { SAINTS_ERA } from './collections.js';
import { isOldTemple } from './temples.js';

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
  for (const j of ds.journeys) {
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
  for (const list of [...eventsByPlace.values(), ...relatedEventsByPlace.values()]) list.sort((a, b) => (a.year ? a.year[0] : Infinity) - (b.year ? b.year[0] : Infinity) || 0);
  return {
    placeById,
    eventById,
    eventsByPlace,
    relatedEventsByPlace,
    journeyById: new Map(ds.journeys.map(j => [j.id, j])),
    journeysByPlace,
    hymnById: new Map((ds.hymns || []).map(h => [h.id, h])),
    saintsById: new Map((ds.saints || []).map(s => [s.id, s])),
    hymnsByPlace,
    saintsByPlace,
    hymnsByEvent,
    saintsByEvent,
  };
}

/** The era of one of a hymn's place links: its event's collection, else its own `era`, else 교회 역사. */
export function hymnLinkEra(index, link) {
  const e = link && link.eventId ? index.eventById.get(link.eventId) : null;
  return e ? e.collection : (link && link.era) || 'history';
}

function overlaps(year, range) {
  if (!range || !year) return true;
  return year[0] <= range[1] && year[1] >= range[0];
}

const passes = (collection, year, state) =>
  state.collections.has(collection) && overlaps(year, state.yearRange);

/**
 * A hymn's place link passes the filters: its era is on and its years (its event's, or its own) are in the era
 * chosen. A link with no event and no year stays out while a year range is chosen: it must not show up in
 * every era.
 */
export function hymnLinkPasses(index, link, state) {
  const e = link.eventId ? index.eventById.get(link.eventId) : null;
  if (e) return passes(e.collection, e.year, state); // as its event shows
  if (!link.year && state.yearRange) return false;
  return passes(hymnLinkEra(index, link), link.year, state);
}

/** A 「성도들」 chapter passes the filters: 교회 역사 is on and its years are in the era chosen. */
export const saintsPasses = (c, state) => passes(SAINTS_ERA, c.year, state);

/** The first of `h`'s links to `placeId` that passes the filters (null: none). */
export function hymnLinkAt(index, h, placeId, state) {
  return (h.places || []).find(l => l.placeId === placeId && hymnLinkPasses(index, l, state)) || null;
}

/**
 * Events pinned elsewhere that name `placeId` as a related place (relatedPlaceIds), passing the filters.
 * They are shown on its card only: they do not list the place on the map or count as its items.
 */
export function relatedEventsAt(index, placeId, state) {
  return ((index.relatedEventsByPlace && index.relatedEventsByPlace.get(placeId)) || []).filter(e => passes(e.collection, e.year, state));
}

/** The places an event names as related (relatedPlaceIds), in data order; unknown ids are skipped. */
export function relatedPlacesOf(index, event) {
  return ((event && event.relatedPlaceIds) || []).map(id => index.placeById.get(id)).filter(Boolean);
}

export function placeItems(index, placeId, state) {
  const get = (map) => map.get(placeId) || [];
  return {
    events: get(index.eventsByPlace).filter(e => passes(e.collection, e.year, state)),
    journeys: get(index.journeysByPlace).filter(j => passes(j.collection, j.year, state)),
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

function matchesQuery(place, items, query, q = normalizeQuery(query)) {
  if (!q) return true;
  const m = place.modern || {};
  const hay = [place.nameKo, place.nameEn, m.nameKo, m.nameEn, m.note,
    ...items.events.flatMap(e => [e.title, ...(e.refs || [])]),
    // 「성도들」 chapters set here: "1권 14장 시현과 악몽들" matches by title or by volume/chapter.
    ...items.saints.map(c => `${c.volume}권 ${c.chapter}장 ${c.titleKo}`),
    // Hymns linked here: Korean or English title, or the hymn number ("16장", "1009번").
    ...items.hymns.flatMap(h => [h.titleKo, h.titleEn, ...hymnNumberKeys(h)])];
  return hay.some(s => typeof s === 'string' && includesAtBoundary(s.toLowerCase(), q))
    // a book or volume by name ("아브라함서", "값진 진주") through the events' refs
    || items.events.some(e => (e.refs || []).some(r => refMatches(r, query)));
}

/** `s` contains `q`; a query that starts with a digit must not start mid-number ("16장" is not in "116장"). */
export function includesAtBoundary(s, q) {
  if (!/^\d/.test(q)) return s.includes(q);
  for (let i = s.indexOf(q); i !== -1; i = s.indexOf(q, i + 1)) {
    if (i === 0 || !/\d/.test(s[i - 1])) return true;
  }
  return false;
}

export function visiblePlaces(index, ds, state) {
  const query = state.query || '';
  const q = normalizeQuery(query); // once, not per place (review optimization 3a)
  // the map, the list and the counts ask for the same filters on one change: worked out once per filter key
  const key = `${[...state.collections].sort().join(',')}|${state.yearRange ? state.yearRange.join(',') : ''}|${query}`;
  let memo = visibleMemo.get(index);
  if (!memo || memo.ds !== ds) visibleMemo.set(index, memo = { ds, entries: new Map() });
  const hit = memo.entries.get(key);
  if (hit) return hit;
  const mapped = [];
  const unmapped = [];
  for (const place of ds.places) {
    const items = placeItems(index, place.id, state);
    if (!linkedCount(items) && !listedOnItsOwn(index, place, state)) continue;
    if (q && !matchesQuery(place, items, query, q)) continue;
    (place.coord ? mapped : unmapped).push(place);
  }
  const out = Object.freeze({ mapped: Object.freeze(mapped), unmapped: Object.freeze(unmapped) });
  memo.entries.set(key, out);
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
 * filters and the search query (title or a ref). Listed with the 위치 미상 places, never drawn on the map.
 */
export function unplacedEvents(ds, state) {
  const q = normalizeQuery(state.query || '');
  return ds.events.filter(e => e.placeId === null && passes(e.collection, e.year, state)
    && (!q || [e.title, ...(e.refs || [])].some(s => typeof s === 'string' && includesAtBoundary(s.toLowerCase(), q))
      || (e.refs || []).some(r => refMatches(r, q))));
}

/** Journeys linked by `related`, in either direction (a journey lists the other, or the other lists it). */
export function relatedJourneys(j, journeys) {
  const ids = new Set(j.related || []);
  return journeys.filter(o => o !== j && (ids.has(o.id) || (o.related || []).includes(j.id)));
}

/** Journeys passing the collection + era filters and the search query (title, summary, a stop's note or place names). */
export function visibleJourneys(index, ds, state) {
  const q = normalizeQuery(state.query);
  return ds.journeys.filter(j => {
    if (!passes(j.collection, j.year, state)) return false;
    if (!q) return true;
    const names = j.stops.flatMap(s => {
      const p = index.placeById.get(s.placeId);
      return [s.note, ...(p ? [p.nameKo, p.nameEn, p.modern && p.modern.nameKo] : [])];
    });
    return [j.title, j.summary, ...names].some(t => typeof t === 'string' && t.toLowerCase().includes(q));
  });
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
