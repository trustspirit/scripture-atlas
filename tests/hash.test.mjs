import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, hashFor, placeCamera, PLACE_LINK_ZOOM, linkedView, MERGED_IDS, resolveId, sectionLink, linkedCollections, linkFilters } from '../js/core/hash.js';
import { stateFromHash } from '../js/ui/surface.js';
import { buildIndex } from '../js/core/query.js';
import { loadAllFromDisk } from './helpers.mjs';

// the selection a link names (the hymn / 「성도들」 / collection parts are tested on their own below)
const pick = (h) => ({ surface: h.surface, placeId: h.placeId, journeyId: h.journeyId });

test('parseHash reads view, place and journey', () => {
  assert.deepEqual(pick(parseHash('#view=schematic&place=zarahemla')), { surface: 'schematic', placeId: 'zarahemla', journeyId: null });
  assert.deepEqual(pick(parseHash('#view=schematic&journey=bom-alma-flight')), { surface: 'schematic', placeId: null, journeyId: 'bom-alma-flight' });
  assert.deepEqual(pick(parseHash('#journey=paul-journey-1')), { surface: 'map', placeId: null, journeyId: 'paul-journey-1' });
});

test('parseHash falls back to the map for empty or unknown input', () => {
  assert.deepEqual(pick(parseHash('')), { surface: 'map', placeId: null, journeyId: null });
  assert.deepEqual(pick(parseHash('#view=globe&place=')), { surface: 'map', placeId: null, journeyId: null });
  assert.deepEqual(pick(parseHash('#s=overview')), { surface: 'map', placeId: null, journeyId: null });
});

test('parseHash decodes values', () => {
  assert.equal(parseHash('#place=a%20b').placeId, 'a b');
});

test('hashFor writes only what is set, view first', () => {
  assert.equal(hashFor({ surface: 'map', selectedPlaceId: null, selectedJourneyId: null }), '');
  assert.equal(hashFor({ surface: 'schematic', selectedPlaceId: 'zarahemla', selectedJourneyId: null }), '#view=schematic&place=zarahemla');
  assert.equal(hashFor({ surface: 'schematic', selectedPlaceId: null, selectedJourneyId: 'bom-alma-flight' }), '#view=schematic&journey=bom-alma-flight');
  assert.equal(hashFor({ surface: 'map', selectedPlaceId: 'jerusalem', selectedJourneyId: 'paul-journey-1' }), '#journey=paul-journey-1&place=jerusalem');
});

test('hashFor and parseHash round-trip', () => {
  const s = { surface: 'schematic', selectedPlaceId: 'land-of-nephi', selectedJourneyId: 'bom-limhi-escape' };
  const p = parseHash(hashFor(s));
  assert.deepEqual(pick(p), { surface: 'schematic', placeId: 'land-of-nephi', journeyId: 'bom-limhi-escape' });
});

test('placeCamera centres a linked place at the link zoom, never zooming out', () => {
  assert.deepEqual(placeCamera({ coord: [126.99, 37.56] }, 3), { center: [126.99, 37.56], zoom: PLACE_LINK_ZOOM });
  assert.deepEqual(placeCamera({ coord: [126.99, 37.56] }, 9), { center: [126.99, 37.56], zoom: 9 });
  assert.equal(placeCamera({ coord: null }, 3), null);
  assert.equal(placeCamera(undefined), null);
  // a detail site (minzoom) opens where it is drawn
  assert.deepEqual(placeCamera({ coord: [35.23, 31.77], minzoom: 13 }, 7), { center: [35.23, 31.77], zoom: 13 });
  assert.deepEqual(placeCamera({ coord: [35.23, 31.77], minzoom: 13 }, 15), { center: [35.23, 31.77], zoom: 15 });
});

