// F3 person view, model side: data/people.json (every person once — the key people of the four collections, the
// Presidents of the Church and the women — each tagged with the events that are about them (put in time order by chrono.js);
// tests/people.test.mjs keeps it honest; data/prophets.json and data/women.json point at them) read for the person card,
// its marks on the map, the 「인물」 search results and the names a reader can tap in an event's text.
// Pure, no DOM, no fetch: the people are in data/core.json from the first frame; their text (summary, story,
// sources) is filled in when js/main.js loads data/people.json (js/core/lazy.js).
import { wordAt } from './kings.js';
import { compareEvents } from './chrono.js';
import { textLevel, wordsMatch } from './match.js';
import { formatSteps, mergeBadges } from './journey.js';
import { isSchematicPlace } from './schematic.js';

export const PEOPLE_FILE = 'data/people.json';
const HANGUL = /[가-힣]/;

/** The card's and the search's name: 「요한 (세베대의 아들)」 for a name two people share. */
export const displayName = (p) => (p.qualifierKo ? `${p.nameKo} (${p.qualifierKo})` : p.nameKo);

/** Every word the person goes by in the text: the name, the aliases and the bare names shared with others. */
export const wordsOf = (p) => [...new Set([p.nameKo, ...(p.aliases || []), ...(p.sharedAliases || [])])].filter(Boolean);

/**
 * Errors in data/people.json against the rest of the dataset: unique ids, a name, an era, a summary or a story,
 * events and journeys that exist, and sources. (tests/people.test.mjs checks the rest: time order, aliases.)
 */
