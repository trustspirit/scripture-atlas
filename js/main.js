import { loadAll } from './core/load.js';
import { buildIndex, placeCollection } from './core/query.js';
import { createMap, setPlaces } from './map/map.js';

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
const allActive = {
  collections: new Set(ds.collections.map(c => c.id)),
  yearRange: null,
  query: '',
};
const colorById = new Map(ds.collections.map(c => [c.id, c.color]));
const colorFor = (placeId) => colorById.get(placeCollection(index, ds, placeId, allActive)) || '#111111';

const map = createMap('map');
setPlaces(map, ds.places, colorFor, (id) => console.log('place clicked', id));