test('linkedView: the startup view of a #place / #journey link, before the map has loaded', () => {
  const placeById = new Map([
    ['a', { id: 'a', coord: [170, -20] }],
    ['b', { id: 'b', coord: [-150, -25] }],
    ['u', { id: 'u', coord: null }],
  ]);
  const journeyById = new Map([
    ['j', { id: 'j', stops: [{ placeId: 'a' }, { placeId: 'u' }, { placeId: 'b' }] }],
    ['none', { id: 'none', stops: [{ placeId: 'u' }] }],
  ]);
  const ctx = { placeById, journeyById };
  assert.deepEqual(linkedView({ surface: 'map', selectedPlaceId: 'a' }, ctx), { camera: { center: [170, -20], zoom: PLACE_LINK_ZOOM } });
  // a journey wins over a place picked inside it; its bounds run the short way across the antimeridian
  assert.deepEqual(linkedView({ surface: 'map', selectedJourneyId: 'j', selectedPlaceId: 'a' }, ctx), { bounds: [[170, -25], [210, -20]] });
  assert.equal(linkedView({ surface: 'map', selectedJourneyId: 'none' }, ctx), null);
  assert.equal(linkedView({ surface: 'map', selectedPlaceId: 'u' }, ctx), null);
  assert.equal(linkedView({ surface: 'schematic', selectedPlaceId: 'a' }, ctx), null);
  assert.equal(linkedView({ surface: 'map' }, ctx), null);
});

test('resolveId: a merged id resolves to its survivor (chains followed), anything else stays', () => {
  const aliases = { 'old-a': 'mid', mid: 'survivor', loop1: 'loop2', loop2: 'loop1' };
  assert.equal(resolveId('old-a', aliases), 'survivor');
  assert.equal(resolveId('mid', aliases), 'survivor');
  assert.equal(resolveId('survivor', aliases), 'survivor');
  assert.equal(resolveId('other', aliases), 'other');
  assert.equal(resolveId(null, aliases), null);
  assert.equal(typeof resolveId('loop1', aliases), 'string'); // a bad cycle never hangs
  assert.equal(resolveId('toString', aliases), 'toString'); // only own keys count
});

test('merged ids in #journey / #place links open the survivor (parseHash and linkedView)', () => {
  const aliases = { journey: { 'dc-old-trip': 'dc-trip', town: 'dc-trip' }, place: { 'old-town': 'town' } };
  assert.deepEqual(pick(parseHash('#journey=dc-old-trip', aliases)), { surface: 'map', placeId: null, journeyId: 'dc-trip' });
  assert.deepEqual(pick(parseHash('#view=schematic&place=old-town', aliases)), { surface: 'schematic', placeId: 'town', journeyId: null });
  const ctx = {
    placeById: new Map([['town', { id: 'town', coord: [-91, 40] }], ['b', { id: 'b', coord: [-90, 41] }]]),
    journeyById: new Map([['dc-trip', { id: 'dc-trip', stops: [{ placeId: 'town' }, { placeId: 'b' }] }]]),
  };
  assert.deepEqual(linkedView({ surface: 'map', selectedJourneyId: 'dc-old-trip' }, ctx, aliases), { bounds: [[-91, 40], [-90, 41]] });
  assert.deepEqual(linkedView({ surface: 'map', selectedPlaceId: 'old-town' }, ctx, aliases), { camera: { center: [-91, 40], zoom: PLACE_LINK_ZOOM } });
  // each link kind resolves in its own map: a journey alias never redirects a place of the same id
  assert.equal(parseHash('#place=town', aliases).placeId, 'town');
  assert.equal(parseHash('#journey=old-town', aliases).journeyId, 'old-town');
  // the D&C -> 교회 역사 move kept its ids: they are not aliases and still link directly
  assert.equal(parseHash('#journey=dc-zions-camp').journeyId, 'dc-zions-camp');
});

