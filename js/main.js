import { loadAll } from './core/load.js';
import { buildIndex, placeCollection, visiblePlaces } from './core/query.js';
import { createMap, setPlaces } from './map/map.js';
import { createStore, initialState } from './ui/state.js';
import { renderSidebar } from './ui/sidebar.js';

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
