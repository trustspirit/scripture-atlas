// F3 person view: the model (core/people.js: the names marked in an event's text, a person's events and their
// marks, the 「인물」 search rows), the store rules (core/actions.js, core/surface.js: the person replaces a
// journey and the other way round, the view follows the event, the filters are set aside and come back), the
// #person= link both ways and the Back stack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from './helpers.mjs';
import { compareEvents } from '../js/core/chrono.js';
import { buildIndex } from '../js/core/query.js';
import {
  PEOPLE_FILE, peopleIndex, nameRuns, personStops, stepView, personMarks, personFocus, mergeMarks, marksLabel, stepFromMark, matchPeople, displayName,
  countsLabel, personFilterPatch, outsidePerson, eventView, PERSON_FILTER_NOTE, stepForPlace, hasShownEvent, personTempleScope,
} from '../js/core/people.js';
import { searchResults, TEMPLE_QUOTA } from '../js/core/search.js';
import * as A from '../js/core/actions.js';
import { surfacePatch } from '../js/core/surface.js';
import { createStore, initialState } from '../js/ui/state.js';
import { parseHash, hashFor, linkFilters } from '../js/core/hash.js';
import { stateFromHash } from '../js/ui/surface.js';
import { snapOf, depthOf, sameSnap, planHistory, clampBack, BASE_SNAP, closesStacked } from '../js/core/backstack.js';
import { layoutOf, tabOf, firstTab } from '../js/ui/layout.js';
import { isSchematicJourney, isSchematicPlace } from '../js/core/schematic.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const list = JSON.parse(readFileSync(new URL(`../${PEOPLE_FILE}`, import.meta.url), 'utf8'));
const ds = loadAllFromDisk(root);
const index = buildIndex(ds);
const sch = ds.schematics[0];
const idx = peopleIndex(list);
const ALL = ds.collections.map(c => c.id);
const marked = (eventId) => nameRuns(index.eventById.get(eventId).text, eventId, idx).filter(r => r.personId).map(r => [r.text, r.personId]);

// ---------- names in an event's text ----------

test('nameRuns: the tagged people only, each once at the first mention, the runs rebuild the text', () => {
  for (const e of ds.events) {
    const runs = nameRuns(e.text, e.id, idx);
    assert.equal(runs.map(r => r.text).join(''), e.text || '', e.id);
    const ids = runs.filter(r => r.personId).map(r => r.personId);
    assert.equal(new Set(ids).size, ids.length, `${e.id}: a person marked twice`);
    const tagged = new Set((idx.byEvent.get(e.id) || []).map(p => p.id));
    for (const id of ids) assert.ok(tagged.has(id), `${e.id}: ${id} is not tagged with it`);
  }
  // the Baptist and the Saviour, in the order the text names them
  assert.deepEqual(marked('baptism-of-jesus'), [['침례 요한', 'john-the-baptist'], ['예수 그리스도', 'jesus-christ']]);
  // a name of someone tagged with another event is plain text here: 「베드로」 is not tagged with the baptism
  assert.ok(!marked('baptism-of-jesus').some(([, id]) => id === 'peter'));
});

test('nameRuns: the longer name wins, a bare shared name before another word is someone else, a shared name goes to the one not yet marked', () => {
  // 「조셉 스미스 일세」 is the father, never the son's 「조셉 스미스」
  assert.deepEqual(marked('dc-section-4'), [['조셉 스미스 일세', 'joseph-smith-sr']]);
  // 「조셉 나이트 일세」 is not the Prophet
  assert.ok(!marked('dc-section-12').some(([, id]) => id === 'joseph-smith'));
  assert.ok(!marked('dc-section-23').some(([t, id]) => id === 'joseph-smith' && t === '조셉'));
  // 「앨마의 아들 앨마」: the father first, then the son
  const alma = marked('bom-alma-younger-converted').filter(([t]) => t === '앨마');
  assert.deepEqual(alma.map(([, id]) => id).sort(), ['alma-the-elder', 'alma-the-younger'].filter(id => idx.byEvent.get('bom-alma-younger-converted').some(p => p.id === id)).sort());
  // a name inside a longer word is not a name: 「니파이인」
  assert.deepEqual(nameRuns('니파이인들이 모였다', 'x', { byEvent: new Map([['x', [{ id: 'n', nameKo: '니파이', aliases: [] }]]]) }), [{ text: '니파이인들이 모였다' }]);
  // no text, no file: nothing marked
  assert.deepEqual(nameRuns('', 'x', idx), []);
  assert.deepEqual(nameRuns('모세가', 'x', null), [{ text: '모세가' }]);
});

// ---------- a person's events ----------

