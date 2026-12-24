import { loadCore, createDetailLoader, createDocLoader, lazyModule, retryModules, DATA_FILES, METRICS_FILE } from './core/load.js';
import { STUDY_FILE } from './core/study.js';
import { TEMPLES_FILE, templeOf, templesNeeded, templeStandIns, layerTemples, oldTemplesOnMap, oldTempleMarks } from './core/temples.js';
import { closesStacked } from './core/backstack.js';
import { placeCardFiles, journeyFiles, personFiles } from './core/lazy.js';
import { buildIndex, placeCollection, visiblePlaces, withContent, mapFilterState } from './core/query.js';
import { createMap, setSatellite, setPlaces, setSelectedPlace, mountChrome } from './map/facade.js';
import { createStore, initialState } from './ui/state.js';
import { renderTopbar, modesEl } from './ui/topbar.js';
import { renderBrowse } from './ui/browse.js';
import { renderRuler } from './ui/ruler.js';
import { renderDetail, drawerBar } from './ui/detail.js';
import { renderPlayer } from './ui/player.js';
import { applyLayout, mountResponsive, mapPadding, snapFramer, homeBounds, firstTab } from './ui/layout.js';
import { mountSearchMap } from './ui/searchmap.js';
import { freeCamera } from './core/padding.js';
import { getSheet, setSheet, mountSheet } from './ui/sheet.js';
import { isMobile, onMobileChange } from './env.js';
import { mountFocusKeeper } from './ui/focus.js';
import { mountLinkNote } from './ui/linknote.js';
import { titleFor } from './core/title.js';
import { searchAll } from './core/search.js';
import { el, moduleNote } from './ui/dom.js';
import { openRowTo, rowStates, restoreRows } from './ui/collapse.js';
import { loadLayerPrefs } from './ui/prefs.js';
import { createLayers } from './ui/layers.js';
import { surfacePatch } from './core/surface.js';
import { isSchematicJourney, isSchematicPlace } from './core/schematic.js';
import { createSchematicView } from './ui/schematic.js';
import { mountSurface, stateFromHash } from './ui/surface.js';
import { mountPortal } from './ui/portal.js';
import { parseHash, placeCamera, linkedView, deadLink } from './core/hash.js';
import { importanceScores, placeTier } from './core/symbols.js';
import { mountOfflineNote } from './ui/offline.js';
import { mountListDrawer } from './ui/listdrawer.js';
import { mountBackStack } from './ui/backstack.js';
import { kingsLayer } from './ui/kings.js';
import { mountHowTo } from './ui/howto.js';
import { peopleIndex, personStops, stepView, personTempleScope } from './core/people.js';
import { resumeHash, resumeIn } from './core/resume.js';
import { handLinksToHost, isFramed } from './host.js';

// The address is written out: the table of people (core/timeline.js) loads with the person view.
const sayPlace = handLinksToHost(window, 'https://trustspirit.github.io/gospel-history/');

async function fetchJson(p) {
  const r = await fetch(p);
  if (!r.ok) throw new Error(`failed to load ${p}: HTTP ${r.status}`);
  return r.json();
}

/**
 * The map, with a flag for its style being in (framing and drawing need no more: its `load` waits for every tile in
 * view, js/map/state.js) and its canvas kept to the container's size.
 */
function startMap() {
  const map = createMap('map');
  map.once('style.load', () => { map.atlasLoaded = true; });
  new ResizeObserver(() => map.resize()).observe(document.getElementById('map'));
  return map;
}
const whenMapLoaded = (map, fn) => { if (map.atlasLoaded) fn(); else map.once('style.load', fn); };

