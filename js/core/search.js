// Search results across kinds (장소, 여정, 사건, 「성도들」, 찬송가) for the search box: one ordered list with a
// type badge per row, opened with ↑↓ and Enter. Pure, no DOM. Respects the scripture and era filters.
// A hymn or 「성도들」 chapter is information on a card (Task 54): its row opens the card that holds it
// (`placeId`), scrolled to it (`focus`), and carries that card's era colour.
import { placeItems, includesAtBoundary, hymnNumberLabel, hymnNumberKeys, listedOnItsOwn, linkedCount, placeCollection, hymnHost, saintsHost } from './query.js';
import { formatYear } from './commons.js';
import { normalizeQuery, refMatches } from './aliases.js';
import { scriptureUrl } from './refs.js';
import { matchTemples, dedicationLabel } from './temples.js';
import { matchPeople, displayName } from './people.js';

export const RESULT_TYPES = ['place', 'person', 'journey', 'event', 'saints', 'hymn', 'temple'];
export const TYPE_KO = { place: '장소', person: '인물', journey: '여정', event: '사건', saints: '「성도들」', hymn: '찬송가', temple: '성전' };

const HYMN_NUMBER = /^\d+(장|번)$/;
const inRange = (year, range) => !range || !year || (year[0] <= range[1] && year[1] >= range[0]);
const has = (s, q) => typeof s === 'string' && includesAtBoundary(s.toLowerCase(), q);
/** 0 when the title starts with the query (or a word in it does), 1 otherwise: prefix matches first. */
const rank = (title, q) => (String(title).toLowerCase().startsWith(q) || String(title).toLowerCase().includes(` ${q}`) ? 0 : 1);

/**
 * Results for `state.query`: [{type, id, title, meta, collection, placeId?, journeyId?, templeId?, personId?, coord?, url?, focus?}],
 * places first (F3: only those named exactly as the query, then 「인물」 — data/people.json as `people` once
 * loaded, every person whatever the filters — then the other places), then journeys, events, 「성도들」 chapters, hymns (hymns before chapters for a bare "30장" /
 * "1009번") and temples (F4: `temples` is data/temples.json once loaded; every temple answers, whatever the
 * eras and the ruler show — picking one switches the 「성전」 layer on); within a type, titles that start with
 * the query first.
 */