test('personStops: time order, the Book of Mormon New World events on the schematic, never at a coordinate', () => {
  for (const p of list) {
    const stops = personStops(p, index, sch);
    assert.deepEqual(stops.map(s => s.event.id).sort(), [...p.eventIds].sort(), p.id);
    stops.forEach((s, i) => {
      assert.equal(s.n, i);
      if (i) assert.ok(compareEvents(stops[i - 1].event, s.event) <= 0, `${p.id}: ${stops[i - 1].event.id} → ${s.event.id}`);
      if (s.view === 'map') assert.ok(Array.isArray(s.place.coord), `${p.id} ${s.event.id}`);
      if (s.view === 'schematic') assert.ok(isSchematicPlace(sch, s.place.id), `${p.id} ${s.event.id}`);
      if (s.event.collection === 'bom' && s.place && !s.place.coord) assert.notEqual(s.view, 'map');
    });
  }
  const alma = personStops(idx.byId.get('alma-the-younger'), index, sch);
  assert.ok(alma.length && alma.every(s => s.view !== 'map' || s.event.collection !== 'bom' || Array.isArray(s.place.coord)));
  assert.equal(stepView(alma, 0), alma.find(s => s.view !== 'none').view);
  assert.equal(eventView({ placeId: null }, null, sch), 'none');
  assert.equal(eventView({ placeId: 'zarahemla', collection: 'bom' }, index.placeById.get('zarahemla'), sch), 'schematic');
  assert.equal(eventView({ placeId: 'jerusalem', collection: 'nt' }, index.placeById.get('jerusalem'), sch), 'map');
});

test('personFocus: the places a person view keeps on the map (all in full), or null when it has none', () => {
  const moses = personStops(idx.byId.get('moses'), index, sch);
  const f = personFocus(moses);
  assert.deepEqual(f.full, [...new Set(moses.filter(s => s.view === 'map').map(s => s.place.id))]);
  assert.deepEqual(f.half, []);
  // a life is not a route: no place is half-tone, whichever event is shown
  assert.ok(f.full.includes('midian') && f.full.includes('mount-nebo'), f.full.join(' '));
  // no event on the world map (only the schematic, or none): nothing is hidden
  assert.equal(personFocus(personStops(idx.byId.get('alma-the-younger'), index, sch)), null);
  assert.equal(personFocus(personStops(idx.byId.get('eve'), index, sch)), null);
  assert.equal(personFocus([]), null);
});

test('personMarks: one badge per mapped place, the current one marked; labels and taps', () => {
  const moses = personStops(idx.byId.get('moses'), index, sch);
  const marks = personMarks(moses, 3);
  const mapped = moses.filter(s => s.view === 'map');
  assert.equal(marks.length, new Set(mapped.map(s => s.place.id)).size);
  assert.deepEqual(marks.flatMap(m => m.steps).sort((a, b) => a - b), mapped.map(s => s.n));
  assert.equal(marks.filter(m => m.state === 'cur').length, moses[3].view === 'map' ? 1 : 0);
  // schematic events are not drawn on the world map
  assert.ok(personMarks(personStops(idx.byId.get('alma-the-younger'), index, sch), 0).every(m => Array.isArray(m.coord)));
  assert.equal(marksLabel([2]), '3');
  assert.equal(marksLabel([1, 4]), '2·5');
  assert.equal(marksLabel([3, 4, 5]), '4–6');
  assert.equal(marksLabel([0, 3, 6, 9]), '1·4 외');
  assert.equal(stepFromMark([1, 4, 7], 4), 7);
  assert.equal(stepFromMark([1, 4, 7], 9), 1);
  assert.equal(countsLabel([1, 2, 3], []), '사건 3');
  assert.equal(countsLabel([1], [1, 2]), '사건 1 · 여정 2');
  assert.match(PERSON_FILTER_NOTE, /경전 선택과 연대 범위와 관계없이/);
});

test('mergeMarks: badges that would overlap on screen become one, the event shown in front (review M3)', () => {
  const at = (placeId, x, y, steps, state = 'all') => ({ coord: [x, y], placeId, name: placeId, steps, label: marksLabel(steps), state, x, y });
  const merged = mergeMarks([at('a', 100, 100, [0, 4]), at('b', 108, 104, [2], 'cur'), at('c', 300, 300, [5])]);
  assert.equal(merged.length, 2);
  const front = merged.find(m => m.state === 'cur');
  assert.deepEqual([front.placeId, front.steps, front.label, front.coord], ['b', [0, 2, 4], '1·3·5', [108, 104]]);
  assert.equal(front.name, 'b');
  assert.ok(!('x' in front) && !('members' in front));
  assert.deepEqual(merged.find(m => m.placeId === 'c').label, '6');
  // the name beside each: of the event shown, its own place; of the others, how many places the badge stands for
  assert.equal(front.title, 'b');
  const others = mergeMarks([at('a', 100, 100, [0]), at('b', 104, 100, [1]), at('c', 300, 300, [5], 'cur')]);
  assert.deepEqual(others.map(m => m.title), ['a 외 1곳', 'c']);
  // apart, nothing changes
  assert.equal(mergeMarks([at('a', 0, 0, [0]), at('b', 200, 0, [1])]).length, 2);
  // Jesus Christ's 67 events, all at one point (fully zoomed out): one badge holding every mapped step
  const jesus = personMarks(personStops(idx.byId.get('jesus-christ'), index, sch), 0);
  const one = mergeMarks(jesus.map(m => ({ ...m, x: 0, y: 0 })));
  assert.equal(one.length, 1);
  assert.equal(one[0].steps.length, jesus.flatMap(m => m.steps).length);
});

