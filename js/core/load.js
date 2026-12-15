import { resolveSharedLegs } from './journey.js';

const REGIONS = ['levant', 'egypt-sinai', 'mesopotamia', 'arabia', 'mediterranean', 'north-america', 'latin-america', 'europe', 'africa', 'asia-pacific', 'unknown'];
// Collections with their own events/journeys files (saints and hymns have their own data files).
const ITEM_COLLECTIONS = ['ot', 'nt', 'bom', 'pgp', 'history'];

// Every data file the app reads, grouped by Dataset key.
export const DATA_FILES = {
  collections: ['data/collections.json'],
  places: REGIONS.map(r => `data/places/${r}.json`),
  events: ITEM_COLLECTIONS.map(c => `data/events/${c}.json`),
  journeys: ITEM_COLLECTIONS.map(c => `data/journeys/${c}.json`),
  hymns: ['data/hymns.json'],
  saints: ['data/saints.json'],
  // 후기의 선지자 (Task 34): the Presidents of the Church in order, linked to their events.
  prophets: ['data/prophets.json'],
  // 여성들의 이야기 (Task 35): women of scripture and Church history, linked to their events.
  women: ['data/women.json'],
  // Text-derived schematics for places with no map position (one object per file).
  schematics: ['data/schematic/bom.json'],
};

export async function loadAll(fetchJson) {
  const entries = await Promise.all(
    Object.entries(DATA_FILES).map(async ([key, paths]) => {
      const parts = await Promise.all(paths.map(p => fetchJson(p)));
      return [key, parts.flat()];
    }),
  );
  const ds = Object.fromEntries(entries);
  return { ...ds, journeys: resolveSharedLegs(ds.journeys) };
}