test('on-disk merge map: every survivor exists in its own kind, no retired id is left in the data or pointed at', () => {
  const ds = loadAllFromDisk('.');
  const ids = { place: new Set(ds.places.map(x => x.id)), event: new Set(ds.events.map(x => x.id)), journey: new Set(ds.journeys.map(x => x.id)), person: new Set(ds.people.map(x => x.id)) };
  assert.ok(Object.isFrozen(MERGED_IDS));
  assert.deepEqual(Object.keys(MERGED_IDS).sort(), ['event', 'journey', 'person', 'place']);
  for (const kind of Object.keys(MERGED_IDS)) {
    assert.ok(Object.isFrozen(MERGED_IDS[kind]), kind);
    for (const old of Object.keys(MERGED_IDS[kind])) {
      assert.ok(ids[kind].has(resolveId(old, MERGED_IDS[kind])), `${kind} ${old} has no survivor`);
      assert.ok(!ids[kind].has(old), `${kind} ${old} was merged away but still exists`);
    }
  }
  const gonePlace = new Set(Object.keys(MERGED_IDS.place));
  const goneEvent = new Set(Object.keys(MERGED_IDS.event));
  for (const j of ds.journeys) for (const s of j.stops) assert.ok(!goneEvent.has(s.eventId) && !gonePlace.has(s.placeId), `${j.id} stop points at a merged id`);
  for (const e of ds.events) assert.ok(!gonePlace.has(e.placeId), `${e.id} points at a merged place`);
  for (const c of ds.saints) for (const p of c.placeIds || []) assert.ok(!gonePlace.has(p), `${c.id} points at a merged place`);
  for (const s of ds.schematics) for (const a of s.arrivals || []) assert.ok(!gonePlace.has(a.origin), `schematic origin ${a.origin} is merged`);
  const goneJourney = new Set(Object.keys(MERGED_IDS.journey));
  for (const x of ds.people) {
    for (const id of x.eventIds || []) assert.ok(!goneEvent.has(id), `${x.id} names merged event ${id}`);
    for (const id of x.journeyIds || []) assert.ok(!goneJourney.has(id), `${x.id} names merged journey ${id}`);
  }
  for (const j of ds.journeys) for (const id of j.related || []) assert.ok(!goneJourney.has(id), `${j.id} relates to merged ${id}`);
});

test('Task 44 links: 바벨 opens 바벨론, the 아브라함서 journey opens the merged 아브라함의 여정', () => {
  assert.equal(parseHash('#place=babel').placeId, 'babylon');
  assert.equal(parseHash('#journey=pgp-abraham').journeyId, 'ot-abraham');
  assert.equal(resolveId('js-matthew-olivet', MERGED_IDS.event), 'olivet-discourse');
  assert.equal(parseHash('#journey=babel').journeyId, 'babel');
});

// ---------- Task 54: 「성도들」 and 찬송가 are no longer collections; their old links still open ----------

test('parseHash reads #hymn= and #saints= links and the collections a link names', () => {
  const h = parseHash('#hymn=a-poor-wayfaring-man-of-grief');
  assert.equal(h.hymnId, 'a-poor-wayfaring-man-of-grief');
  assert.equal(h.saintsId, null);
  assert.equal(h.placeId, null);
  assert.equal(parseHash('#saints=saints-1-30').saintsId, 'saints-1-30');
  assert.equal(parseHash('#place=x').collections, null);
  // retired collections read as their era: 「성도들」 → 교회 역사; 찬송가 spreads over every era (names none)
  assert.deepEqual(parseHash('#collections=ot,saints').collections, ['ot', 'history']);
  assert.deepEqual(parseHash('#collections=saints,history').collections, ['history']);
  assert.deepEqual(parseHash('#collection=hymns&collection=nt').collections, ['nt']);
  assert.equal(parseHash('#collections=hymns').collections, null); // only 찬송가: every era stays on
  assert.deepEqual(parseHash('#collections=dc,pgp').collections, ['history']);
  assert.deepEqual(linkedCollections(new URLSearchParams('collections=%20ot%20,,bom')), ['ot', 'bom']);
});

const linkDs = {
  places: [{ id: 'carthage-il' }, { id: 'nauvoo-il' }, { id: 'far-west-mo' }, { id: 'bethlehem' }],
  events: [
    { id: 'martyrdom', placeId: 'carthage-il', collection: 'history', year: [1844, 1844] },
    { id: 'birth', placeId: 'bethlehem', collection: 'nt', year: [-5, -5] },
    { id: 'exodus-1838', placeId: 'far-west-mo', collection: 'history', year: [1838, 1839] },
  ],
  journeys: [],
  hymns: [
    { id: 'wayfaring', places: [{ placeId: 'carthage-il', kind: 'history', eventId: 'martyrdom' }] },
    { id: 'far-away', places: [{ placeId: 'nauvoo-il', kind: 'written', era: 'history', year: [1869, 1869] }, { placeId: 'bethlehem', kind: 'setting', eventId: 'birth' }] },
    { id: 'little-town', places: [{ placeId: 'bethlehem', kind: 'setting', eventId: 'birth' }] },
  ],
  saints: [
    { id: 'saints-1-30', year: [1838, 1838], placeIds: ['nauvoo-il', 'far-west-mo'], eventIds: ['exodus-1838'] },
    { id: 'saints-1-41', year: [1843, 1843], placeIds: ['nauvoo-il'] },
  ],
};