// ---------- search ----------

const S = (query, over = {}) => ({ ...initialState(ds), query, queryLive: true, ...over });
const kinds = (rows) => rows.map(r => r.type);

test('search: 「인물」 rows by name and other names, after a place named exactly so, before the other places and events', () => {
  const moses = searchResults(index, ds, S('모세'), { people: list });
  assert.equal(moses[0].type, 'person');
  assert.equal(moses[0].personId, 'moses');
  assert.equal(moses[0].title, '모세');
  // 「니파이」: the three Nephis first (not 리하이 「니파이의 아버지」: a qualifier is no name), then the places (a town
  // that is only today called so, 유타주 니파이, is not exactly the query: 2026-12-22), journeys and events
  const nephi = searchResults(index, ds, S('니파이'), { people: list });
  assert.equal(kinds(nephi).indexOf('person'), 0);
  assert.ok(nephi.some(r => r.id === 'nephi-ut'));
  assert.deepEqual(nephi.filter(r => r.type === 'person').map(r => r.title).sort(), ['니파이 (니파이의 아들)', '니파이 (리하이의 아들)', '니파이 (힐라맨의 아들)']);
  assert.ok(nephi.findIndex(r => r.id === 'land-of-nephi') > kinds(nephi).lastIndexOf('person'));
  const lastPerson = kinds(nephi).lastIndexOf('person');
  assert.ok(kinds(nephi).slice(lastPerson + 1).every(t => t !== 'person'));
  assert.ok(kinds(nephi).indexOf('event') === -1 || kinds(nephi).indexOf('event') > lastPerson);
  // an alias, a shared bare name (both people), an English name
  assert.equal(searchResults(index, ds, S('그리스도'), { people: list }).find(r => r.type === 'person').personId, 'jesus-christ');
  assert.deepEqual(searchResults(index, ds, S('요한'), { people: list }).filter(r => r.type === 'person').map(r => r.personId).sort(),
    ['john-son-of-zebedee', 'john-the-baptist']);
  assert.equal(searchResults(index, ds, S('brigham'), { people: list }).find(r => r.type === 'person').personId, 'brigham-young');
  // whatever the eras and the ruler: the person view shows all of a person's events
  const off = searchResults(index, ds, S('모세', { collections: new Set(['history']), yearRange: [1800, 1900] }), { people: list });
  assert.equal(off[0].personId, 'moses');
  // no file yet: no person rows, nothing else changes
  assert.deepEqual(kinds(searchResults(index, ds, S('니파이'))), kinds(nephi).filter(t => t !== 'person'));
});

test('search: the hymn-number and temple rules hold with people in the list', () => {
  const temples = JSON.parse(readFileSync(new URL('../data/temples.json', import.meta.url), 'utf8'));
  // "30장" is a hymn number first
  const hymn = searchResults(index, ds, S('30장'), { people: list, temples });
  const h = kinds(hymn);
  if (h.includes('hymn') && h.includes('saints')) assert.ok(h.indexOf('hymn') < h.indexOf('saints'));
  // 「성전」 lists the temples first and keeps rows for the other kinds
  const temple = searchResults(index, ds, S('성전'), { people: list, temples });
  assert.equal(temple[0].type, 'temple');
  assert.ok(temple.some(r => r.type === 'place') && temple.some(r => r.type === 'event'));
  // any other query keeps its temple rows at the end, and the people are never cut by the limit
  const young = searchResults(index, ds, S('영'), { people: list, temples });
  assert.ok(young.length <= 40);
  assert.ok(young.some(r => r.personId === 'brigham-young'));
  const tq = young.filter(r => r.type === 'temple').length;
  assert.ok(tq <= TEMPLE_QUOTA || young.every(r => r.type === 'temple'));
  assert.deepEqual(matchPeople(list, '', () => true), []);
  assert.equal(displayName(idx.byId.get('paul')), '바울');
  assert.equal(displayName(idx.byId.get('john-the-baptist')), '침례 요한');
});

// ---------- the store ----------

const ctx = {
  journeyView: (id) => { const j = index.journeyById.get(id); return j ? (isSchematicJourney(j) ? 'schematic' : 'map') : null; },
  placeKind: (id) => { const p = index.placeById.get(id); return !p ? 'none' : p.coord ? 'map' : isSchematicPlace(sch, id) ? 'schematic' : 'none'; },
  personView: (id, step) => stepView(personStops(idx.byId.get(id), index, sch), step, idx.byId.get(id)),
  collectionIds: ALL,
};
const app = (over = {}) => {
  const store = createStore({ ...initialState(ds), ...over }, { normalize: (n, p, prev) => surfacePatch(n, p, prev, ctx) });
  return { store, act: store.act, get: () => store.get() };
};

