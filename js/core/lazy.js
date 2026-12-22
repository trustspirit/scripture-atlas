// The dataset in two parts (final review I1): the core every list, count, filter, search and the map need
// from the first frame, and the card-only detail (long text, sources, videos, links) fetched when a card,
// a journey or a list box first shows it. Pure, no DOM, no fetch: js/core/load.js does the loading.
//
// data/core.json (scripts/build-core.mjs, kept current by tests/lazy.test.mjs) holds every item of every
// data file below, each without its DETAIL_FIELDS, grouped by the file it comes from. The source files
// stay the one place content is written; fetched later, they fill the detail into the same objects.

/** Fields only a card, a journey detail, the player's note or a list box's text shows, per dataset key. */
export const DETAIL_FIELDS = Object.freeze({
  places: ['summary', 'background', 'certaintyNote', 'yearsNote', 'verses', 'proposals', 'proposalsNote', 'links', 'videos', 'sources'],
  events: ['text', 'videos', 'sources'],
  journeys: ['links', 'videos', 'sources'],
  hymns: ['author', 'composer', 'story', 'videos', 'sources'],
  saints: ['summary', 'sources'],
  people: ['summary', 'story', 'url', 'sources', 'nameRefs'],
  // the groups hold only what the first frame needs (who, in what order): no detail of their own
  prophets: [],
  women: [],
});

export const LAZY_KEYS = Object.keys(DETAIL_FIELDS);

/**
 * The detail fields of one item. An event with no place keeps its text in the core: the 위치 미상 list
 * shows it whole, with no card to open.
 */
export function detailFields(key, item) {
  const fields = DETAIL_FIELDS[key] || [];
  if (key === 'events' && item && item.placeId === null) return fields.filter(f => f !== 'text');
  return fields;
}

/** `item` without its detail fields (a new object; the item is left as it is). */
export function coreItem(key, item) {
  const drop = new Set(detailFields(key, item));
  return Object.fromEntries(Object.entries(item).filter(([k]) => !drop.has(k)));
}

/**
 * {key: {path: [core item]}} for `files` = {key: {path: [item]}} (only LAZY_KEYS are split).
 * `photoHash(file)` ("9/91", Commons' storage path; see commons.js commonsDirectThumb) is added to each
 * place photo, so a card's photo needs no API round trip.
 */
export function coreBundle(files, { photoHash = null } = {}) {
  const out = {};
  for (const key of LAZY_KEYS) {
    out[key] = {};
    for (const [path, items] of Object.entries(files[key] || {})) {
      out[key][path] = items.map((it) => {
        const c = coreItem(key, it);
        if (key === 'places' && photoHash && Array.isArray(c.photos)) c.photos = c.photos.map(ph => (ph.file ? { ...ph, hash: photoHash(ph.file) } : ph));
        return c;
      });
    }
  }
  return out;
}

/**
 * Copies the detail fields of `full` items onto the matching core items (by id) in place, so every map
 * and index that holds those objects sees the detail. Returns how many items were filled.
 */
export function mergeDetail(key, byId, full) {
  let n = 0;
  for (const src of full || []) {
    const dst = src && byId.get(src.id);
    if (!dst) continue;
    for (const f of detailFields(key, src)) if (f in src) dst[f] = src[f];
    n++;
  }
  return n;
}

/** Map `${key}:${id}` → path of the source file that defines the item, from a core bundle. */
export function fileIndex(bundle) {
  const out = new Map();
  for (const [key, files] of Object.entries(bundle || {})) {
    for (const [path, items] of Object.entries(files)) for (const it of items) out.set(`${key}:${it.id}`, path);
  }
  return out;
}

const uniq = (xs) => [...new Set(xs.filter(Boolean))];

/**
 * Source files a place card reads: the place's own file, the files of every event there (all of them, so
 * a filter change needs nothing new), the hymn and 「성도들」 files when the place or one of its events has
 * any (Task 54: they show inside the events too), and the open journey's file (its sources join the card's).
 */
export function placeCardFiles(files, index, placeId, journeyId = null) {
  const of = (key, id) => files.get(`${key}:${id}`);
  const events = index.eventsByPlace.get(placeId) || [];
  const at = (byPlace, byEvent) => [...(byPlace.get(placeId) || []), ...events.flatMap(e => (byEvent && byEvent.get(e.id)) || [])];
  return uniq([
    of('places', placeId),
    ...events.map(e => of('events', e.id)),
    ...at(index.hymnsByPlace, index.hymnsByEvent).map(h => of('hymns', h.id)),
    ...at(index.saintsByPlace, index.saintsByEvent).map(s => of('saints', s.id)),
    journeyId ? of('journeys', journeyId) : null,
  ]);
}

/** Source files a journey's detail and player read: its own, its stops' places and its stop events'. */
export function journeyFiles(files, journey) {
  if (!journey) return [];
  const of = (key, id) => files.get(`${key}:${id}`);
  return uniq([
    of('journeys', journey.id),
    ...journey.stops.map(s => of('places', s.placeId)),
    ...journey.stops.map(s => (s.eventId ? of('events', s.eventId) : null)),
  ]);
}

/** Source files a person card reads: those of their events (each event's text is shown as the reader steps). */
export function personFiles(files, person) {
  return uniq(((person && person.eventIds) || []).map(id => files.get(`events:${id}`)));
}