export function searchResults(index, ds, state, { limit = 40, temples = null, people = null } = {}) {
  const q = normalizeQuery(state.query);
  if (!q) return [];
  const on = (c) => state.collections.has(c);
  const out = { place: [], person: [], journey: [], event: [], saints: [], hymn: [], temple: [] };
  const exactPlace = new Set();
  // refs a journey carries: its own, its stops' and its stop events' (교성 103 finds 시온 진영)
  const eventById = new Map(ds.events.map(e => [e.id, e]));
  const journeyRefs = (j) => [...(j.refs || []), ...j.stops.flatMap(s => [...(s.refs || []), ...((eventById.get(s.eventId) || {}).refs || [])])];

  // a place the 장소 list shows under these filters
  const shown = (id) => { const t = index.placeById.get(id); if (!t) return false; const it = placeItems(index, id, state); return linkedCount(it) > 0 || listedOnItsOwn(index, t, state); };
  for (const p of ds.places) {
    const m = p.modern || {};
    // another name scripture gives it (altNames): the row says which, "가다라 → 거라사인의 땅" — when the query is
    // that name exactly (살렘 also sits inside 예루살렘), or when the place's own names do not match
    const named = [p.nameKo, p.nameEn, m.nameKo, m.nameEn].some(s => has(s, q));
    const alts = p.altNames || [];
    const alt = alts.find(a => a.name.toLowerCase() === q) || (named ? null : alts.find(a => has(a.name, q)));
    if (!alt && !named) continue;
    const items = placeItems(index, p.id, state);
    const own = listedOnItsOwn(index, p, state);
    const linked = items.events.length + items.journeys.length + items.hymns.length + items.saints.length;
    // a place reached only by 함께 보기 (it shares its point with the place it names) is found by its own
    // name too, under that place's collection (Task 47 review m-1)
    const via = !linked && !own ? (p.seeAlso || []).find(id => shown(id)) : null;
    if (!linked && !own && !via) continue;
    const first = items.events[0] || items.journeys[0];
    if ([p.nameKo, p.nameEn, m.nameKo, m.nameEn, alt && alt.name].some(s => typeof s === 'string' && s.toLowerCase() === q)) exactPlace.add(p.id);
    out.place.push({
      type: 'place', id: p.id, placeId: p.id, title: alt ? `${alt.name}${alt.kind === 'nearby' ? ' (근처)' : ''} → ${p.nameKo}` : p.nameKo,
      meta: [p.nameEn, m.nameKo ? `오늘날 ${m.nameKo}` : null].filter(Boolean).join(' · '),
      collection: first ? first.collection : linked ? placeCollection(index, p.id, state) : via ? placeCollection(index, via, state) : p.collection,
    });
  }
  for (const j of ds.journeys) {
    if (!on(j.collection) || !inRange(j.year, state.yearRange)) continue;
    if (!has(j.title, q) && !journeyRefs(j).some(r => refMatches(r, q))) continue;
    out.journey.push({ type: 'journey', id: j.id, journeyId: j.id, title: j.title, meta: [formatYear(j.year, j.circa), `${j.stops.length}곳`].filter(Boolean).join(' · '), collection: j.collection });
  }
  for (const e of ds.events) {
    if (!on(e.collection) || !inRange(e.year, state.yearRange)) continue;
    if (!has(e.title, q) && !(e.refs || []).some(r => refMatches(r, q))) continue;
    const place = index.placeById.get(e.placeId);
    // an event with no recorded place opens its first ref in 복음 자료실 (like a chapter tied to no place)
    out.event.push({
      type: 'event', id: e.id, placeId: e.placeId || null, title: e.title,
      meta: [(e.refs || []).join('; '), place ? place.nameKo : e.placeId === null ? '장소 기록 없음' : null].filter(Boolean).join(' · '), collection: e.collection,
      ...(e.placeId === null ? { url: scriptureUrl((e.refs || [])[0]) } : {}),
    });
  }
  // the card a chapter or hymn opens on, by name for the row (null: no card; the row opens 복음 자료실)
  const where = (host) => {
    if (!host) return null;
    const e = host.eventId ? index.eventById.get(host.eventId) : null;
    const p = index.placeById.get(host.placeId);
    return [p && p.nameKo, e && e.title].filter(Boolean).join(' · ');
  };
  for (const c of ds.saints || []) {
    const label = `${c.volume}권 ${c.chapter}장`;
    if (!(has(c.titleKo, q) || has(`${label} ${c.titleKo}`, q))) continue;
    const host = saintsHost(index, c, state);
    // a chapter tied to no place (or to none the filters show) still answers while 교회 역사 is on
    if (!host && !(on('history') && inRange(c.year, state.yearRange))) continue;
    out.saints.push({
      type: 'saints', id: c.id, placeId: host ? host.placeId : null, url: c.url || null, title: c.titleKo,
      meta: [label, where(host)].filter(Boolean).join(' · '), collection: 'history', ...(host ? { focus: { kind: 'saints', id: c.id } } : {}),
    });
  }
  for (const h of ds.hymns || []) {
    if (![h.titleKo, h.titleEn, ...hymnNumberKeys(h)].some(s => has(s, q))) continue;
    const host = hymnHost(index, h, state);
    if (!host) continue;
    out.hymn.push({
      type: 'hymn', id: h.id, placeId: host.placeId, url: h.url || null, title: h.titleKo,
      meta: [hymnNumberLabel(h), h.titleEn, where(host)].filter(Boolean).join(' · '), collection: host.era, focus: { kind: 'hymn', id: h.id },
    });
  }
  const colName = new Map((ds.collections || []).map(c => [c.id, c.nameKo]));
  for (const p of matchPeople(people, q, has)) {
    out.person.push({
      type: 'person', id: p.id, personId: p.id, title: displayName(p),
      meta: [p.nameEn, p.collections.map(c => colName.get(c) || c).join('·'), `사건 ${p.eventIds.length}`].filter(Boolean).join(' · '),
      collection: p.collections[0],
    });
  }
  for (const t of matchTemples(temples, q, has)) {
    out.temple.push({
      type: 'temple', id: t.id, templeId: t.id, coord: t.coord, title: t.nameKo,
      meta: [t.locationKo, dedicationLabel(t.dedicated.date) ? `${dedicationLabel(t.dedicated.date)} 헌납` : null].filter(Boolean).join(' · '),
      collection: 'history',
    });
  }
  const ranked = (t) => out[t].map((r, i) => ({ r, k: rank(r.title, q), i })).sort((a, b) => a.k - b.k || a.i - b.i).map(x => x.r);
  const list = [];
  // "30장" / "1009번" is a hymn number first: hymns before the 「성도들」 "N권 30장" chapters
  const types = HYMN_NUMBER.test(q) ? RESULT_TYPES.filter(t => t !== 'saints').concat('saints') : RESULT_TYPES;
  // the groups in order: a place named exactly as the query leads, then the people (already best first:
  // core/people.js matchPeople), then the other places; each group keeps its own ranking
  const places = ranked('place');
  const byType = new Map(types.filter(t => t !== 'temple').flatMap(t => (t === 'place' ? [] : t === 'person'
    ? [['place=', places.filter(r => exactPlace.has(r.id))], ['person', out.person], ['place', places.filter(r => !exactPlace.has(r.id))]]
    : [[t, ranked(t)]])));
  for (const rows of byType.values()) list.push(...rows);
  const temples_ = ranked('temple');
  // F4: a search that asks for temples (「성전」, "temple") lists them first; any other keeps a few temple
  // rows (TEMPLE_QUOTA) however many other results there are, so the cut at `limit` never drops them all
  if (TEMPLE_QUERY.test(q)) {
    // temples lead; the last OTHER_QUOTA slots stay with the other kinds (the Kirtland Temple, the Nauvoo
    // temple's events), shared out a row at a time over the kinds that have answers so a long list of places
    // cannot crowd out the events, then shown in the usual order (places, journeys, events, …), each ranked
    const room = Math.min(list.length, Math.max(OTHER_QUOTA, limit - temples_.length));
    const take = new Map([...byType.keys()].map(t => [t, 0]));
    for (let left = room; left > 0;) {
      let moved = false;
      for (const [t, rows] of byType) if (left > 0 && take.get(t) < rows.length) { take.set(t, take.get(t) + 1); left--; moved = true; }
      if (!moved) break;
    }
    const others = [...byType].flatMap(([t, rows]) => rows.slice(0, take.get(t)));
    return [...temples_.slice(0, limit - others.length), ...others];
  }
  const keep = Math.min(TEMPLE_QUOTA, temples_.length, limit);
  const head = list.slice(0, limit - keep);
  return [...head, ...temples_.slice(0, limit - head.length)];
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