test('actions: a person from the search, a card, a link; stepping; closing', () => {
  const base = initialState(ds);
  const at = { selectedPersonId: 'moses', personStep: 0, selectedJourneyId: null, player: false, step: 0, selectedPlaceId: null, selectedTempleId: null, intro: false };
  assert.deepEqual(A.personFromSearch(base, 'moses'), { ...at, queryLive: false });
  assert.deepEqual(A.personFromCard(base, 'moses'), { ...at, stacked: 1 });
  assert.deepEqual(A.personFromCard({ ...base, selectedPlaceId: 'sinai' }, 'moses'), { ...at, stacked: 1 });
  assert.deepEqual(A.personFromCard({ ...base, selectedPersonId: 'aaron', stacked: 1 }, 'moses'), { ...at, stacked: 2 });
  assert.deepEqual(A.journeyFromPerson({ ...base, selectedPersonId: 'moses' }, 'ot-exodus'), { selectedJourneyId: 'ot-exodus', step: 0, player: false, view: 'journeys', stacked: 1 });
  assert.deepEqual(A.personFromLink(base, 'moses'), { ...at, view: 'people' }, 'closed, it leaves the reader on the people');
  assert.deepEqual(A.personStepTo(base, 9, 4, 'sinai'), { personStep: 4 });
  assert.deepEqual(A.personStepTo(base, -2, 4, 'sinai'), { personStep: 0 });
  // a place card left open follows the step (an event with no place closes it)
  assert.deepEqual(A.personStepTo({ ...base, selectedPlaceId: 'egypt' }, 2, 4, 'sinai'), { personStep: 2, selectedPlaceId: 'sinai' });
  assert.deepEqual(A.personStepTo({ ...base, selectedPlaceId: 'egypt' }, 2, 4, null), { personStep: 2, selectedPlaceId: null });
  assert.deepEqual(A.closePerson(base), { selectedPersonId: null, personStep: 0 });
  // Esc: a card first, then the person, then the schematic
  assert.deepEqual(A.closeInnermost({ ...base, selectedPersonId: 'moses', selectedPlaceId: 'sinai' }), { selectedPlaceId: null });
  assert.deepEqual(A.closeInnermost({ ...base, selectedPersonId: 'moses', surface: 'schematic' }), { selectedPersonId: null, personStep: 0 });
  // Back: the person comes back, at its step when it is the one open
  const r = A.restoreHistory({ ...base, selectedPersonId: 'moses', personStep: 5 }, { surface: 'map', journey: null }, { placeId: null, journeyId: null, bridge: null, personId: 'moses' });
  assert.deepEqual([r.selectedPersonId, r.personStep, r.selectedJourneyId], ['moses', 5, null]);
  assert.equal(A.restoreHistory(base, { surface: 'map', journey: null }, { placeId: null, journeyId: null, bridge: null, personId: 'paul' }).personStep, 0);
  assert.deepEqual(A.showTab({ ...base, selectedPersonId: 'moses' }, 'places').selectedPersonId, null);
});

test('rules: a person and a journey replace each other; the view follows the event shown', () => {
  const { act, get } = app();
  act.openJourney('paul-journey-1');
  act.personFromSearch('moses');
  assert.deepEqual([get().selectedJourneyId, get().selectedPersonId, get().surface], [null, 'moses', 'map']);
  act.openJourney('ot-exodus');
  assert.deepEqual([get().selectedJourneyId, get().selectedPersonId, get().personStep], ['ot-exodus', null, 0]);
  // a Book of Mormon person: the schematic for an event there, the map again for one with a coordinate
  act.personFromCard('lehi');
  const lehi = personStops(idx.byId.get('lehi'), index, sch);
  const onSch = lehi.findIndex(s => s.view === 'schematic');
  const onMap = lehi.findIndex(s => s.view === 'map');
  assert.ok(onSch >= 0 && onMap >= 0);
  act.personStepTo(onSch, lehi.length - 1, lehi[onSch].place.id);
  assert.equal(get().surface, 'schematic');
  act.personStepTo(onMap, lehi.length - 1, lehi[onMap].place.id);
  assert.equal(get().surface, 'map');
  // the person stays over the schematic's own way out
  act.personStepTo(onSch, lehi.length - 1, null);
  act.showMap();
  assert.deepEqual([get().surface, get().selectedPersonId], ['map', 'lehi']);
  // a temple card closes when a person opens
  const t = app({ temples: true, selectedTempleId: 'rome-italy' });
  t.act.personFromSearch('paul');
  assert.equal(t.get().selectedTempleId, null);
});

