// URL hash deep links: "#view=schematic&place=zarahemla", "#view=schematic&journey=bom-alma-flight",
// "#journey=paul-journey-1" (map is the default view and is left out). Pure, no DOM.

import { unwrapLngs } from './path.js';
import { minZoomOf } from './symbols.js';
import { COLLECTION_SUCCESSOR } from './collections.js';
import { hymnHost, saintsHost } from './query.js';

const SURFACES = ['map', 'schematic'];

/**
 * Ids retired by a content merge → the id of the item that now carries their content, one map per kind
 * (a place and a journey may share an id, so each link kind resolves only in its own map). Task 40: D&C
 * merged into Church history. Old deep links keep working: `#journey=<old>` opens the surviving journey.
 * Add an entry whenever two items are merged; tests check every target exists and no old id is left.
 * The D&C → 교회 역사 move itself kept every id, so it needs no entry. Events are not deep-linked; their
 * map keeps the record for journey stops and future links.
 * Task 44 (collections by era, no `pgp`): 바벨 is 바벨론; the 아브라함서 journey and its five same-story
 * events are one with the 창세기 ones; 조셉 스미스—마태's Olivet event is one with 마 24.
 * People as one source (2026-12-20): the Presidents and the women are people of data/people.json; their old
 * group ids (prophet-…, woman-…) open the person.
 */
export const MERGED_IDS = Object.freeze({
  place: Object.freeze({ babel: 'babylon' }),
  journey: Object.freeze({ 'pgp-abraham': 'ot-abraham' }),
  event: Object.freeze({
    'abraham-ur-pgp': 'abraham-ur',
    'abraham-haran-pgp': 'abraham-haran',
    'abraham-shechem-pgp': 'abraham-shechem',
    'abraham-bethel-pgp': 'abraham-bethel',
    'abraham-egypt-pgp': 'abraham-egypt',
    'js-matthew-olivet': 'olivet-discourse',
    // 2026-12-22: the same occurrence told twice
    'dc-kyiv-temple-2010': 'tsm-kyiv-temple-2010',
    'dc-russia-registration-1991': 'rmn-moscow-1991',
  }),
  person: Object.freeze({
    'prophet-joseph-smith': 'joseph-smith',
    'prophet-brigham-young': 'brigham-young',
    'prophet-john-taylor': 'john-taylor',
    'prophet-wilford-woodruff': 'wilford-woodruff',
    'prophet-lorenzo-snow': 'lorenzo-snow',
    'prophet-joseph-f-smith': 'joseph-f-smith',
    'prophet-heber-j-grant': 'heber-j-grant',
    'prophet-george-albert-smith': 'george-albert-smith',
    'prophet-david-o-mckay': 'david-o-mckay',
    'prophet-joseph-fielding-smith': 'joseph-fielding-smith',
    'prophet-harold-b-lee': 'harold-b-lee',
    'prophet-spencer-w-kimball': 'spencer-w-kimball',
    'prophet-ezra-taft-benson': 'ezra-taft-benson',
    'prophet-howard-w-hunter': 'howard-w-hunter',
    'prophet-gordon-b-hinckley': 'gordon-b-hinckley',
    'prophet-thomas-s-monson': 'thomas-s-monson',
    'prophet-russell-m-nelson': 'russell-m-nelson',
    'prophet-dallin-h-oaks': 'dallin-h-oaks',
    'woman-eve': 'eve',
    'woman-sarah': 'sarah',
    'woman-rebekah': 'rebekah',
    'woman-rachel': 'rachel',
    'woman-miriam': 'miriam',
    'woman-rahab': 'rahab',
    'woman-deborah': 'deborah',
    'woman-ruth': 'ruth',
    'woman-hannah': 'hannah',
    'woman-abigail': 'abigail',
    'woman-widow-zarephath': 'widow-zarephath',
    'woman-shunammite': 'shunammite',
    'woman-esther': 'esther',
    'woman-elisabeth': 'elisabeth',
    'woman-mary': 'mary-mother-of-jesus',
    'woman-anna': 'anna',
    'woman-samaritan': 'samaritan',
    'woman-martha': 'martha',
    'woman-mary-of-bethany': 'mary-of-bethany',
    'woman-mary-magdalene': 'mary-magdalene',
    'woman-tabitha': 'tabitha',
    'woman-lydia': 'lydia',
    'woman-priscilla': 'priscilla',
    'woman-phoebe': 'phoebe',
    'woman-sariah': 'sariah',
    'woman-ishmael-daughters': 'ishmael-daughters',
    'woman-lamoni-queen': 'lamoni-queen',
    'woman-abish': 'abish',
    'woman-lamoni-father-queen': 'lamoni-father-queen',
    'woman-stripling-mothers': 'stripling-mothers',
    'woman-mary-whitmer': 'mary-whitmer',
    'woman-lucy-mack-smith': 'lucy-mack-smith',
    'woman-emma-smith': 'emma-smith',
    'woman-elizabeth-ann-whitney': 'elizabeth-ann-whitney',
    'woman-eliza-r-snow': 'eliza-r-snow',
    'woman-mary-fielding-smith': 'mary-fielding-smith',
    'woman-mary-elizabeth-rollins': 'mary-elizabeth-rollins',
    'woman-jane-manning-james': 'jane-manning-james',
    'woman-emmeline-b-wells': 'emmeline-b-wells',
    'woman-zina-d-h-young': 'zina-d-h-young',
  }),
});

