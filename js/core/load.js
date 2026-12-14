const REGIONS = ['levant', 'egypt-sinai', 'mesopotamia', 'arabia', 'mediterranean', 'north-america', 'latin-america', 'europe', 'africa', 'asia-pacific', 'unknown'];
const SCRIPTURES = ['ot', 'nt', 'bom', 'dc', 'pgp'];

// Every data file the app reads, grouped by Dataset key.
export const DATA_FILES = {
  collections: ['data/collections.json'],
  places: REGIONS.map(r => `data/places/${r}.json`),
  events: SCRIPTURES.map(c => `data/events/${c}.json`),
  journeys: SCRIPTURES.map(c => `data/journeys/${c}.json`),
  hymns: ['data/hymns.json'],
  saints: ['data/saints.json'],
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
  return Object.fromEntries(entries);
}