export function personErrors(people, { eventIds, journeyIds }) {
  if (people === undefined) return [];
  if (!Array.isArray(people)) return ['invalid people'];
  const errs = [];
  const seen = new Set();
  const str = v => typeof v === 'string' && v.trim() !== '';
  for (const p of people) {
    const id = p && p.id;
    if (!p || typeof p !== 'object' || !str(id)) { errs.push('invalid person entry'); continue; }
    if (seen.has(id)) errs.push(`duplicate person: ${id}`);
    seen.add(id);
    if (!str(p.nameKo) || !str(p.nameEn)) errs.push(`invalid name: ${id}`);
    if (!Array.isArray(p.collections) || !p.collections.length) errs.push(`no collections: ${id}`);
    if (!str(p.summary) && !str(p.story)) errs.push(`no summary or story: ${id}`);
    if (!Array.isArray(p.eventIds)) errs.push(`invalid eventIds: ${id}`);
    for (const e of Array.isArray(p.eventIds) ? p.eventIds : []) if (!eventIds.has(e)) errs.push(`unknown event: ${e} in ${id}`);
    if (p.journeyIds !== undefined) {
      if (!Array.isArray(p.journeyIds)) errs.push(`invalid journeyIds: ${id}`);
      else for (const j of p.journeyIds) if (!journeyIds.has(j)) errs.push(`unknown journey: ${j} in ${id}`);
    }
    if (!Array.isArray(p.sources) || !p.sources.length || p.sources.some(s => !s || !str(s.label) || typeof s.url !== 'string' || !/^https:\/\//.test(s.url))) {
      errs.push(`no sources: ${id}`);
    }
  }
  return errs;
}

/** The summary's first sentence (cut at a full stop followed by a space or the end), for a list row's one line. */
export function summaryLine(text) {
  const s = String(text || '');
  const m = s.match(/^.*?\.(?=\s|$)/);
  return m ? m[0] : s;
}

/** Compares two people by their earliest events (core/chrono.js); one with no event comes last. */
export function comparePeople(index) {
  const memo = new Map();
  const first = (p) => {
    if (!memo.has(p)) memo.set(p, (p.eventIds || []).map(id => index.eventById.get(id)).filter(Boolean).sort(compareEvents)[0] || null);
    return memo.get(p);
  };
  return (a, b) => {
    const [ea, eb] = [first(a), first(b)];
    return ea && eb ? compareEvents(ea, eb) : (ea ? 0 : 1) - (eb ? 0 : 1);
  };
}

/**
 * The 인물 tab's groups, [{id, items}]: each person once, under the first collection of `order` that is theirs
 * and selected (`collections`); one with none selected is left out. Groups in `order`, empty ones dropped;
 * within one by `compare` (comparePeople: their first events), ties in roster order.
 */
export function peopleRows(list, collections, order, compare = () => 0) {
  const groups = new Map(order.map(id => [id, []]));
  for (const p of list || []) {
    const id = order.find(c => collections.has(c) && (p.collections || []).includes(c));
    if (id) groups.get(id).push(p);
  }
  return order.filter(id => groups.get(id).length).map(id => ({ id, items: groups.get(id).sort(compare) }));
}

const indexes = new WeakMap();
/**
 * {list, byId, byEvent} of the people (memoised per list): `byEvent` maps an event id to the people tagged
 * with it, in the file's order. An empty index for no list (null).
 */
export function peopleIndex(list) {
  if (!Array.isArray(list)) return { list: [], byId: new Map(), byEvent: new Map() };
  let idx = indexes.get(list);
  if (!idx) {
    const byEvent = new Map();
    for (const p of list) for (const id of p.eventIds || []) byEvent.set(id, [...(byEvent.get(id) || []), p]);
    idx = Object.freeze({ list, byId: new Map(list.map(p => [p.id, p])), byEvent });
    indexes.set(list, idx);
  }
  return idx;
}

/**
 * `text` cut into runs, [{text, personId?}]: the names of the people tagged with `eventId` (and only theirs,
 * so a bare 「요한」 in an event about the apostle never points at the Baptist), each marked once, where the
 * text first names them. A name stands as a word (core/kings.js wordAt: 「니파이인」 is not 니파이); a bare name
 * two people share is not one when another word follows it (「조셉 나이트」, 「니파이 백성」); where two names
 * start together the longer wins (「조셉 스미스 일세」 over 「조셉 스미스」). `exclude`: a person never marked (the
 * one whose card it is: their own name is no link to where the reader already is).
 */
export function nameRuns(text, eventId, idx, { exclude = null } = {}) {
  const s = String(text || '');
  const people = ((idx && idx.byEvent.get(eventId)) || []).filter(p => p.id !== exclude);
  if (!s || !people.length) return s ? [{ text: s }] : [];
  const hits = [];
  for (const p of people) {
    const bare = new Set(p.sharedAliases || []);
    for (const w of wordsOf(p)) {
      for (let i = s.indexOf(w); i !== -1; i = s.indexOf(w, i + 1)) {
        if (!wordAt(s, i, w.length)) continue;
        // a bare name others share, followed by another word, is someone else's longer name or a people's
        // name: 「조셉 나이트 일세」, 「니파이 백성」
        if (bare.has(w) && s[i + w.length] === ' ' && HANGUL.test(s[i + w.length + 1] || '')) continue;
        hits.push({ at: i, end: i + w.length, id: p.id });
      }
    }
  }
  hits.sort((a, b) => a.at - b.at || (b.end - b.at) - (a.end - a.at));
  const kept = [];
  const seen = new Set();
  let reach = 0;
  for (const h of hits) {
    if (h.at < reach) continue; // inside a name already taken
    reach = h.end;
    // the person is marked once, at the first mention; a name two of them share goes to one not yet marked
    // (「앨마의 아들 앨마」: the father, then the son)
    const pick = hits.find(x => x.at === h.at && x.end === h.end && !seen.has(x.id));
    if (!pick) continue;
    seen.add(pick.id);
    kept.push(pick);
  }
  const out = [];
  let at = 0;
  for (const h of kept) {
    if (h.at > at) out.push({ text: s.slice(at, h.at) });
    out.push({ text: s.slice(h.at, h.end), personId: h.id });
    at = h.end;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}

/**
 * Where an event of a person is shown: 'schematic' for a Book of Mormon event on the schematic (a New World
 * place has no real coordinate and is never drawn at one), 'map' for a place with a coordinate (the Old World
 * stops of Lehi's family among them, as the app's Lehi journey draws them), else 'none' (no place recorded, or
 * one whose site is unknown).
 */
export function eventView(event, place, sch) {
  if (!event || !event.placeId) return 'none';
  if (isSchematicPlace(sch, event.placeId) && (event.collection === 'bom' || !(place && place.coord))) return 'schematic';
  return place && Array.isArray(place.coord) ? 'map' : 'none';
}

/**
 * The person's events in time order (core/chrono.js; `eventIds` settles only what that leaves equal):
 * [{n, event, place, view}] (ids the data does not have are skipped).
 */
export function personStops(person, index, sch) {
  if (!person) return [];
  const out = [];
  for (const event of (person.eventIds || []).map(id => index.eventById.get(id)).filter(Boolean).sort(compareEvents)) {
    const place = event.placeId ? index.placeById.get(event.placeId) || null : null;
    out.push({ n: out.length, event, place, view: eventView(event, place, sch) });
  }
  return out;
}

/**
 * The view step `step` is shown in: 'map' | 'schematic'. An event with no place to show takes the view of the next
 * event that has one (else of the last one before it), so stepping through it does not jump the view; a person
 * with no event to show at all (아담, 이노스, …) takes the view of their era: the schematic for a Book of Mormon
 * person (`person.collections` only 'bom'), else the world map. null with no person and no event to show.
 */
export function stepView(stops, step, person = null) {
  const shown = (s) => s && s.view !== 'none';
  if (shown(stops[step])) return stops[step].view;
  for (let i = step + 1; i < stops.length; i++) if (shown(stops[i])) return stops[i].view;
  for (let i = Math.min(step, stops.length) - 1; i >= 0; i--) if (shown(stops[i])) return stops[i].view;
  if (!person) return null;
  return (person.collections || []).length && person.collections.every(c => c === 'bom') ? 'schematic' : 'map';
}

/** Whether the person has any event to show on the map or the schematic. */
export const hasShownEvent = (stops) => stops.some(s => s.view !== 'none');

/** The first of the person's events at place `placeId` (a #person=…&place=… link), or -1. */
export function stepForPlace(stops, placeId) {
  return placeId ? stops.findIndex(s => s.place && s.place.id === placeId) : -1;
}

/** A badge's number: 「3」, 「2·5」, 「4–6」; a long run is cut after two parts (「1·4 외」). */
export function marksLabel(steps) {
  const parts = formatSteps(steps).split('·');
  return parts.length > 3 ? `${parts.slice(0, 2).join('·')} 외` : parts.join('·');
}

/**
 * The person's events on the world map, one numbered badge per place (several events at one place share it):
 * [{coord, placeId, name, label, steps, state}], state 'cur' for the badge holding `step`, else 'all'. Events
 * shown on the schematic or with no place are not drawn here.
 */
export function personMarks(stops, step) {
  const byPlace = new Map();
  for (const s of stops) {
    if (s.view !== 'map') continue;
    const m = byPlace.get(s.place.id) || { coord: s.place.coord, placeId: s.place.id, name: s.place.nameKo, steps: [] };
    m.steps.push(s.n);
    byPlace.set(s.place.id, m);
  }
  return [...byPlace.values()].map(m => ({ ...m, label: marksLabel(m.steps), state: m.steps.includes(step) ? 'cur' : 'all' }));
}

/**
 * What the map keeps while a person is open, as a journey keeps its stops (js/map/places.js setPlaceFocus): the
 * places of their events on the world map, all in full (a life is not a route: nothing is "still to come"); the
 * other places are hidden. null when none of their events is on the world map (the map is left as it is).
 */
export function personFocus(stops) {
  const full = [...new Set(stops.filter(s => s.view === 'map').map(s => s.place.id))];
  return full.length ? { full, half: [] } : null;
}

/**
 * The marks as they would sit on screen (`screen`: personMarks entries with their projected `x`, `y` in px)
 * with those that would overlap combined into one badge, as a journey's stop badges are (core/journey.js
 * mergeBadges, review M3): the badge holding the event shown stays the one in front and keeps its place; a
 * combined badge lists every step it holds (a tap steps through them), is labelled as personMarks labels and
 * keeps its lead's place name. `title` is what is written beside it: the event's own place by the ringed badge, by the
 * others also how many places they stand for (「예루살렘 외 2곳」).
 */
export function mergeMarks(screen) {
  const nameOf = new Map(screen.map(m => [m.placeId, m.name]));
  return mergeBadges(screen.map(m => ({ ...m, role: 'mid' })), { labelOf: marksLabel }) // as wide as it is drawn
    .map(({ x, y, role, members, name, ...m }) => {
      const own = nameOf.get(m.placeId);
      return { ...m, name: own, title: m.state === 'cur' ? own : name, label: marksLabel(m.steps) };
    });
}

/** The step a tap on a badge goes to: the next of its steps after the current one, else its first. */
export function stepFromMark(steps, current) {
  const sorted = [...steps].sort((a, b) => a - b);
  return sorted.find(n => n > current) ?? sorted[0];
}

/** 「사건 30 · 여정 2」: the person card's count line. */
export function countsLabel(stops, journeys) {
  return [`사건 ${stops.length}`, journeys.length ? `여정 ${journeys.length}` : null].filter(Boolean).join(' · ');
}

/** The note on the person card: the filters are set aside while it is open. */
export const PERSON_FILTER_NOTE = '인물 보기는 경전 선택과 연대 범위와 관계없이 이 인물의 사건을 모두 보여 줍니다. 닫으면 이전 선택으로 돌아갑니다.';

/**
 * People whose name, English name or other names answer the query `m` (core/match.js compileQuery), closest first: [{p, level}]
 * (file order within). The qualifier is not a name: 「니파이」 does not find 리하이 (니파이의 아버지).
 * Never filtered by the eras or the ruler: the person view shows all of a person's events.
 */
export function matchPeople(list, m) {
  if (!Array.isArray(list) || !m.key) return [];
  const words = (p) => [p.nameEn, ...wordsOf(p)];
  // several words in one name: 러셀 넬슨 is 러셀 엠 넬슨
  return list.map(p => ({ p, level: textLevel(words(p), m) ?? (words(p).some(w => wordsMatch([w], m)) ? 4 : null) }))
    .filter(x => x.level !== null).sort((a, b) => a.level - b.level);
}

/**
 * The state as the reader left it before opening a person: `state` with the filters the person view set aside
 * (`personFilters`) put back; `state` itself when no person is open. A link typed in over a person view that
 * closes it (an old #hymn= / #saints= / collections= link) works out its filters from these (review M1).
 */
export function outsidePerson(state) {
  const f = state.personFilters;
  return f ? { ...state, collections: new Set(f.collections), yearRange: f.yearRange } : state;
}

/**
 * The store rule for the filters in person mode (core/surface.js): opening a person sets the eras and the year
 * range aside (every era on, no range) and keeps them in `personFilters`; closing it always puts back exactly
 * those (the card says so: 「닫으면 이전 선택으로 돌아갑니다」) — a filter changed while the person is open
 * applies only while it is open.
 * `next` is the state after the patch, `allIds` every collection id. Returns the extra patch, or null.
 */
export function personFilterPatch(next, allIds) {
  if (next.selectedPersonId && !next.personFilters) {
    return {
      personFilters: Object.freeze({ collections: Object.freeze([...next.collections]), yearRange: next.yearRange || null }),
      ...(allIds ? { collections: new Set(allIds) } : {}),
      yearRange: null,
    };
  }
  if (!next.selectedPersonId && next.personFilters) {
    return { collections: new Set(next.personFilters.collections), yearRange: next.personFilters.yearRange, personFilters: null };
  }
  return null;
}

/**
 * The person's years and mapped places, shaped as core/temples.js journeyTemples takes a journey: with a person
 * open the 「성전」 layer keeps only the temples standing by their last event near one of their places (owner
 * 2026-12-20: the other places left, the temples stayed). `year` null when no event has a year: no temple.
 */
export function personTempleScope(stops) {
  // an event's year is a number or [from, to]
  const years = stops.flatMap(s => [].concat(s.event ? s.event.year : [])).filter(Number.isFinite);
  const coords = stops.filter(s => s.view === 'map' && s.place && s.place.coord).map(s => s.place.coord);
  return { year: years.length ? [Math.min(...years), Math.max(...years)] : null, coords };
}
