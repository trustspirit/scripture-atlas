import { loadAll } from './core/load.js';
import { buildIndex, placeCollection, visiblePlaces } from './core/query.js';
import { createMap, setPlaces } from './map/map.js';
import { createStore, initialState } from './ui/state.js';
import { renderSidebar } from './ui/sidebar.js';
import { renderDetail, renderDetailEmpty } from './ui/detail.js';

const ds = await loadAll(async p => {
  const r = await fetch(p);
  if (!r.ok) throw new Error(`failed to load ${p}: HTTP ${r.status}`);
  return r.json();
});
console.log(
  `loaded: ${ds.places.length} places, ${ds.events.length} events, ${ds.journeys.length} journeys, ` +
  `${ds.hymns.length} hymns, ${ds.saints.length} saints`,
);

const index = buildIndex(ds);
const store = createStore(initialState(ds));
const colorById = new Map(ds.collections.map(c => [c.id, c.color]));
const colorFor = (placeId, state) =>
  colorById.get(placeCollection(index, ds, placeId, state)) || '#111111';

const map = createMap('map');
const { mapToggle } = renderSidebar(document.getElementById('sidebar'), ds, index, store, { map, colorFor });
document.getElementById('map-overlay').append(mapToggle);

// Redraw the map only when filter state changes (not on selection/step changes).
const FILTER_KEYS = ['collections', 'yearRange', 'query'];
let lastFilters = null;
function renderMap(state) {
  const filters = FILTER_KEYS.map(k => state[k]);
  if (lastFilters && filters.every((v, i) => v === lastFilters[i])) return;
  lastFilters = filters;
  setPlaces(map, visiblePlaces(index, ds, state).mapped, (id) => colorFor(id, state),
    (id) => store.set({ selectedPlaceId: id }));
}
store.subscribe(renderMap);
renderMap(store.get());

// Detail panel: re-render when the selection or any filter that affects its lists changes.
const detailRoot = document.getElementById('detail');
const DETAIL_KEYS = ['selectedPlaceId', ...FILTER_KEYS];
let lastDetail = null;
function renderDetailPanel(state) {
  const keys = DETAIL_KEYS.map(k => state[k]);
  if (lastDetail && keys.every((v, i) => v === lastDetail[i])) return;
  const placeChanged = !lastDetail || lastDetail[0] !== state.selectedPlaceId;
  lastDetail = keys;
  detailRoot.dataset.open = String(!!state.selectedPlaceId);
  if (state.selectedPlaceId) renderDetail(detailRoot, state.selectedPlaceId, ds, index, store);
  else renderDetailEmpty(detailRoot);
  if (placeChanged) detailRoot.scrollTop = 0;
}
store.subscribe(renderDetailPanel);
renderDetailPanel(store.get());