test('rules: the filters are set aside while a person is open and come back when it closes', () => {
  const { act, get } = app({ collections: new Set(['history']), yearRange: [1820, 1850] });
  act.personFromSearch('moses');
  assert.deepEqual([[...get().collections].sort(), get().yearRange], [[...ALL].sort(), null]);
  act.personStepTo(3, 29, null);
  act.closePerson();
  assert.deepEqual([[...get().collections], get().yearRange, get().personFilters], [['history'], [1820, 1850], null]);
  // Back over the person restores them the same way; a journey replacing the person too
  act.personFromCard('paul');
  act.restoreHistory(BASE_SNAP, { placeId: null, journeyId: null, bridge: null });
  assert.deepEqual([[...get().collections], get().yearRange], [['history'], [1820, 1850]]);
  act.personFromCard('paul');
  act.openJourney('paul-journey-2');
  assert.deepEqual([[...get().collections], get().yearRange, get().selectedPersonId], [['history'], [1820, 1850], null]);
  // review I1: anything changed while a person is open is dropped on close — the filters from before come back
  // exactly (교회 역사 only → 모세 → the range moved → closed: 교회 역사 only, the old range)
  act.personFromCard('moses');
  act.setYearRange([-1500, -1200]);
  act.closePerson();
  assert.deepEqual([[...get().collections], get().yearRange], [['history'], [1820, 1850]]);
  act.personFromSearch('moses');
  act.toggleCollection('ot', ALL);
  act.setYearRange([-1500, -1200]);
  act.restoreHistory(BASE_SNAP, { placeId: null, journeyId: null, bridge: null });
  assert.deepEqual([[...get().collections], get().yearRange, get().personFilters], [['history'], [1820, 1850], null]);
  // the pure rule
  assert.equal(personFilterPatch({ ...initialState(ds) }, ALL), null);
});

test('an old #hymn= link typed in over a person: worked out from the filters before it, applied after the close (review M1)', () => {
  const { act, get } = app({ collections: new Set(['ot']) });
  const h = parseHash('#hymn=come-come-ye-saints');
  // without a person: 구약 + the hymn's era
  const plain = linkFilters(h, index, get(), ALL);
  act.personFromSearch('brigham-young');
  assert.deepEqual(outsidePerson(get()).collections, new Set(['ot']));
  // as ui/backstack.js does: the filters from the state before the person, the close, then the link's filters
  const found = linkFilters(h, index, outsidePerson(get()), ALL);
  assert.deepEqual(found, plain);
  act.restoreHistory({ ...BASE_SNAP, place: found.link.placeId }, { placeId: found.link.placeId, journeyId: null, bridge: null });
  act.filtersFromLink(found.filters);
  assert.deepEqual([get().selectedPersonId, [...get().collections].sort(), get().personFilters], [null, ['history', 'ot'], null]);
  // read against the person view's own filters (every era on) the link would ask for nothing, and the close
  // would put back 구약 alone, hiding the hymn's card section
  assert.equal(linkFilters(h, index, { ...get(), collections: new Set(ALL), yearRange: null }, ALL).filters, null);
  // no person open: the state itself
  const s = get();
  assert.equal(outsidePerson(s), s);
});

// ---------- links and Back ----------

test('#person= both ways: parsed, written (a journey wins), boot state, round trip', () => {
  assert.equal(parseHash('#person=moses').personId, 'moses');
  assert.equal(parseHash('#place=sinai').personId, null);
  const base = initialState(ds);
  assert.equal(hashFor({ ...base, selectedPersonId: 'moses' }), '#person=moses');
  assert.equal(hashFor({ ...base, selectedPersonId: 'moses', selectedPlaceId: 'sinai' }), '#person=moses&place=sinai');
  assert.equal(hashFor({ ...base, surface: 'schematic', selectedPersonId: 'alma-the-younger' }), '#view=schematic&person=alma-the-younger');
  assert.equal(hashFor({ ...base, selectedPersonId: 'moses', selectedJourneyId: 'ot-exodus' }), '#journey=ot-exodus');
  for (const id of ['moses', 'alma-the-younger', 'joseph-smith']) {
    const h = parseHash(hashFor({ ...base, selectedPersonId: id }));
    assert.equal(h.personId, id);
    assert.equal(stateFromHash(hashFor({ ...base, selectedPersonId: id }), index).selectedPersonId, id);
  }
  assert.equal(stateFromHash('#journey=paul-journey-1&person=moses', index).selectedPersonId, undefined);
  // a linked Book of Mormon person settles on the schematic, the filters set aside
  const { store } = { store: createStore({ ...base, ...stateFromHash('#person=alma-the-younger', index) }, { normalize: (n, p, prev) => surfacePatch(n, p, prev, ctx) }) };
  store.act.settleView(ctx);
  const alma = personStops(idx.byId.get('alma-the-younger'), index, sch);
  assert.equal(store.get().surface, stepView(alma, 0) || 'map');
  assert.ok(store.get().personFilters);
});

