import { loadAll } from './core/load.js';

const ds = await loadAll(async p => {
  const r = await fetch(p);
  if (!r.ok) throw new Error(`failed to load ${p}: HTTP ${r.status}`);
  return r.json();
});
console.log(
  `loaded: ${ds.places.length} places, ${ds.events.length} events, ${ds.journeys.length} journeys, ` +
  `${ds.hymns.length} hymns, ${ds.saints.length} saints`,
);