async function boot() {
  // With nothing linked, the map (style, tiles) starts while the data loads: it needs none of it, and the
  // start view is framed once both are there. A #place / #journey link waits, so its first frame is the link.
  const linked = parseHash(location.hash);
  const early = !linked.placeId && !linked.journeyId && !linked.hymnId && !linked.saintsId ? startMap() : null;
  // The core: every item without its card-only detail (js/core/lazy.js); the detail is fetched when shown.
  const { ds: core, files } = await loadCore(fetchJson);
  const ds = withContent(core);
  const loader = createDetailLoader(ds, fetchJson);
  console.log(
    `loaded: ${ds.places.length} places, ${ds.events.length} events, ${ds.journeys.length} journeys, ` +
    `${ds.hymns.length} hymns and ${ds.saints.length} 「성도들」 chapters on their cards`,
  );

  const index = buildIndex(ds);
  const sch = (ds.schematics || [])[0] || null;
  // Selection and view change together: a schematic journey/place opens the schematic, a mapped one the map.
  // F2 / F4: whole files fetched on first need (journey metrics with the first journey opened, temples with the
  // 「성전」 layer, a temple card or the search); each landing draws the views that show it again
  const docs = createDocLoader(fetchJson, () => bump());
  // F3 people: every person is in the core (names, eras, events) from the first frame; their text (summary,
  // story, sources) lands with data/people.json, which also carries the 후기의 선지자 / 여성들의 이야기 boxes' text
  // (above the store: people() runs while it is made)
  const LIST_FILES = DATA_FILES.people;
  const stopsMemo = new Map();
  const people = () => peopleIndex(ds.people);
  /** The person's events in time order with where each is shown (core/people.js personStops); [] while unknown. */
  const personStopsOf = (id) => {
    const idx = people();
    const p = idx && idx.byId.get(id);
    if (!p) return [];
    if (!stopsMemo.has(id)) stopsMemo.set(id, personStops(p, index, sch));
    return stopsMemo.get(id);
  };
  const surfaceCtx = {
    // F3: the view a person's event is shown in, and every era (the person view sets the filters aside)
    personView: (id, step) => { const idx = people(); return idx && idx.byId.has(id) ? stepView(personStopsOf(id), step, idx.byId.get(id)) : null; },
    collectionIds: ds.collections.map(c => c.id),
    journeyView: (id) => { const j = index.journeyById.get(id); return j ? (isSchematicJourney(j) ? 'schematic' : 'map') : null; },
    placeKind: (id) => { const p = index.placeById.get(id); return !p ? 'none' : p.coord ? 'map' : isSchematicPlace(sch, id) ? 'schematic' : 'none'; },
  };
  const fromHash = stateFromHash(location.hash, index, ds.collections.map(c => c.id));
  // a link past the person's last event (theirs may have changed since) opens on the last
  if (fromHash.personStep) fromHash.personStep = Math.max(0, Math.min(fromHash.personStep, personStopsOf(fromHash.selectedPersonId).length - 1));
  // (both read before the Back stack rewrites the address)
  // where the reader left the atlas, when a page that shows it in a frame opens it there again (core/resume.js)
  const left = isFramed(window) ? resumeIn(location.hash) : null;
  // what the link names that the atlas does not have
  const deadIn = (hash) => deadLink(hash, { index, person: (id) => people().byId.has(id) });
  const dead = deadIn(location.hash);
  // First visit (and nothing linked): the index opens on the start panel.
  const INTRO_KEY = 'scripture-atlas.intro.v1';
  let introSeen = isFramed(window);
  try { introSeen ||= localStorage.getItem(INTRO_KEY) === '1'; } catch { /* private mode */ }
  const intro = !introSeen && !fromHash.selectedPlaceId && !fromHash.selectedJourneyId && !fromHash.selectedTempleId && !fromHash.selectedPersonId && fromHash.surface !== 'schematic';
  const store = createStore(
    // the 「지도 설정·기호」 menu's switches start as the reader last set them (js/ui/prefs.js); a #temple= link turns 성전 on
    { ...initialState(ds), ...loadLayerPrefs(), ...left?.state, ...fromHash, intro, view: firstTab(fromHash) },
    { normalize: (next, patch, prev) => surfacePatch(next, patch, prev, surfaceCtx) },
  );
  const { act } = store;
  // the hash may name a journey drawn in the other view: let the rules settle it once
  act.settleView(surfaceCtx);
  // Card-only detail arrives per source file; the views that show it (place card, journey detail, player,
  // the 후기의 선지자 / 여성들의 이야기 boxes) re-render on `detail`. A failed file is fetched again only
  // when the reader asks (다시 시도), so an offline card never loops.
  const inflight = new Set();
  const bump = () => act.detailArrived();
  const need = (paths) => {
    const status = loader.status(paths);
    const key = paths.join('|');
    if (status === 'pending' && !inflight.has(key)) {
      inflight.add(key);
      // each file is drawn as it lands (the place's own text need not wait for a big events file), and a
      // failed one does not keep the others from being drawn (fix-wave m1, m4)
      const each = paths.map(p => loader.ensure([p]).then(bump, () => bump()));
      loader.ensure(paths).catch((err) => console.warn(err)).finally(() => Promise.all(each).then(() => { inflight.delete(key); bump(); }));
    }
    return status;
  };
  /** A view's key for its detail: the status, and how many files have landed (a late one redraws it). */
  const detailKey = (paths) => `${loader.status(paths)}:${loader.doneCount(paths)}`;
  const detailOf = (paths) => ({ status: need(paths), key: detailKey(paths), retry: () => { loader.retry(paths).catch(() => {}); need(paths); bump(); } });
  const journeyDetail = (j) => detailOf(journeyFiles(files, j));
  const personDetail = (id) => detailOf(personFiles(files, people().byId.get(id)));
  // F2 / F3 / F4 views: their modules come with their first use (dynamic import, review I2), not with the app;
  // sw.js precaches them all for offline use. Each landing draws what shows it again.
  // F2: core/metrics.js and ui/profile.js with the metrics file, as `lib` (both in: 'ready')
  const metricsLib = lazyModule(
    () => Promise.all([import('./core/metrics.js'), import('./ui/profile.js')]).then(([m, p]) => ({ ...m, profileEl: p.profileEl })),
    () => bump(),
    () => bump(),
  );
  const journeyMetrics = (j) => {
    if (!j || isSchematicJourney(j)) return null;
    const d = docs.need(METRICS_FILE);
    const lib = metricsLib.need();
    // the modules did not load: the journey says so, with 다시 시도 (fix-wave re-review)
    if (metricsLib.status() === 'failed') return { status: 'failed', entry: null, lib: null, retry: () => { retryModules(); bump(); } };
    if (d.status === 'ready' && !lib) return { status: 'pending', entry: null, lib: null };
    return { status: d.status, entry: d.status === 'ready' ? lib.journeyMetricsOf(d.data, j.id) : null, lib };
  };
  const templesDoc = () => docs.get(TEMPLES_FILE);
  // the study pages and topics by chapter and verse, with the first card or person opened (core/study.js)
  const studyDoc = () => docs.need(STUDY_FILE);
  // what a search reads beside the core, once the files are in: the one set for the results and the tabs' counts
  const searchDocs = () => { const t = templesDoc(); const idx = people(); return { temples: t.status === 'ready' ? t.data : null, people: idx ? idx.list : null, study: studyDoc().data }; };
  // the open journey's years, mapped stops and stop places: the temples drawn with it (core/temples.js
  // journeyTemples, oldTemplesOnMap)
  const journeyOf = (id) => {
    const j = index.journeyById.get(id);
    if (!j) return null;
    const stops = j.stops.map(st => index.placeById.get(st.placeId)).filter(p => p && p.coord);
    return { year: j.year, coords: stops.map(p => p.coord), placeIds: stops.map(p => p.id) };
  };
  // {status, key} with no fetch: that starts after the first frame
  const listDetail = () => ({ status: loader.status(LIST_FILES), key: detailKey(LIST_FILES) });
  // the 선지자 / 여성 boxes' note: 다시 시도 fetches the list text again (fix-wave m2)
  const listRetry = () => { loader.retry(LIST_FILES).catch(() => {}); need(LIST_FILES); bump(); };
  const colorById = new Map(ds.collections.map(c => [c.id, c.color]));
  const colorFor = (placeId, state) =>
    colorById.get(placeCollection(index, placeId, state)) || '#111111';
  const $ = (id) => document.getElementById(id);
  const scores = importanceScores(ds);
  const tierOf = (id) => placeTier(scores, id);

  // The start panel is shown once: leaving it (or opening a journey) ends it for good.
  store.subscribe((s) => {
    if (s.intro && s.selectedJourneyId) { act.endIntro(); return; }
    if (!s.intro && intro) { try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* private mode */ } }
  });

  // Layout attributes first, so every later subscriber sees the panels already in place.
  store.subscribe(applyLayout);
  applyLayout(store.get());

  const map = early || startMap();
  mountOfflineNote(map, $('stage'));
  {
    // A #place / #journey link shows its view from the first frame, not only once the style and the
    // first tiles have loaded (the load handler below then frames it again with the final layout).
    const view = linkedView(store.get(), index);
    if (view && view.camera) map.jumpTo(view.camera);
    else if (view && view.bounds) {
      const cam = map.cameraForBounds(view.bounds, { padding: mapPadding(), maxZoom: 11 });
      if (cam) map.jumpTo(cam);
    } else if (left?.camera) map.jumpTo(left.camera);
  }
  // Graticule ticks and the scale cartouche (wide screens); the start view carries the plate title.
  const chrome = mountChrome(map, {
    free: () => mapPadding(0),
    enabled: () => !isMobile() && store.get().surface === 'map',
    title: () => {
      const s = store.get();
      if (!s.intro || s.selectedPlaceId || s.selectedJourneyId) return null;
      // the plate title belongs to the plate: only while the Bible lands fill the view
      const c = map.getCenter();
      const onPlate = map.getZoom() >= 3.3 && c.lng > 12 && c.lng < 55 && c.lat > 22 && c.lat < 46;
      return onPlate ? ['제1도', '지중해와 근동', '구약과 신약의 땅'] : null;
    },
  });
  store.subscribe(() => chrome.update());
  new ResizeObserver(() => chrome.update()).observe(document.getElementById('stage'));

  let browse = null;
  let enterSchematic = null;
  // phones have no edge cue on the map: the schematic's permanent way in is this row in the drawer (owner,
  // Task 43) — under the filters, or in the head row on a phone held sideways
  const schRowEl = (cls) => {
    const b = el('button', { class: cls, type: 'button' }, [el('span', { text: '몰몬경 개략도' }), el('span', { 'aria-hidden': 'true', text: '›' })]);
    b.addEventListener('click', () => { if (enterSchematic) enterSchematic({}); });
    return b;
  };
  const top = renderTopbar($('topbar'), ds, index, store, { onSearchKey: (e) => !!browse && browse.searchKey(e), people, searchDocs });
  const { layersSlot } = top;
  // by key: past the top bar and the list, to the map (or the plate) — seen while it has the focus
  $('topbar').prepend(el('button', { class: 'skip', type: 'button', text: '지도로 건너뛰기', onclick: () => {
    const to = store.get().surface === 'schematic' ? $('schematic').querySelector('button, [tabindex="0"]') : map.getCanvas();
    if (to) to.focus();
  } }));
  // Phones: the list (tabs, filters, lists, search results) is a drawer from the left over the full map.
  const listDrawer = mountListDrawer({
    stage: $('stage'), topbar: $('topbar'), button: top.listBtn, search: top.search, store,
    head: [modesEl(ds, index, store, 'modes--drawer', { people, searchDocs }), ...(sch ? [schRowEl('ldr__sch ldr__sch--head')] : [])], onPick: top.fold,
  });
  // Back closes the innermost layer (drawer, card, player, journey, schematic), as Esc does
  const back = mountBackStack({ store, index, sch, ctx: surfaceCtx, collectionIds: ds.collections.map(c => c.id) });
  back.setList(listDrawer);
  listDrawer.setOnToggle(back.sync);
  // F5 「사용법」: the first-visit guide (js/ui/howto.js), pointing at Jerusalem on the map step; opened from
  // the closed menu list, the focus comes back to the menu button
  const jerusalem = index.placeById.get('jerusalem');
  // F1 a name's popover in a card and F5 the guide share the Back stack's one popover slot, so only one is
  // open at a time and one Back closes just that one: each closes the other as it opens
  let kings = null;
  const howto = mountHowTo({
    map, place: jerusalem && jerusalem.coord, onToggle: back.sync, onOpen: () => { if (kings && kings.isOpen()) kings.close(); },
    fallback: () => (isMobile() ? top.listBtn : $('topbar').querySelector('.search__input')),
  });
  // wide screens: 「사용법」 in the top bar, left of 「지도 설정·기호」, always there (the start panel's link goes with the panel)
  top.howtoSlot.append(howto.link('top__howto', { label: '사용법' }));
  kings = kingsLayer(() => {
    if (kings && kings.isOpen() && howto.layer.isOpen()) howto.layer.close({ reason: 'skip' });
    back.sync();
  });
  back.setPop({
    isOpen: () => kings.isOpen() || howto.layer.isOpen(),
    close: (o) => { howto.layer.close(o); kings.close(o); },
  });
  browse = renderBrowse($('index'), ds, index, store, {
    map, sch, journeyDetail, personDetail, listDetail, listRetry, openList: () => listDrawer.open(), journeyMetrics, templesDoc, studyDoc, searchDocs,
    people, personStops: personStopsOf, stepBack: () => back.back(), howto,
  });
  renderRuler($('ruler'), ds, index, store);
  {
    // the list part of the index moves into the drawer on phones, back above the journey detail elsewhere
    const browseEl = $('index').querySelector('.browse');
    const jdEl = $('index').querySelector('.jd');
    // phones: one row over the list, 「몰몬경 개략도」 and (F5) 「사용법 다시 보기」 — for that the list closes first and stays closed
    browseEl.insertBefore(el('div', { class: 'ldr__links' }, [
      sch ? schRowEl('ldr__sch') : null,
      howto.link('ldr__howto', { arrow: true, before: () => listDrawer.close({ restore: false }) }),
    ]), browseEl.querySelector('.abc'));
    // (moved into the drawer, the list is drawn even behind an open journey: draw it now, not at the next change)
    // on phones #index holds only the journey detail; the drawer is the list
    const placeList = () => {
      if (isMobile()) { listDrawer.body.append(browseEl); browse.refresh(); $('index').setAttribute('aria-label', '여정 상세'); }
      else { $('index').insertBefore(browseEl, jdEl); $('index').setAttribute('aria-label', '여정과 장소 목록'); }
    };
    onMobileChange(placeList);
    placeList();
  }

  // Phones: whenever the start panel shows (store.intro: nothing linked), it is the start screen — open the
  // drawer that holds it. Deep links (#place, #journey, #view) leave the map full-screen.
  // The check runs again on that frame: a link that arrived meanwhile (a hash change while the page booted)
  // has opened a card or a journey, and the drawer must not cover it — `intro` alone stays true for a card.
  const startScreen = (s) => s.intro && !s.selectedPlaceId && !s.selectedJourneyId && !s.selectedTempleId && !s.selectedPersonId && s.surface === 'map' && !/[#&](place|journey|view|hymn|saints|temple|person)=/.test(location.hash);
  // (a link that led nowhere is told so over the map, which the drawer would cover)
  const openStart = () => { if (isMobile() && !dead && startScreen(store.get())) listDrawer.open(); };
  if (!isFramed(window) && howto.wanted()) {
    // F5 a plain first visit: the guide, over the framed start view; on phones the start drawer waits for it
    // to end (시작하기 or 건너뛰기) and then opens as it would have — or, when the guide's module does not come
    // (failed, or not in within a few seconds: js/ui/howto.js), at once without it
    let shown = false;
    const show = () => { if (!shown) { shown = true; howto.autoShow(() => setTimeout(openStart, 0)); } };
    whenMapLoaded(map, () => requestAnimationFrame(show));
    setTimeout(show, 4000); // the map is slow (or offline): the guide all the same
  } else if (isMobile() && startScreen(store.get())) requestAnimationFrame(openStart);

  // ---------- mobile sheet: grab handle, then the same panels as desktop (the list is in the drawer) ----------
  const sheet = $('sheet');
  const grab = el('button', { class: 'sheet__grab', type: 'button' });
  const sheetBody = el('div', { class: 'sheet__body' });
  sheet.append(grab, sheetBody);
  // Tab order on wide screens (UI audit, UX 15): the index (visually first), the map, then the card, the
  // player and the ruler. On phones the sheet shows one of them at a time, so their order there is moot.
  mountResponsive($('stage'), [
    [$('index'), sheetBody, $('map')], [$('drawer'), sheetBody], [$('player'), sheetBody], [$('ruler'), sheetBody],
  ]);
  $('ruler').classList.add('peek-end');
  mountSheet({ sheet, grab, topbar: $('topbar') });
  // The layers button sits in the top bar; on phones it floats over the map, top right.
  const layers = createLayers({ store, map, places: ds.places, index, templesDoc, colors: colorById });
  mountResponsive(layersSlot, [[layers, $('map-tools')]]);

  // ---------- map ----------
  // Task 66: the temples of old follow the 「성전」 switch and the open journey too, and step back for a rebuilt
  // temple of today the 「성전」 layer draws on their site (so the temples file's arrival counts)
  // (and the open temple card: with a journey open, the 「성전」 layer keeps it drawn — core/temples.js journeyTemples)
  const FILTER_KEYS = ['collections', 'yearRange', 'query', 'queryLive', 'temples', 'selectedJourneyId', 'selectedTempleId'];
  let lastFilters = null;
  function onPlaceClick(id) {
    act.placeFromMap(id);
  }
  /** The temples of old drawn now (core/temples.js oldTemplesOnMap). */
  function oldTemplesShown(state) {
    const journey = state.selectedJourneyId ? journeyOf(state.selectedJourneyId) : null;
    const doc = templesDoc();
    const drawn = doc.status === 'ready' ? new Set(layerTemples(doc.data, state, { journey }).map(t => t.id)) : null;
    const siteTemple = (id) => (index.placeById.get(id) || {}).templeId || null;
    return oldTemplesOnMap(ds.places, state, { journey, drawn, siteTemple });
  }
  // while a search is in use the map shows the places of its results, the topics' among them (core/search.js)
  const answersFor = (f) => ((f.query || '').trim() ? searchAll(index, ds, f, searchDocs()) : null);
  const placesFor = (s) => { const f = mapFilterState(s); return visiblePlaces(index, ds, f, answersFor(f)); };
  function renderMap(state) {
    const filters = [...FILTER_KEYS.map(k => state[k]), templesDoc().status, (mapFilterState(state).query || '').trim() ? studyDoc().status : ''];
    if (lastFilters && filters.every((v, i) => v === lastFilters[i])) return;
    lastFilters = filters;
    // after a search pick the query keeps filtering the list only: the picked place keeps its surroundings
    const mapped = placesFor(state).mapped;
    const stops = state.selectedJourneyId ? new Set((journeyOf(state.selectedJourneyId) || { placeIds: [] }).placeIds) : null;
    const marks = oldTempleMarks(mapped, oldTemplesShown(state), stops);
    setPlaces(map, mapped, (id) => colorFor(id, state), onPlaceClick, tierOf, (id) => scores.get(id) || 0, marks);
  }
  store.subscribe(renderMap);
  renderMap(store.get());
  mountSearchMap({
    store, map,
    // what the search put on the map: its places, and its temples while their layer is on
    coordsFor: (s) => [
      ...placesFor(s).mapped.map(p => p.coord),
      ...(s.temples ? (answersFor(s) || { rows: [] }).rows.filter(r => r.type === 'temple').map(r => r.coord) : []),
    ],
  });
  let lastSelected;
  let lastSat = false;
  store.subscribe((state) => {
    if (state.selectedPlaceId !== lastSelected) {
      lastSelected = state.selectedPlaceId;
      setSelectedPlace(map, lastSelected);
    }
    if (state.satellite !== lastSat) { lastSat = state.satellite; setSatellite(map, state.satellite); }
  });
  setSelectedPlace(map, store.get().selectedPlaceId);

  // ---------- place drawer ----------
  const drawer = $('drawer');
  // 'detail': this card's own files' status, so detail arriving for anything else leaves the card (and its
  // video frames) alone
  // A new focus alone (another hymn picked on the same card) moves the highlight and scrolls: the card is
  // not drawn again, so its video frames do not reload.
  // The search text is not among them: the card shows the same rows whatever is typed, so typing and then
  // picking a hymn or chapter on the open card (Task 62) leaves it as it is — its rows as the reader left them.
  const DETAIL_KEYS = ['selectedPlaceId', 'selectedJourneyId', 'collections', 'yearRange', 'surface', 'detail'];
  const cardFiles = (state) => (state.selectedPlaceId ? placeCardFiles(files, index, state.selectedPlaceId, state.selectedJourneyId) : []);
  let lastDetail = null;
  // A hymn or 「성도들」 pick (Task 54) scrolls the card to its section; again as text above it arrives, until
  // the card's detail is all in (then the reader's own scrolling is left alone). On phones the sheet opens to
  // half first; for a moment after a pick, the sheet settling (which may reset the card) scrolls it again.
  let focusDone = null;
  let focusLive = null;
  let focusUntil = 0;
  let focusOpens = 0; // times the sheet was opened to half for this pick (at most twice: the reader may fold it again)
  // said through the stage's live region (ui/surface.js) once per pick
  const focusName = (f) => {
    if (f.kind === 'hymn') { const h = index.hymnById.get(f.id); return h ? `찬송가 「${h.titleKo}」` : ''; }
    if (f.kind === 'event') { const e = index.eventById && index.eventById.get(f.id); return e ? `사건 「${e.title}」` : ''; }
    const c = index.saintsById.get(f.id);
    return c ? `「성도들」 ${c.volume}권 ${c.chapter}장 「${c.titleKo}」` : '';
  };
  function say(text) {
    const live = $('stage') && $('stage').querySelector(':scope > [role="status"]');
    if (live && text) live.textContent = text;
  }
  const announce = (name) => { if (name) say(`${name}(으)로 이동했습니다`); };
  /** The row `f` names on the open card, opened and marked (null: not on it). `take`: give it the keyboard focus. */
  function markFocus(card, f, take = true) {
    const target = card && card.querySelector(`[data-focus="${f.kind}:${CSS.escape(f.id)}"]`);
    if (!target) return null;
    // a folded row (ui/collapse.js), and any row holding it (a hymn inside its event), opens to show it
    openRowTo(target);
    for (const t of card.querySelectorAll('.is-focus')) if (t !== target) { t.classList.remove('is-focus'); t.removeAttribute('aria-current'); }
    target.classList.add('is-focus');
    // keyboard and screen-reader users land on it too: focusable, marked, and focused without a jump
    target.setAttribute('aria-current', 'true');
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    if (take && document.activeElement !== target) target.focus({ preventScroll: true });
    return target;
  }
  function scrollCardTo(f) {
    const card = drawer.querySelector('.drawer__card');
    const target = markFocus(card, f);
    if (!target) return false;
    const nav = card.querySelector('.snav');
    const offset = nav ? nav.getBoundingClientRect().height : 0;
    card.scrollTop += target.getBoundingClientRect().top - card.getBoundingClientRect().top - offset - 8;
    return true;
  }
  function scrollToFocus(state, status) {
    const f = state.cardFocus;
    if (!f || f === focusDone) return;
    const fresh = f !== focusLive;
    if (fresh) { focusLive = f; focusUntil = performance.now() + 2000; focusOpens = 0; }
    if (!scrollCardTo(f)) { focusDone = f; return; }
    if (fresh) announce(focusName(f));
    if (isMobile() && getSheet() === 'peek' && focusOpens < 2) { focusOpens++; setSheet('half'); }
    if (status !== 'pending') focusDone = f;
  }
  addEventListener('sheet:snap', () => {
    const f = store.get().cardFocus;
    if (!f || f !== focusLive || performance.now() > focusUntil) return;
    if (isMobile() && getSheet() === 'peek') {
      // the place card's own snap (peek) came after the pick: open it once more, and its snap scrolls again
      if (focusOpens < 2) { focusOpens++; setSheet('half'); }
      return;
    }
    scrollCardTo(f);
  });
  const sayDead = mountLinkNote($('stage'), store);
  // ui/temple.js (the card and the layer) with the first need of the temples (core/temples.js templesNeeded, below);
  // its layer is mounted when it lands, after boot has run (so showTemple, further down, is there)
  const templeUi = lazyModule(() => import('./ui/temple.js'), (m) => {
    m.mountTempleLayer({
      store, map, docs, file: TEMPLES_FILE, show: showTemple,
      // a temple-place drawn now (the place layer's own list) stands for its temple; the open temple never does
      standIns: (s) => templeStandIns(placesFor(s).mapped, s.selectedTempleId),
      // the open journey's years and mapped stops: the layer keeps only its own temples
      journeyOf,
      // the open person's years and mapped places, likewise (null until the people's file is in)
      personOf: (id) => (people() && people().byId.get(id) ? personTempleScope(personStopsOf(id)) : null),
      onUnknown: () => sayDead('temple'),
    });
    lastTemple = null;
    renderDrawer(store.get());
  }, () => { lastTemple = null; renderDrawer(store.get()); });
  // F4: a temple card takes the drawer when one is open (a place card and a temple card never show together)
  let lastTemple = null;
  let saidTemple = null; // the temple card last announced
  function renderTempleDrawer(state) {
    const doc = templesDoc();
    const ui = templeUi.need();
    const key = `${state.selectedTempleId}|${doc.status}|${templeUi.status()}`;
    if (key === lastTemple) return;
    lastTemple = key;
    const temple = doc.status === 'ready' ? templeOf(doc.data, state.selectedTempleId) : null;
    if (!ui) drawer.replaceChildren(drawerBar('성전', null, () => act.closeTemple(), '성전 카드 닫기', { copy: false }), el('div', { class: 'drawer__card' }, [moduleNote(templeUi, () => renderDrawer(store.get()))]));
    else ui.renderTempleCard(drawer, { temple, doc, store, people: people(), retry: () => docs.ensure(TEMPLES_FILE).catch(() => {}) });
    // the card opens far down the tab order (a search pick leaves the focus in the search box): said through
    // the stage's live region once per temple (review M8; a person picked is said by its own, browse/person.js)
    if (temple && saidTemple !== temple.id) { saidTemple = temple.id; say(`${temple.nameKo} 카드를 열었습니다`); }
    const card = drawer.querySelector('.drawer__card');
    if (card) card.scrollTop = 0;
    if (isMobile() && getSheet() === 'peek') setSheet('half');
  }
  function renderDrawer(state) {
    if (state.selectedTempleId && !state.selectedPlaceId) { lastDetail = null; renderTempleDrawer(state); return; }
    lastTemple = null;
    saidTemple = null;
    const keys = DETAIL_KEYS.map(k => (k === 'detail' ? `${detailKey(cardFiles(state))}|${state.selectedPlaceId ? studyDoc().status : ''}` : state[k]));
    if (lastDetail && keys.every((v, i) => v === lastDetail[i])) {
      if (state.selectedPlaceId && state.cardFocus !== focusLive && state.cardFocus) scrollToFocus(state, detailOf(cardFiles(state)).status);
      return;
    }
    const placeChanged = !lastDetail || lastDetail[0] !== state.selectedPlaceId;
    // only the detail (or the people file, whose names become buttons) arrived: the same card, filled in
    // where the reader is — its rows as they were, the row a pick or a link went to still marked
    const onlyDetail = !placeChanged && keys.every((v, i) => v === lastDetail[i] || DETAIL_KEYS[i] === 'detail');
    lastDetail = keys;
    if (state.selectedPlaceId) {
      const was = onlyDetail ? drawer.querySelector('.drawer__card') : null;
      const top = was ? was.scrollTop : 0;
      // rows the reader opened or folded while the detail was on its way stay so when it lands (fix-wave m4)
      const opened = was ? rowStates(was) : null;
      // the keyboard focus was in the card (the row a pick went to, a control the reader was on): it comes back
      // to the focus row after the redraw; focus anywhere else (the search box, the map) is left where it is
      const focusIn = !!was && was.contains(document.activeElement);
      const detail = detailOf(cardFiles(state));
      renderDetail(drawer, state.selectedPlaceId, ds, index, store, { sch, detail, people: people(), study: studyDoc().data, showPlace: (id) => { if (mapReady) showLinkedPlace(id, 600); } });
      if (was) {
        const card = drawer.querySelector('.drawer__card');
        if (card) { restoreRows(card, opened); card.scrollTop = top; }
        if (card && state.cardFocus && state.cardFocus === focusDone) markFocus(card, state.cardFocus, focusIn);
      }
      // said once a card, as a temple's is; not while a person's events are stepped through (their view says each)
      if (placeChanged && !state.selectedPersonId) { const p = index.placeById.get(state.selectedPlaceId); if (p) say(`${p.nameKo} 카드를 열었습니다`); }
      if (placeChanged) {
        const card = drawer.querySelector('.drawer__card');
        if (card) card.scrollTop = 0;
        if (isMobile() && getSheet() === 'peek') setSheet('half');
      }
      scrollToFocus(state, detail.status);
    } else drawer.replaceChildren();
  }
  store.subscribe(renderDrawer);
  renderDrawer(store.get());

  // ---------- F4 temples ----------
  // a temple opened from a link, the search or Back comes to the middle of the free map
  const frameTemple = snapFramer();
  const showTemple = (t) => {
    if (store.get().surface !== 'map') return false;
    // phones: the card's sheet is still rising; framed again in the map it leaves free
    frameTemple(
      () => map.easeTo(freeCamera({ center: t.coord, zoom: Math.max(map.getZoom(), 6), duration: map.atlasLoaded ? 600 : 0 }, mapPadding())),
      () => store.get().selectedTempleId === t.id,
    );
    return true;
  };
  const wantTemples = (s) => { if (templesNeeded(s)) templeUi.need(); };
  store.subscribe(wantTemples);
  wantTemples(store.get());

  // ---------- F3 people ----------
  // ui/person.js (the badges on the map) with the first person opened
  let personLayer = null; // its camera(): where the open person's event is framed (ui/surface.js, leaving the plate)
  const personUi = lazyModule(() => import('./ui/person.js'), (m) => { personLayer = m.mountPersonLayer({
    store, map, people, need: () => need(LIST_FILES), personStops: personStopsOf,
    colorOf: (p) => colorById.get(p.collections[0]) || '#111111', linked: fromHash.selectedPersonId || null,
  }); });
  const wantPerson = (s) => { if (s.selectedPersonId) personUi.need(); };
  store.subscribe(wantPerson);
  wantPerson(store.get());

  // ---------- Book of Mormon schematic (SVG, not a map) ----------
  // F3: on the schematic, the open person's event (when it is there and no card is open) is the place in focus
  const personFocus = () => {
    const s = store.get();
    const t = s.selectedPersonId ? personStopsOf(s.selectedPersonId)[s.personStep || 0] : null;
    return t && t.view === 'schematic' ? t.place.id : null;
  };
  const schematicView = sch ? createSchematicView($('schematic'), { ds, index, sch, store, personFocus, places: placesFor }) : null;
  renderPlayer($('player'), ds, index, store, map, { schematic: schematicView, sch, journeyDetail, journeyMetrics });
  if (schematicView) {
    const SCH_KEYS = ['selectedPlaceId', 'selectedJourneyId', 'view', 'collections', 'yearRange', 'query', 'queryLive', 'bridge', 'selectedPersonId', 'personStep', 'detail'];
    let lastSch = null;
    let pending = 0;
    // Panels move with the layout attributes first; measure the free area on the next frame.
    const schedule = () => { if (!pending) pending = requestAnimationFrame(() => { pending = 0; schematicView.render(); }); };
    store.subscribe((s) => {
      const keys = SCH_KEYS.map(k => s[k]);
      if (lastSch && keys.every((v, i) => v === lastSch[i])) return;
      lastSch = keys;
      schedule();
    });
    new ResizeObserver(schedule).observe($('stage'));
    addEventListener('sheet:snap', schedule);
    new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ['data-sheet', 'data-place', 'data-player', 'data-journey'] });
    if (document.fonts) document.fonts.ready.then(schedule);
    const surface = mountSurface({ store, index, sch, map, view: schematicView, stage: $('stage'), ctx: surfaceCtx, personCamera: () => (personLayer ? personLayer.camera() : null) });
    // Zoomed out over the Americas, a portal on the world map leads into the schematic.
    mountPortal({ store, index, map, enter: surface.enter });
    enterSchematic = surface.enter;
  }

  // Phones: after the sheet settles on a snap, the selected place is re-centred in the map left free.
  let reframe = 0;
  addEventListener('sheet:snap', () => {
    clearTimeout(reframe);
    reframe = setTimeout(() => {
      const s = store.get();
      if (!isMobile() || s.surface !== 'map' || s.selectedJourneyId || !s.selectedPlaceId) return;
      const p = index.placeById.get(s.selectedPlaceId);
      if (p && p.coord) map.easeTo(freeCamera({ center: p.coord, duration: 400 }, mapPadding()));
    }, 120);
  });

  // Esc closes the innermost layer: place card, then player, then journey. On phones a full sheet first
  // folds to half.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const t = e.target;
    if (t && ['INPUT', 'TEXTAREA'].includes(t.tagName) && t.value) return;
    if (listDrawer.isOpen()) { listDrawer.close(); return; }
    if (isMobile() && getSheet() === 'full') { setSheet('half'); return; }
    // card, player, journey; nothing left open on the plate: Escape leaves it, folding back to the map (as
    // 「← 세계 지도로」), not while it is still unfolding
    const zooming = document.documentElement.classList.contains('surface-zoom-in');
    // a stacked person or journey (a name tapped, a journey from a person card): one step Back, to what it was
    // opened over
    if (closesStacked(store.get()) && back.back()) return;
    act.closeInnermost({ zooming });
  });

  // A `#place=<id>` link shows that place on the map, on startup and when the hash changes later.
  let mapReady = false;
  function showLinkedPlace(id, duration) {
    const cam = store.get().surface === 'map' ? placeCamera(index.placeById.get(id), map.getZoom()) : null;
    if (cam) map.easeTo(freeCamera({ ...cam, duration }, mapPadding()));
  }
  addEventListener('hashchange', (e) => {
    // (the Back stack has already put the address right: the link typed is in the event)
    sayDead(deadIn(new URL(e.newURL || location.href).hash));
    const { placeId, journeyId, templeId, personId } = parseHash(location.hash);
    // F3 a #person= link typed in: that person (an unknown id closes once data/people.json is in)
    if (personId && !journeyId && !placeId) { if (store.get().selectedPersonId !== personId) act.personFromLink(personId); return; }
    // F4 a #temple= link typed in: its card, over a linked journey too (the layer brings it into view once
    // the file is in)
    if (templeId && !placeId) { if (store.get().selectedTempleId !== templeId) act.templeFromLink(templeId); return; }
    if (!placeId || journeyId || !index.placeById.has(placeId)) return;
    if (store.get().selectedPlaceId !== placeId) act.placeFromLink(placeId);
    // before the first load the startup framing below shows the selected place
    if (mapReady) showLinkedPlace(placeId, 600);
  });

  // First view: the Bible lands, framed inside the area the panels leave free.
  whenMapLoaded(map, () => {
    mapReady = true;
    // A journey picked before the style finished loading has already framed the map.
    const s = store.get();
    if (s.selectedJourneyId) return;
    // a #person= link: framed by the person layer at its event (ui/person.js)
    if (s.selectedPersonId) return;
    // a #temple= link: framed by the temple layer once its file is in (ui/temple.js)
    if (s.selectedTempleId && !s.selectedPlaceId) {
      const d = templesDoc();
      const t = d.status === 'ready' ? templeOf(d.data, s.selectedTempleId) : null;
      if (t) map.easeTo(freeCamera({ center: t.coord, zoom: Math.max(map.getZoom(), 6), duration: 0 }, mapPadding()));
      return;
    }
    if (s.selectedPlaceId && placeCamera(index.placeById.get(s.selectedPlaceId))) { showLinkedPlace(s.selectedPlaceId, 0); return; }
    if (s.selectedPlaceId || left?.camera) return;
    // (on phones the sheet may still be at the height it starts from, half the screen: framed again once it has settled)
    const since = performance.now();
    snapFramer()(() => map.fitBounds(homeBounds(), { padding: mapPadding(16), duration: 0 }), () => {
      const now = store.get();
      return performance.now() - since < 2000 && !now.selectedPlaceId && !now.selectedJourneyId && !now.selectedPersonId && !now.selectedTempleId;
    });
  });

  // The page that shows the atlas in a frame is told where the reader is (js/host.js): not while the map moves, nor before
  // its first view is framed. A view as it is found needs no words, so it is framed anew for the window of the day.
  const isFirstView = ({ lng, lat }, zoom) => {
    const first = map.cameraForBounds(homeBounds(), { padding: mapPadding(16) });
    return !!first && Math.abs(first.zoom - zoom) < 0.01 && Math.abs(first.center.lng - lng) < 0.01 && Math.abs(first.center.lat - lat) < 0.01;
  };
  const placeNow = () => {
    if (!mapReady || map.isMoving()) return null;
    const center = map.getCenter().wrap();
    const zoom = map.getZoom();
    const camera = isFirstView(center, zoom) ? null : { lng: center.lng, lat: center.lat, zoom };
    return `${location.origin}${location.pathname}${resumeHash(store.get(), camera, ds.collections.map(c => c.id))}`;
  };
  const moved = () => sayPlace(placeNow);
  store.subscribe(moved);
  map.on('moveend', moved);
  whenMapLoaded(map, moved);

  // The list boxes' text (후기의 선지자, 여성들의 이야기) once the first frame is drawn; their rows and counts
  // come from the core.
  // F3: the people too, so the names in the cards' event text can be tapped
  requestAnimationFrame(() => setTimeout(() => { need(LIST_FILES); }, 0));
  mountFocusKeeper(store);
  // the tab names what is open (js/core/title.js)
  const nameOf = (x) => (x ? x.nameKo || x.title : undefined);
  const names = {
    place: (id) => nameOf(index.placeById.get(id)), journey: (id) => nameOf(index.journeyById.get(id)), person: (id) => nameOf(people().byId.get(id)),
    temple: (id) => { const d = templesDoc(); return d.status === 'ready' ? nameOf(templeOf(d.data, id)) : undefined; },
  };
  const retitle = (s) => { const t = titleFor(s, names); if (document.title !== t) document.title = t; };
  store.subscribe(retitle);
  retitle(store.get());
  sayDead(dead);
  endNotice();
}

/** The app is up, or says for itself what went wrong: the page's own notice (index.html #boot) goes. */
function endNotice() {
  const n = document.getElementById('boot');
  if (n) n.remove();
}

function showFailure(message) {
  endNotice();
  const stage = document.getElementById('stage') || document.body;
  const retry = el('button', { class: 'boot-fail__retry', type: 'button', text: '다시 시도' });
  retry.addEventListener('click', () => location.reload());
  stage.replaceChildren(el('div', { class: 'boot-fail', role: 'alert' }, [
    el('h1', { class: 'boot-fail__title', text: '경전 지도' }),
    el('p', { class: 'boot-fail__msg', text: message }),
    retry,
  ]));
}

try {
  if (typeof maplibregl === 'undefined') {
    showFailure('지도 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.');
  } else {
    await boot();
  }
} catch (err) {
  console.error(err);
  showFailure('데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
}