test('an old #hymn= / #saints= link opens the card that holds it, scrolled to it (sectionLink)', () => {
  const idx = buildIndex(linkDs);
  assert.deepEqual(sectionLink(parseHash('#hymn=wayfaring'), idx), { placeId: 'carthage-il', focus: { kind: 'hymn', id: 'wayfaring' } });
  // the first link is the main one; under a filter that hides it, the next one that shows
  assert.equal(sectionLink(parseHash('#hymn=far-away'), idx).placeId, 'nauvoo-il');
  assert.equal(sectionLink(parseHash('#hymn=far-away'), idx, { collections: new Set(['nt']), yearRange: null }).placeId, 'bethlehem');
  // a chapter opens at the citing event set at one of its places, else at its first place
  assert.deepEqual(sectionLink(parseHash('#saints=saints-1-30'), idx), { placeId: 'far-west-mo', focus: { kind: 'saints', id: 'saints-1-30' } });
  assert.equal(sectionLink(parseHash('#saints=saints-1-41'), idx).placeId, 'nauvoo-il');
  assert.ok(Object.isFrozen(sectionLink(parseHash('#saints=saints-1-41'), idx).focus));
  // unknown ids and plain links name no section
  assert.equal(sectionLink(parseHash('#hymn=nope'), idx), null);
  assert.equal(sectionLink(parseHash('#saints=nope'), idx), null);
  assert.equal(sectionLink(parseHash('#place=carthage-il'), idx), null);
});

test('linkFilters: a link whose card the filters hide switches its era on, or clears the years', () => {
  const idx = buildIndex(linkDs);
  const ids = ['ot', 'nt', 'bom', 'history'];
  const st = (o) => ({ collections: new Set(ids), yearRange: null, ...o });
  const cols = (r) => [...r.filters.collections].sort();
  // the filters show it: nothing changes
  assert.deepEqual(linkFilters(parseHash('#hymn=little-town'), idx, st(), ids), { link: { placeId: 'bethlehem', focus: { kind: 'hymn', id: 'little-town' } }, filters: null });
  // 신약 off: switched on again, the other eras kept
  let r = linkFilters(parseHash('#hymn=little-town'), idx, st({ collections: new Set(['ot']) }), ids);
  assert.equal(r.link.placeId, 'bethlehem');
  assert.deepEqual(cols(r), ['nt', 'ot']);
  assert.ok(!('yearRange' in r.filters));
  // its era on but its years out of range: the range is cleared
  r = linkFilters(parseHash('#hymn=little-town'), idx, st({ yearRange: [1800, 1900] }), ids);
  assert.equal(r.link.placeId, 'bethlehem');
  assert.equal(r.filters.yearRange, null);
  // collections= names the eras (retired ids read as their era), clears the years; never an empty selection
  r = linkFilters(parseHash('#collections=ot,hymns&hymn=little-town'), idx, st({ yearRange: [1800, 1900] }), ids);
  assert.equal(r.link.placeId, 'bethlehem');
  assert.deepEqual(cols(r), ['nt', 'ot']);
  assert.equal(r.filters.yearRange, null);
  r = linkFilters(parseHash('#collections=saints&saints=saints-1-41'), idx, st({ collections: new Set(['nt']) }), ids);
  assert.deepEqual([r.link.placeId, ...cols(r)], ['nauvoo-il', 'history']);
  // an unknown id opens nothing; collections= alone still sets the eras
  assert.deepEqual(linkFilters(parseHash('#hymn=nope'), idx, st(), ids), { link: null, filters: null });
  r = linkFilters(parseHash('#collections=bom,xx'), idx, st(), ids);
  assert.deepEqual([r.link, ...cols(r)], [null, 'bom']);
});