test('Back stack: a person is one layer, as a journey; never with a journey', () => {
  const S2 = (over) => ({ ...initialState(ds), ...over });
  const p = snapOf(S2({ selectedPersonId: 'moses' }));
  assert.equal(p.person, 'moses');
  assert.equal(depthOf(p), 1);
  assert.equal(depthOf(snapOf(S2({ selectedPersonId: 'moses', selectedPlaceId: 'sinai' }))), 2);
  assert.equal(snapOf(S2({ selectedPersonId: 'moses', selectedJourneyId: 'j' })).person, null);
  assert.ok(!sameSnap(p, snapOf(S2({ selectedPersonId: 'paul' }))));
  assert.ok(sameSnap(snapOf(S2()), BASE_SNAP));
  assert.deepEqual(planHistory([0], snapOf(S2()), p), { op: 'push', trail: [0, 1] });
  assert.deepEqual(planHistory([0, 1], p, snapOf(S2())), { op: 'go', delta: -1, at: 0, trail: [0] });
  assert.equal(clampBack({ ...BASE_SNAP, person: 'moses' }, BASE_SNAP).person, null);
  assert.equal(clampBack({ ...BASE_SNAP, person: 'moses' }, p).person, 'moses');
  // the index shows the person's card where a journey's detail shows
  assert.deepEqual([layoutOf(S2({ selectedPersonId: 'moses' })).journey, layoutOf(S2({ selectedPersonId: 'moses' })).person], [true, true]);
  assert.equal(layoutOf(S2()).person, false);
});

// ---------- review round 1 ----------

const store_ = (over = {}) => createStore({ ...initialState(ds), ...over }, { normalize: (n, p, prev) => surfacePatch(n, p, prev, ctx) });

test('review I2: Back onto a person stepped onto the schematic keeps the view the entry remembers', () => {
  const store = store_();
  const { act } = store;
  // a step from a mapped event onto the schematic (a new Back entry: the schematic is a layer). 앨마 (앨마의
  // 아들), the review's case, now opens on the schematic already (M1: his first event has no place), so 리하이
  // stands in: Jerusalem, then an event on the plate
  const lehi = personStops(idx.byId.get('lehi'), index, sch);
  const m = lehi.findIndex(s => s.view === 'map');
  const k = lehi.findIndex((s, i) => i > m && s.view === 'schematic');
  act.personFromSearch('lehi');
  act.personStepTo(m, lehi.length - 1, null);
  assert.equal(store.get().surface, 'map');
  const before = snapOf(store.get());
  act.personStepTo(k, lehi.length - 1, null);
  assert.equal(store.get().surface, 'schematic');
  const after = snapOf(store.get());
  assert.ok(depthOf(after) > depthOf(before));
  // Back: the entry before (its view and step), and the settle on Back does not pick the schematic again
  act.restoreHistory(before, { placeId: null, journeyId: null, bridge: null, personId: before.person });
  act.settleView(ctx, { fromHistory: true });
  assert.deepEqual([store.get().surface, store.get().personStep, store.get().selectedPersonId], ['map', m, 'lehi']);
  // the entry's view wins even where its step's own view is the other one (the settle never re-switches on Back)
  act.restoreHistory({ ...before, pstep: k }, { placeId: null, journeyId: null, bridge: null, personId: 'lehi' });
  act.settleView(ctx, { fromHistory: true });
  assert.deepEqual([store.get().surface, store.get().personStep], ['map', k]);
  // a typed link (not an entry of ours) settles as at startup
  const typed = store_({ selectedPersonId: 'lehi', personStep: k });
  typed.act.settleView(ctx);
  assert.equal(typed.get().surface, 'schematic');
});

test('review I3: a name tapped in a card, and a journey from a person card, are Back entries of their own', () => {
  const store = store_();
  const { act } = store;
  let trail = [0];
  let cur = snapOf(store.get());
  const step = () => { const next = snapOf(store.get()); const plan = planHistory(trail, cur, next); if (plan.trail) trail = plan.trail; cur = next; return plan.op; };
  act.placeFromList('bethany-beyond-jordan');
  assert.equal(step(), 'push');
  const card = cur;
  // the name in the card: pushed over the card, so Back returns to it
  act.personFromCard('john-the-baptist');
  assert.equal(step(), 'push');
  assert.deepEqual(trail, [0, 1, 2]);
  act.personStepTo(3, 6, null);
  assert.equal(step(), 'replace');
  const person = cur;
  assert.equal(person.pstep, 3);
  // a journey from the person card: pushed over the person
  const paul = store_();
  paul.act.personFromSearch('paul');
  paul.act.personStepTo(4, 52, null);
  const p4 = snapOf(paul.get());
  paul.act.journeyFromPerson('paul-journey-1');
  const j = snapOf(paul.get());
  assert.ok(depthOf(j) > depthOf(p4));
  assert.deepEqual(planHistory([0, depthOf(p4)], p4, j).op, 'push');
  // Back from the journey: the person at the same step
  paul.act.restoreHistory(p4, { placeId: null, journeyId: null, bridge: null, personId: p4.person });
  paul.act.settleView(ctx, { fromHistory: true });
  assert.deepEqual([paul.get().selectedPersonId, paul.get().personStep, paul.get().selectedJourneyId], ['paul', 4, null]);
  // Back from the person: the card again
  act.restoreHistory(card, { placeId: card.place, journeyId: null, bridge: null });
  assert.deepEqual([store.get().selectedPlaceId, store.get().selectedPersonId, store.get().stacked], ['bethany-beyond-jordan', null, 0]);
  // a person from the search is not stacked; stepping keeps a stacked person stacked; closing ends it
  act.personFromCard('moses');
  act.personStepTo(2, 29, null);
  assert.equal(store.get().stacked, 1);
  act.closePerson();
  assert.equal(store.get().stacked, 0);
  act.personFromSearch('moses');
  assert.equal(store.get().stacked, 0);
});