/** The live id for `id` in one kind's map: its survivor when merged away (following chains), else `id`. */
export function resolveId(id, aliases = {}) {
  let cur = id;
  for (let i = 0; cur && Object.prototype.hasOwnProperty.call(aliases, cur) && i < 8; i++) cur = aliases[cur];
  return cur;
}

/**
 * Collection ids a link names (`collections=ot,saints` or `collection=hymns`), with each retired collection
 * read as its successor (core/collections.js: 「성도들」 → 교회 역사; 찬송가 spreads over every era, so it
 * names none of its own). null when the link names no collection, or only ones that leave nothing (a bare
 * `collection=hymns`: every era stays on).
 */
export function linkedCollections(params) {
  const raw = [...params.getAll('collections'), ...params.getAll('collection')].flatMap(v => v.split(',')).map(v => v.trim()).filter(Boolean);
  if (!raw.length) return null;
  const ids = [...new Set(raw.map(id => (Object.prototype.hasOwnProperty.call(COLLECTION_SUCCESSOR, id) ? COLLECTION_SUCCESSOR[id] : id)).filter(Boolean))];
  return ids.length ? ids : null;
}

/**
 * {surface, placeId, journeyId, hymnId, saintsId, templeId, personId, stop, collections} from a location hash; anything unknown falls
 * back to the map. Merged ids resolve. `#hymn=` and `#saints=` (Task 54: no longer collections of their own)
 * name a hymn or 「성도들」 chapter, opened on the card that holds it (ui/surface.js stateFromHash).
 */
export function parseHash(hash, aliases = MERGED_IDS) {
  const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const view = params.get('view');
  const stop = Number(params.get('stop'));
  return {
    surface: SURFACES.includes(view) ? view : 'map',
    placeId: resolveId(params.get('place') || null, aliases.place),
    journeyId: resolveId(params.get('journey') || null, aliases.journey),
    hymnId: params.get('hymn') || null,
    saintsId: params.get('saints') || null,
    // F4: a temple card (data/temples.json id; checked against the file once it is loaded)
    templeId: params.get('temple') || null,
    // F3: a person (data/people.json id; checked against the file once it is loaded)
    personId: resolveId(params.get('person') || null, aliases.person),
    // the stop played, or the person's event, counted from 1 (null: none, or not a number of one)
    stop: Number.isInteger(stop) && stop > 0 ? stop : null,
    collections: linkedCollections(params),
  };
}

/**
 * What a link names that the atlas does not have: 'place' | 'journey' | 'person' | 'hymn' | 'saints', or null. A temple is
 * known only once its file is in (js/ui/temple.js). `person(id)`: whether there is such a person.
 */
export function deadLink(hash, { index, person }) {
  const h = parseHash(hash);
  if (h.placeId && !index.placeById.has(h.placeId)) return 'place';
  if (h.journeyId && !index.journeyById.has(h.journeyId)) return 'journey';
  if (h.personId && !person(h.personId)) return 'person';
  if (h.hymnId && !index.hymnById.has(h.hymnId)) return 'hymn';
  if (h.saintsId && !index.saintsById.has(h.saintsId)) return 'saints';
  return null;
}

const EVERY = { collections: { has: () => true }, yearRange: null };

/**
 * The card an old `#hymn=` / `#saints=` link opens and the section it scrolls to: {placeId, focus:
 * {kind, id}}, the host the search would open (core/query.js hymnHost / saintsHost) under `state`'s filters
 * (every era by default). null when the link names neither, or an id the data does not have.
 */