test('stateFromHash: at startup a link opens its card the same way, with the eras it names', () => {
  const idx = buildIndex(linkDs);
  const ids = ['ot', 'nt', 'bom', 'history'];
  let s = stateFromHash('#collections=ot,hymns&hymn=little-town', idx, ids);
  assert.equal(s.selectedPlaceId, 'bethlehem');
  assert.deepEqual([...s.collections].sort(), ['nt', 'ot']);
  assert.deepEqual(s.cardFocus, { kind: 'hymn', id: 'little-town' });
  s = stateFromHash('#place=nauvoo-il&collections=history', idx, ids);
  assert.equal(s.selectedPlaceId, 'nauvoo-il');
  assert.deepEqual([...s.collections], ['history']);
  assert.ok(!('cardFocus' in s));
  assert.ok(!('collections' in stateFromHash('#hymn=wayfaring', idx, ids)));
});

test('on disk: every hymn and 「성도들」 chapter has a card an old link opens', () => {
  const ds = loadAllFromDisk('.');
  const idx = buildIndex(ds);
  for (const h of ds.hymns) {
    const s = sectionLink(parseHash(`#hymn=${encodeURIComponent(h.id)}`), idx);
    assert.ok(s && idx.placeById.has(s.placeId), `hymn ${h.id} opens no card`);
  }
  for (const c of ds.saints) {
    const s = sectionLink(parseHash(`#saints=${c.id}`), idx);
    assert.ok(s && idx.placeById.has(s.placeId), `saints ${c.id} opens no card`);
  }
});

test('F4 #temple= link: parsed, written back (a place link wins), round trip', () => {
  assert.equal(parseHash('#temple=st-george-utah').templeId, 'st-george-utah');
  assert.equal(parseHash('#place=jerusalem').templeId, null);
  assert.equal(hashFor({ surface: 'map', selectedPlaceId: null, selectedJourneyId: null, selectedTempleId: 'st-george-utah' }), '#temple=st-george-utah');
  assert.equal(hashFor({ surface: 'map', selectedPlaceId: 'jerusalem', selectedJourneyId: null, selectedTempleId: 't' }), '#place=jerusalem');
  assert.equal(hashFor({ surface: 'map', selectedPlaceId: null, selectedJourneyId: 'paul-journey-1', selectedTempleId: 'rome-italy' }), '#journey=paul-journey-1&temple=rome-italy');
  for (const state of [
    { surface: 'map', selectedPlaceId: null, selectedJourneyId: null, selectedTempleId: 'manhattan-new-york' },
    { surface: 'map', selectedPlaceId: null, selectedJourneyId: 'paul-journey-1', selectedTempleId: 'rome-italy' },
  ]) {
    const h = parseHash(hashFor(state));
    assert.deepEqual([h.journeyId, h.placeId, h.templeId], [state.selectedJourneyId, null, state.selectedTempleId]);
  }
});

test('F4 stateFromHash: a temple link opens its card with the layer on; a place link names no temple', async () => {
  const index = buildIndex(loadAllFromDisk('.'));
  assert.deepEqual(
    (({ selectedTempleId, temples, selectedPlaceId }) => ({ selectedTempleId, temples, selectedPlaceId }))(stateFromHash('#temple=st-george-utah', index)),
    { selectedTempleId: 'st-george-utah', temples: true, selectedPlaceId: null },
  );
  const placed = stateFromHash('#place=jerusalem&temple=x', index);
  assert.equal(placed.selectedPlaceId, 'jerusalem');
  assert.equal(placed.selectedTempleId, undefined);
});