test('review M1: a step with no place takes the view of the next that has one; a person with none, their era', () => {
  const alma = personStops(idx.byId.get('alma-the-younger'), index, sch);
  assert.equal(alma[0].view, 'none');
  assert.equal(stepView(alma, 0, idx.byId.get('alma-the-younger')), alma.find(s => s.view !== 'none').view);
  // after the last placed event: the one before it
  const fake = [{ view: 'map' }, { view: 'none' }];
  assert.equal(stepView(fake, 1), 'map');
  // nothing to show at all: the era's view
  const none = ['eve', 'enoch', 'enos']; // (adam and ether gained placed events in step 3: Adam-ondi-Ahman, the hill Ramah)
  for (const id of none) assert.ok(!hasShownEvent(personStops(idx.byId.get(id), index, sch)), id);
  assert.equal(stepView(personStops(idx.byId.get('enos'), index, sch), 0, idx.byId.get('enos')), 'schematic');
  assert.equal(stepView(personStops(idx.byId.get('ether'), index, sch), 0, idx.byId.get('ether')), 'schematic');
  assert.equal(stepView(personStops(idx.byId.get('adam'), index, sch), 0, idx.byId.get('adam')), 'map');
  // through the store: 이노스 opens on the schematic, 아담 on the map
  const s = store_({ surface: 'schematic' });
  s.act.personFromSearch('adam');
  assert.equal(s.get().surface, 'map');
  s.act.personFromSearch('enos');
  assert.equal(s.get().surface, 'schematic');
  const a = store_();
  a.act.personFromSearch('alma-the-younger');
  assert.equal(a.get().surface, 'schematic');
});

test('review M2: #person=…&place=… settles on the first of the person\'s events at that place', () => {
  const moses = personStops(idx.byId.get('moses'), index, sch);
  const sinai = moses.find(s => s.place && s.place.id === 'mount-sinai') || moses.find((s, i) => i > 0 && s.place);
  const at = stepForPlace(moses, sinai.place.id);
  assert.equal(moses[at].place.id, sinai.place.id);
  assert.ok(moses.slice(0, at).every(s => !s.place || s.place.id !== sinai.place.id));
  assert.equal(stepForPlace(moses, 'nowhere'), -1);
  assert.equal(stepForPlace(moses, null), -1);
  // the settle a link makes: the step moves there and the card stays
  const store = store_(stateFromHash(`#person=moses&place=${sinai.place.id}`, index));
  store.act.personStepTo(at, moses.length - 1, store.get().selectedPlaceId);
  assert.deepEqual([store.get().personStep, store.get().selectedPlaceId], [at, sinai.place.id]);
});

// ---------- review round 2 ----------

test('review r2-1: a name tapped in a stacked person\'s card stacks again; Back returns to that person at its step', () => {
  const store = store_();
  const { act } = store;
  let trail = [0];
  let cur = snapOf(store.get());
  const step = () => { const next = snapOf(store.get()); const plan = planHistory(trail, cur, next); if (plan.trail) trail = plan.trail; cur = next; return plan; };
  act.placeFromList('bethany-beyond-jordan');
  step();
  const card = cur;
  act.personFromCard('john-the-baptist'); // B over the card
  assert.equal(step().op, 'push');
  act.personStepTo(2, 6, null);
  step();
  const b = cur;
  act.personFromCard('jesus-christ'); // C over B: a push again, never a replace
  assert.equal(step().op, 'push');
  assert.ok(depthOf(cur) > depthOf(b) && depthOf(b) > depthOf(card));
  act.personFromCard('peter'); // D over C
  assert.equal(step().op, 'push');
  assert.equal(trail.length, 5);
  // Back from D, C: C, then B at its step; then the card
  const c = { ...cur };
  act.restoreHistory(b, { placeId: null, journeyId: null, bridge: null, personId: b.person });
  act.settleView(ctx, { fromHistory: true });
  assert.deepEqual([store.get().selectedPersonId, store.get().personStep, store.get().stacked], ['john-the-baptist', 2, b.stacked]);
  assert.ok(sameSnap(snapOf(store.get()), b));
  assert.notEqual(c.person, b.person);
  // a stacked person's own step onto the schematic is still one entry deeper (the layers add up)
  assert.ok(depthOf({ ...b, surface: 'schematic' }) > depthOf(b));
  // entries from before a reload: the count is clamped as the other layers are
  assert.equal(clampBack({ ...b, stacked: 2 }, { ...b, stacked: 0 }).stacked, 0);
  assert.equal(clampBack({ ...b, stacked: 2 }, { ...b, stacked: 3 }).stacked, 2);
});

