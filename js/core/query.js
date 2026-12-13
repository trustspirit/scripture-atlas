// Pure filtering/index helpers (no DOM).

function push(map, key, value) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

export function buildIndex(ds) {
  const placeById = new Map(ds.places.map(p => [p.id, p]));
  const eventsByPlace = new Map();
  const journeysByPlace = new Map();
  const hymnsByPlace = new Map();
  const saintsByPlace = new Map();
  for (const e of ds.events) push(eventsByPlace, e.placeId, e);
  for (const j of ds.journeys) {
    for (const id of new Set(j.stops.map(s => s.placeId))) push(journeysByPlace, id, j);
  }
  for (const h of ds.hymns) {
    for (const id of new Set(h.places.map(p => p.placeId))) push(hymnsByPlace, id, h);
  }
  for (const s of ds.saints) {
    for (const id of new Set(s.placeIds)) push(saintsByPlace, id, s);
  }
  for (const list of eventsByPlace.values()) list.sort((a, b) => (a.year ? a.year[0] : Infinity) - (b.year ? b.year[0] : Infinity) || 0);
  return {
    placeById,
    eventsByPlace,
    journeyById: new Map(ds.journeys.map(j => [j.id, j])),
    journeysByPlace,
    hymnsByPlace,
    saintsByPlace,
  };
}

function overlaps(year, range) {
  if (!range || !year) return true;
  return year[0] <= range[1] && year[1] >= range[0];
}

const passes = (collection, year, state) =>
  state.collections.has(collection) && overlaps(year, state.yearRange);

export function placeItems(index, placeId, state) {
  const get = (map) => map.get(placeId) || [];
  return {
    events: get(index.eventsByPlace).filter(e => passes(e.collection, e.year, state)),
    journeys: get(index.journeysByPlace).filter(j => passes(j.collection, j.year, state)),
    hymns: get(index.hymnsByPlace).filter(() => passes('hymns', null, state)),
    saints: get(index.saintsByPlace).filter(s => passes('saints', s.year, state)),
  };
}

/** Collection id of the first passing linked item: events (by year) > journeys > hymns > saints. */
export function placeCollection(index, ds, placeId, state) {
  const { events, journeys, hymns, saints } = placeItems(index, placeId, state);
  if (events.length) return events[0].collection;
  if (journeys.length) return journeys[0].collection;
  if (hymns.length) return 'hymns';
  if (saints.length) return 'saints';
  return null;
}

function matchesQuery(place, events, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const m = place.modern || {};
  const hay = [place.nameKo, place.nameEn, m.nameKo, m.nameEn, m.note, ...events.map(e => e.title)];
  return hay.some(s => typeof s === 'string' && s.toLowerCase().includes(q));
}

export function visiblePlaces(index, ds, state) {
  const mapped = [];
  const unmapped = [];
  for (const place of ds.places) {
    const items = placeItems(index, place.id, state);
    const linked = items.events.length + items.journeys.length + items.hymns.length + items.saints.length;
    if (!linked || !matchesQuery(place, items.events, state.query || '')) continue;
    (place.coord ? mapped : unmapped).push(place);
  }
  return { mapped, unmapped };
}