test('F4 #journey=…&temple=… survives a reload, a typed link and Back (review I2)', async () => {
  const { createStore, initialState } = await import('../js/ui/state.js');
  const { surfacePatch } = await import('../js/core/surface.js');
  const { snapOf } = await import('../js/core/backstack.js');
  const ds = loadAllFromDisk('.');
  const index = buildIndex(ds);
  const ctx = { journeyView: () => 'map', placeKind: () => 'map' };
  const state = { surface: 'map', selectedPlaceId: null, selectedJourneyId: 'paul-journey-1', selectedTempleId: 'rome-italy' };
  const hash = hashFor(state);
  // boot: the state read from the hash, then settled once (main.js act.settleView)
  const store = createStore({ ...initialState(ds), ...stateFromHash(hash, index) }, { normalize: (n, p, prev) => surfacePatch(n, p, prev, ctx) });
  store.act.settleView(ctx);
  assert.deepEqual([store.get().selectedJourneyId, store.get().selectedTempleId, store.get().temples], ['paul-journey-1', 'rome-italy', true]);
  assert.equal(hashFor(store.get()), hash, 'written back the same');
  // a typed link over the open journey keeps the journey
  store.act.templeFromLink('seoul-korea');
  assert.deepEqual([store.get().selectedJourneyId, store.get().selectedTempleId], ['paul-journey-1', 'seoul-korea']);
  // Back / Forward onto a snapshot naming both
  const snap = snapOf(state);
  assert.deepEqual([snap.journey, snap.temple], ['paul-journey-1', 'rome-italy']);
  store.act.restoreHistory(snap, { placeId: null, journeyId: snap.journey, bridge: null, templeId: snap.temple });
  assert.deepEqual([store.get().selectedJourneyId, store.get().selectedTempleId], ['paul-journey-1', 'rome-italy']);
});

test('the stop played, and the person’s event, are in the link: a reload comes back to them', async () => {
  const { stateFromHash } = await import('../js/ui/surface.js');
  assert.equal(hashFor({ surface: 'map', selectedJourneyId: 'j', player: true, step: 9 }), '#journey=j&stop=10');
  assert.equal(hashFor({ surface: 'map', selectedJourneyId: 'j', player: false, step: 9 }), '#journey=j', 'the player closed: the journey');
  assert.equal(hashFor({ surface: 'map', selectedPersonId: 'paul', personStep: 11 }), '#person=paul&stop=12');
  assert.equal(hashFor({ surface: 'map', selectedPersonId: 'paul', personStep: 0 }), '#person=paul');
  assert.equal(parseHash('#journey=j&stop=10').stop, 10);
  for (const h of ['#journey=j', '#journey=j&stop=0', '#journey=j&stop=x', '#journey=j&stop=-2', '#journey=j&stop=2.5']) assert.equal(parseHash(h).stop, null, h);
  const index = { placeById: new Map(), hymnById: new Map(), saintsById: new Map(), journeyById: new Map([['j', { id: 'j', stops: [{}, {}, {}] }]]) };
  const at = (h) => { const s = stateFromHash(h, index); return [s.step, s.player, s.playerHold]; };
  assert.deepEqual(at('#journey=j&stop=2'), [1, true, true], 'open at that stop, not playing');
  assert.deepEqual(at('#journey=j&stop=99'), [2, true, true], 'past the end: the last');
  assert.deepEqual(at('#journey=j'), [undefined, undefined, undefined]);
  assert.equal(stateFromHash('#person=paul&stop=12', index).personStep, 11);
  const known = { ...index, personIds: new Set(['paul']) };
  assert.equal(stateFromHash('#person=paul', known).selectedPersonId, 'paul');
  assert.ok(!('selectedPersonId' in stateFromHash('#person=nobody', known)), 'never open for a moment: the note on it would go');
});

test('deadLink: what a link names that the atlas does not have', async () => {
  const { deadLink } = await import('../js/core/hash.js');
  const index = { placeById: new Map([['rome', {}]]), journeyById: new Map([['j', {}]]), hymnById: new Map(), saintsById: new Map() };
  const has = { index, person: (id) => id === 'paul' };
  assert.equal(deadLink('#place=nowhere', has), 'place');
  assert.equal(deadLink('#journey=nope', has), 'journey');
  assert.equal(deadLink('#person=nobody', has), 'person');
  assert.equal(deadLink('#hymn=h9', has), 'hymn');
  assert.equal(deadLink('#saints=s9', has), 'saints');
  for (const h of ['', '#place=rome', '#journey=j&stop=2', '#person=paul', '#temple=any', '#view=schematic', '#place=babel']) assert.equal(deadLink(h, { ...has, index: { ...index, placeById: new Map([['rome', {}], ['babylon', {}]]) } }), null, h);
});