export function sectionLink(h, index, state = EVERY) {
  if (h.hymnId && index.hymnById.has(h.hymnId)) {
    const host = hymnHost(index, index.hymnById.get(h.hymnId), state);
    return host ? { placeId: host.placeId, focus: Object.freeze({ kind: 'hymn', id: h.hymnId }) } : null;
  }
  if (h.saintsId && index.saintsById.has(h.saintsId)) {
    const host = saintsHost(index, index.saintsById.get(h.saintsId), state);
    return host ? { placeId: host.placeId, focus: Object.freeze({ kind: 'saints', id: h.saintsId }) } : null;
  }
  return null;
}

/**
 * An old `#hymn=` / `#saints=` link (with any `collections=`) against the filters `state` has: the card it
 * opens and the filter change that card needs — at startup and when the link is typed in later alike.
 * `collections=` sets the eras as the link names them (retired ids read as their era; ids not in
 * `collectionIds` dropped) and clears the year range. A host the filters still hide is looked up with every
 * era on: its era is switched on, and the year range cleared when its years fall outside.
 * → {link: sectionLink result or null, filters: {collections: Set, yearRange: null} | {collections: Set} | null}
 */
export function linkFilters(h, index, state, collectionIds = null) {
  let filters = null;
  let base = state;
  const known = collectionIds ? new Set(collectionIds) : null;
  const cols = h.collections ? h.collections.filter(id => !known || known.has(id)) : null;
  if (cols && cols.length) {
    filters = { collections: new Set(cols), yearRange: null };
    base = { ...state, ...filters };
  }
  const link = sectionLink(h, index, base);
  if (link) return { link, filters };
  const host = h.hymnId && index.hymnById.has(h.hymnId) ? hymnHost(index, index.hymnById.get(h.hymnId), EVERY)
    : h.saintsId && index.saintsById.has(h.saintsId) ? saintsHost(index, index.saintsById.get(h.saintsId), EVERY)
      : null;
  if (!host) return { link: null, filters };
  const withEra = { ...base, collections: new Set([...base.collections, host.era]) };
  const kept = sectionLink(h, index, withEra);
  if (kept) return { link: kept, filters: { ...filters, collections: withEra.collections } };
  return { link: sectionLink(h, index, { ...withEra, yearRange: null }), filters: { collections: withEra.collections, yearRange: null } };
}

/** Hash for the parts of `state` worth linking to ('' for the plain map). */
export function hashFor(state) {
  const parts = [];
  if (state.surface === 'schematic') parts.push(['view', 'schematic']);
  if (state.selectedJourneyId) {
    parts.push(['journey', state.selectedJourneyId]);
    if (state.player) parts.push(['stop', (state.step || 0) + 1]);
  } else if (state.selectedPersonId) {
    parts.push(['person', state.selectedPersonId]);
    if (state.personStep) parts.push(['stop', state.personStep + 1]);
  }
  if (state.selectedPlaceId) parts.push(['place', state.selectedPlaceId]);
  else if (state.selectedTempleId) parts.push(['temple', state.selectedTempleId]);
  if (!parts.length) return '';
  return `#${parts.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

/** Zoom a place deep link opens at (or the current zoom, if already closer). */
export const PLACE_LINK_ZOOM = 6;

/**
 * Camera {center, zoom} that shows a place (a deep link, a list or search pick); null when it has no map
 * coordinate. Never zooms out; a detail place (`minzoom`) opens at least at the zoom it is drawn from.
 */
export function placeCamera(place, currentZoom = 0, floor = PLACE_LINK_ZOOM) {
  if (!place || !Array.isArray(place.coord)) return null;
  return { center: place.coord, zoom: Math.max(currentZoom || 0, floor, minZoomOf(place)) };
}

/**
 * Startup view for a linked map selection, usable before the map has loaded (camera changes need no
 * style): {camera} for a place, {bounds: [[w, s], [e, n]]} for a journey's mapped stops (unwrapped
 * across the antimeridian), or null when nothing on the map is linked. A merged (old) id frames its survivor.
 */
export function linkedView(state, { placeById, journeyById }, aliases = MERGED_IDS) {
  if (state.surface !== 'map') return null;
  if (state.selectedJourneyId) {
    const j = journeyById.get(resolveId(state.selectedJourneyId, aliases.journey));
    const coords = unwrapLngs((j ? j.stops : []).map(s => placeById.get(s.placeId)).filter(p => p && Array.isArray(p.coord)).map(p => p.coord));
    if (!coords.length) return null;
    const lngs = coords.map(c => c[0]);
    const lats = coords.map(c => c[1]);
    return { bounds: [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]] };
  }
  const camera = state.selectedPlaceId ? placeCamera(placeById.get(resolveId(state.selectedPlaceId, aliases.place))) : null;
  return camera ? { camera } : null;
}
