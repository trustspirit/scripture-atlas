import { loadAll } from './core/load.js';
import { buildIndex, placeCollection, visiblePlaces, withContent } from './core/query.js';
import { createMap, setPlaces, setSelectedPlace, setSatellite } from './map/map.js';
import { createStore, initialState } from './ui/state.js';
import { renderTopbar, modesEl } from './ui/topbar.js';
import { renderBrowse } from './ui/browse.js';
import { renderRuler } from './ui/ruler.js';
import { renderDetail } from './ui/detail.js';
import { renderPlayer } from './ui/player.js';
import { applyLayout, mountResponsive, mapPadding } from './ui/layout.js';
import { getSheet, setSheet, isMobile, mountSheet } from './ui/sheet.js';
import { el } from './ui/dom.js';
import { createLayers } from './ui/layers.js';
import { mountChrome } from './map/chrome.js';
import { surfacePatch, settleInitial } from './core/surface.js';
import { isSchematicJourney, isSchematicPlace } from './core/schematic.js';
import { createSchematicView } from './ui/schematic.js';
import { mountSurface, stateFromHash } from './ui/surface.js';
import { mountPortal } from './ui/portal.js';
import { parseHash, placeCamera, linkedView } from './core/hash.js';
import { importanceScores, importanceTier } from './core/symbols.js';
import { registerServiceWorker } from './ui/pwa.js';
import { mountOfflineNote } from './ui/offline.js';

