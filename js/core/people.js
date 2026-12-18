// F3 person view, model side: data/people.json (the key people of the four collections, each tagged with the
// events that are about them, in time order; tests/people.test.mjs keeps it honest) read for the person card,
// its marks on the map, the 「인물」 search results and the names a reader can tap in an event's text.
// Pure, no DOM, no fetch: js/main.js loads the file (js/core/load.js createDocLoader) after the first frame,
// or at once for a #person= link or the search.
import { wordAt } from './kings.js';
import { formatSteps } from './journey.js';
import { isSchematicPlace } from './schematic.js';

export const PEOPLE_FILE = 'data/people.json';
const HANGUL = /[가-힣]/;

/** The card's and the search's name: 「요한 (세베대의 아들)」 for a name two people share. */
export const displayName = (p) => (p.qualifierKo ? `${p.nameKo} (${p.qualifierKo})` : p.nameKo);

/** Every word the person goes by in the text: the name, the aliases and the bare names shared with others. */
export const wordsOf = (p) => [...new Set([p.nameKo, ...(p.aliases || []), ...(p.sharedAliases || [])])].filter(Boolean);

const indexes = new WeakMap();
/**
 * {list, byId, byEvent} of the loaded file (memoised per file): `byEvent` maps an event id to the people tagged
 * with it, in the file's order. An empty index for a file not loaded (null).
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
 * start together the longer wins (「조셉 스미스 일세」 over 「조셉 스미스」).
 */
export function nameRuns(text, eventId, idx) {
  const s = String(text || '');
  const people = (idx && idx.byEvent.get(eventId)) || [];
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

/** The person's events in their order: [{n, event, place, view}] (ids the data does not have are skipped). */
export function personStops(person, index, sch) {
  if (!person) return [];
  const out = [];
  for (const id of person.eventIds || []) {
    const event = index.eventById.get(id);
    if (!event) continue;
    const place = event.placeId ? index.placeById.get(event.placeId) || null : null;
    out.push({ n: out.length, event, place, view: eventView(event, place, sch) });
  }
  return out;
}

/** The view step `step` is shown in ('map' | 'schematic'), or null when that event has no place to show. */
export function stepView(stops, step) {
  const s = stops[step];
  return s && s.view !== 'none' ? s.view : null;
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
 * People whose name, English name or other names (not the qualifier) hold `q` (lower-cased and trimmed, as core/search.js passes
 * it), best first: a name that is the query, then one that starts with it, then the rest (file order within).
 * Never filtered by the eras or the ruler: the person view shows all of a person's events.
 */
export function matchPeople(list, q, has) {
  if (!Array.isArray(list) || !q) return [];
  // the qualifier is not a name: 「니파이」 does not find 리하이 (니파이의 아버지)
  const words = (p) => [p.nameEn, ...wordsOf(p)].map(w => String(w || '').toLowerCase());
  const scored = [];
  list.forEach((p, i) => {
    const ws = words(p);
    if (!ws.some(w => has(w, q))) return;
    const k = ws.includes(q) ? 0 : ws.some(w => w.startsWith(q)) ? 1 : 2;
    scored.push({ p, k, i });
  });
  return scored.sort((a, b) => a.k - b.k || a.i - b.i).map(x => x.p);
}

/**
 * The store rule for the filters in person mode (core/surface.js): opening a person sets the eras and the year
 * range aside (every era on, no range) and keeps them in `personFilters`; closing it puts them back. A filter
 * the reader changes while a person is open applies at once and is what stays when the person closes.
 * `next` is the state after the patch, `allIds` every collection id. Returns the extra patch, or null.
 */
export function personFilterPatch(next, patch, allIds) {
  if (next.selectedPersonId && !next.personFilters) {
    return {
      personFilters: Object.freeze({ collections: Object.freeze([...next.collections]), yearRange: next.yearRange || null }),
      ...(allIds ? { collections: new Set(allIds) } : {}),
      yearRange: null,
    };
  }
  if (next.selectedPersonId && ('collections' in patch || 'yearRange' in patch) && !('personFilters' in patch)) {
    return { personFilters: Object.freeze({ collections: Object.freeze([...next.collections]), yearRange: next.yearRange || null }) };
  }
  if (!next.selectedPersonId && next.personFilters) {
    return { collections: new Set(next.personFilters.collections), yearRange: next.personFilters.yearRange, personFilters: null };
  }
  return null;
}
