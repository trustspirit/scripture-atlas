import { loadAll } from './core/load.js';

const ds = await loadAll(p => fetch(p).then(r => r.json()));
console.log(
  `loaded: ${ds.places.length} places, ${ds.events.length} events, ${ds.journeys.length} journeys, ` +
  `${ds.hymns.length} hymns, ${ds.saints.length} saints`,
);