async function boot() {
  const ds = withContent(await loadAll(async p => {
    const r = await fetch(p);
    if (!r.ok) throw new Error(`failed to load ${p}: HTTP ${r.status}`);
    return r.json();
  }));
  console.log(
    `loaded: ${ds.places.length} places, ${ds.events.length} events, ${ds.journeys.length} journeys, ` +
    `${ds.hymns.length} hymns, ${ds.saints.length} saints`,
  );

  const index = buildIndex(ds);
  const sch = (ds.schematics || [])[0] || null;
  // Selection and view change together: a schematic journey/place opens the schematic, a mapped one the map.
  const surfaceCtx = {
    journeyView: (id) => { const j = index.journeyById.get(id); return j ? (isSchematicJourney(j) ? 'schematic' : 'map') : null; },
    placeKind: (id) => { const p = index.placeById.get(id); return !p ? 'none' : p.coord ? 'map' : isSchematicPlace(sch, id) ? 'schematic' : 'none'; },
  };
  const fromHash = stateFromHash(location.hash, index);
  // First visit (and nothing linked): the index opens on the start panel.
  const INTRO_KEY = 'scripture-atlas.intro.v1';
  let introSeen = false;
  try { introSeen = localStorage.getItem(INTRO_KEY) === '1'; } catch { /* private mode */ }
  const intro = !introSeen && !fromHash.selectedPlaceId && !fromHash.selectedJourneyId && fromHash.surface !== 'schematic';
  const store = createStore(
    { ...initialState(ds), ...fromHash, intro, view: fromHash.selectedPlaceId && !fromHash.selectedJourneyId ? 'places' : 'journeys' },
    { normalize: (next, patch, prev) => surfacePatch(next, patch, prev, surfaceCtx) },
  );
  {
    // the hash may name a journey drawn in the other view: let the rules settle it once
    const fix = settleInitial(store.get(), surfaceCtx);
    if (fix) store.set(fix);
  }
  const colorById = new Map(ds.collections.map(c => [c.id, c.color]));
  const colorFor = (placeId, state) =>
    colorById.get(placeCollection(index, ds, placeId, state)) || '#111111';
  const $ = (id) => document.getElementById(id);
  const scores = importanceScores(ds);
  const tierOf = (id) => importanceTier(scores.get(id) || 0);

  // The start panel is shown once: leaving it (or opening a journey) ends it for good.
  store.subscribe((s) => {
    if (s.intro && s.selectedJourneyId) { store.set({ intro: false }); return; }
    if (!s.intro && intro) { try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* private mode */ } }
  });

  // Layout attributes first, so every later subscriber sees the panels already in place.
  store.subscribe(applyLayout);
  applyLayout(store.get());

  const map = createMap('map');
  mountOfflineNote(map, $('stage'));
  {
    // A #place / #journey link shows its view from the first frame, not only once the style and the
    // first tiles have loaded (the load handler below then frames it again with the final layout).
    const view = linkedView(store.get(), index);
    if (view && view.camera) map.jumpTo(view.camera);
    else if (view && view.bounds) {
      const cam = map.cameraForBounds(view.bounds, { padding: mapPadding(), maxZoom: 11 });
      if (cam) map.jumpTo(cam);
    }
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
      return onPlate ? ['제1도', '지중해와 근동', '구약전서와 신약전서의 땅'] : null;
    },
  });
  store.subscribe(() => chrome.update());
  new ResizeObserver(() => chrome.update()).observe(document.getElementById('stage'));

  let browse = null;
  const { layersSlot } = renderTopbar($('topbar'), ds, index, store, { onSearchKey: (e) => !!browse && browse.searchKey(e), isMobile });
  browse = renderBrowse($('index'), ds, index, store, { map, sch });
  renderRuler($('ruler'), ds, index, store);

  // ---------- mobile sheet: grab handle + view switch, then the same panels as desktop ----------
  const sheet = $('sheet');
  const grab = el('button', { class: 'sheet__grab', type: 'button' });
  const sheetBody = el('div', { class: 'sheet__body' });
  const sheetModes = modesEl(ds, index, store, 'modes--sheet');
  sheetModes.classList.add('peek-end');
  sheet.append(grab, sheetModes, sheetBody);
  mountResponsive($('stage'), [
    [$('ruler'), sheetBody], [$('index'), sheetBody], [$('drawer'), sheetBody], [$('player'), sheetBody],
  ]);
  mountSheet({ sheet, grab, topbar: $('topbar') });
  // The layers button sits in the top bar; on phones it floats over the map, top right.
  const layers = createLayers({ store, map, places: ds.places });
  mountResponsive(layersSlot, [[layers, $('map-tools')]]);

  // ---------- map ----------
  const FILTER_KEYS = ['collections', 'yearRange', 'query'];
  let lastFilters = null;
  function onPlaceClick(id) {
    const s = store.get();
    store.set({ selectedPlaceId: id, player: false, ...(s.selectedJourneyId ? {} : { view: 'places' }) });
  }
  function renderMap(state) {
    const filters = FILTER_KEYS.map(k => state[k]);
    if (lastFilters && filters.every((v, i) => v === lastFilters[i])) return;
    lastFilters = filters;
    setPlaces(map, visiblePlaces(index, ds, state).mapped, (id) => colorFor(id, state), onPlaceClick, tierOf);
  }
  store.subscribe(renderMap);
  renderMap(store.get());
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
  const DETAIL_KEYS = ['selectedPlaceId', 'selectedJourneyId', ...FILTER_KEYS, 'surface'];
  let lastDetail = null;
  function renderDrawer(state) {
    const keys = DETAIL_KEYS.map(k => state[k]);
    if (lastDetail && keys.every((v, i) => v === lastDetail[i])) return;
    const placeChanged = !lastDetail || lastDetail[0] !== state.selectedPlaceId;
    lastDetail = keys;
    if (state.selectedPlaceId) {
      renderDetail(drawer, state.selectedPlaceId, ds, index, store, { sch });
      if (placeChanged) {
        const card = drawer.querySelector('.drawer__card');
        if (card) card.scrollTop = 0;
        if (isMobile() && getSheet() === 'peek') setSheet('half');
      }
    } else drawer.replaceChildren();
  }
  store.subscribe(renderDrawer);
  renderDrawer(store.get());

  // ---------- Book of Mormon schematic (SVG, not a map) ----------
  const schematicView = sch ? createSchematicView($('schematic'), { ds, index, sch, store }) : null;
  renderPlayer($('player'), ds, index, store, map, { schematic: schematicView, sch });
  if (schematicView) {
    const SCH_KEYS = ['selectedPlaceId', 'selectedJourneyId', 'view', 'collections', 'yearRange', 'query', 'bridge'];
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
    const surface = mountSurface({ store, index, sch, map, view: schematicView, stage: $('stage'), ctx: surfaceCtx });
    // Zoomed out over the Americas, a portal on the world map leads into the schematic.
    mountPortal({ store, index, map, enter: surface.enter });
  }

  // Phones: after the sheet settles on a snap, the selected place is re-centred in the map left free.
  let reframe = 0;
  addEventListener('sheet:snap', () => {
    clearTimeout(reframe);
    reframe = setTimeout(() => {
      const s = store.get();
      if (!isMobile() || s.surface !== 'map' || s.selectedJourneyId || !s.selectedPlaceId) return;
      const p = index.placeById.get(s.selectedPlaceId);
      if (p && p.coord) map.easeTo({ center: p.coord, padding: mapPadding(), duration: 400 });
    }, 120);
  });

  // Esc closes the innermost layer: place card, then player, then journey. On phones a full sheet first
  // folds to half.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const t = e.target;
    if (t && ['INPUT', 'TEXTAREA'].includes(t.tagName) && t.value) return;
    if (isMobile() && getSheet() === 'full') { setSheet('half'); return; }
    const s = store.get();
    if (s.selectedPlaceId && !(s.selectedJourneyId && s.player)) store.set({ selectedPlaceId: null });
    else if (s.player) store.set({ player: false });
    else if (s.selectedJourneyId) store.set({ selectedJourneyId: null, step: 0 });
    // nothing left open on the plate: Escape leaves it, folding back to the map (as 「← 세계 지도로」)
    else if (s.surface === 'schematic' && !document.documentElement.classList.contains('surface-zoom-in')) store.set({ surface: 'map' });
  });

  // A `#place=<id>` link shows that place on the map, on startup and when the hash changes later.
  let mapReady = false;
  function showLinkedPlace(id, duration) {
    const cam = store.get().surface === 'map' ? placeCamera(index.placeById.get(id), map.getZoom()) : null;
    if (cam) map.easeTo({ ...cam, duration, padding: mapPadding() });
  }
  addEventListener('hashchange', () => {
    const { placeId, journeyId } = parseHash(location.hash);
    if (!placeId || journeyId || !index.placeById.has(placeId)) return;
    if (store.get().selectedPlaceId !== placeId) store.set({ selectedPlaceId: placeId, player: false, view: 'places' });
    // before the first load the startup framing below shows the selected place
    if (mapReady) showLinkedPlace(placeId, 600);
  });

  // First view: the Bible lands, framed inside the area the panels leave free.
  map.once('load', () => {
    mapReady = true;
    // A journey picked before the style finished loading has already framed the map.
    const s = store.get();
    if (s.selectedJourneyId) return;
    if (s.selectedPlaceId && placeCamera(index.placeById.get(s.selectedPlaceId))) { showLinkedPlace(s.selectedPlaceId, 0); return; }
    if (s.selectedPlaceId) return;
    map.fitBounds([[20, 27.5], [48.5, 41.5]], { padding: mapPadding(16), duration: 0 });
  });

  // Map container size changes with the layout only through CSS on the overlays; keep the canvas in sync.
  new ResizeObserver(() => map.resize()).observe($('map'));
}

function showFailure(message) {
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
// After boot, so registering (and precaching) never competes with the first paint for bandwidth.
registerServiceWorker();