test('review r2-2: in a person\'s own card their name is no button; the others\' still are', () => {
  let checked = 0;
  for (const p of idx.list) {
    for (const s of personStops(p, index, sch)) {
      const own = nameRuns(s.event.text, s.event.id, idx).filter(r => r.personId);
      const runs = nameRuns(s.event.text, s.event.id, idx, { exclude: p.id });
      assert.ok(runs.every(r => r.personId !== p.id), `${p.id} ${s.event.id}`);
      assert.equal(runs.map(r => r.text).join(''), s.event.text);
      if (own.some(r => r.personId === p.id) && own.some(r => r.personId !== p.id)) {
        // the others keep their buttons
        const others = runs.filter(r => r.personId).map(r => r.personId);
        assert.ok(others.length >= 1);
        checked++;
      }
    }
  }
  assert.ok(checked > 10, `events with the person and another named: ${checked}`);
});

test('review r2-3: closing a stacked person (Esc, 「인물 보기 닫기」) steps Back one entry; an unstacked one closes', () => {
  const s0 = initialState(ds);
  assert.equal(closesStacked({ ...s0, selectedPersonId: 'moses', stacked: 0 }), false);
  assert.equal(closesStacked({ ...s0, selectedPersonId: 'moses', stacked: 1 }), true);
  // a card open over the stacked person closes first, as Esc does (closeInnermost)
  assert.equal(closesStacked({ ...s0, selectedPersonId: 'moses', stacked: 1, selectedPlaceId: 'sinai' }), false);
  assert.equal(closesStacked({ ...s0, selectedPersonId: 'moses', stacked: 1, selectedTempleId: 'provo' }), false);
  // a journey from a person card: the player first, then Back to the person
  assert.equal(closesStacked({ ...s0, selectedJourneyId: 'j', player: true, stacked: 1 }), false);
  assert.equal(closesStacked({ ...s0, selectedJourneyId: 'j', stacked: 1 }), true);
  // the close button and Escape both take it (ui/browse/person.js, main.js)
  const personJs = readFileSync(new URL('../js/ui/browse/person.js', import.meta.url), 'utf8');
  assert.match(personJs, /if \(state\.stacked && stepBack\(\)\) return;/);
  assert.match(personJs, /'인물 보기 닫기'/);
  const mainJs = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(mainJs, /if \(closesStacked\(store\.get\(\)\) && back\.back\(\)\) return;/);
});

test('a placeless step puts no note over the map or the schematic: the card already says 장소 기록 없음 (owner 2026-12-20)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../js/ui/person.js', import.meta.url), 'utf8');
  assert.ok(!/mapNote|NO_PLACE_NOTE/.test(src), 'js/ui/person.js mounts no map note');
});

test('a person open: the 성전 layer keeps only the temples of their places and years, as a journey does (owner 2026-12-20)', async () => {
  const { journeyTemples, TEMPLES_FILE } = await import('../js/core/temples.js');
  const tdoc = JSON.parse(readFileSync(new URL(`../${TEMPLES_FILE}`, import.meta.url), 'utf8'));
  const of = (id) => journeyTemples(tdoc, personTempleScope(personStops(idx.byId.get(id), index, sch))).map(t => t.id);
  assert.deepEqual(of('sarah'), [], 'no temple stood in Sarah\'s time');
  // the layer holds today's temples: none was dedicated in Joseph Smith's lifetime (Nauvoo was rebuilt in 2002)
  assert.deepEqual(of('joseph-smith'), []);
  // Brigham Young dedicated St. George (1877); Salt Lake (1893) came after him
  assert.deepEqual(of('brigham-young'), ['st-george-utah']);
  assert.equal(personTempleScope([]).year, null);
});

test('tabOf: the tab says what the index shows — what is open there, a search\'s kind, or the list', () => {
  const at = (over) => ({ ...initialState(ds), ...over });
  assert.equal(tabOf(at({ view: 'places' })), 'places');
  assert.equal(tabOf(at({ view: 'journeys', selectedPersonId: 'moses' })), 'people');
  assert.equal(tabOf(at({ view: 'places', selectedJourneyId: 'j' })), 'journeys');
  assert.equal(tabOf(at({ intro: true })), null, 'the start panel is no tab\'s list');
  // a search lists every kind until one is picked, over an open journey too
  assert.equal(tabOf(at({ query: '바울', queryLive: true })), null);
  assert.equal(tabOf(at({ query: '바울', queryLive: true, queryKind: 'people' })), 'people');
  assert.equal(tabOf(at({ query: '바울', queryLive: true, selectedJourneyId: 'j' })), null);
  // picked: the text stays in the box, the journey is what shows
  assert.equal(tabOf(at({ query: '바울', selectedJourneyId: 'j', queryKind: 'people' })), 'journeys');
});

test('firstTab: a link opens the tab of what it names', () => {
  assert.equal(firstTab({ selectedPersonId: 'paul' }), 'people');
  assert.equal(firstTab({ selectedPersonId: 'paul', selectedPlaceId: 'rome' }), 'people');
  assert.equal(firstTab({ selectedPlaceId: 'rome' }), 'places');
  assert.equal(firstTab({ selectedPlaceId: 'rome', selectedJourneyId: 'j' }), 'journeys');
  assert.equal(firstTab({}), 'journeys');
});
