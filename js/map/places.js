// Place dots and names: the symbol and label layers, the selection (ring, emphasised name, the fallback
// name when its own is not drawn) and the focus while a journey is open (places outside it hidden).
import { symbolKey, labelClass, minZoomOf, labelRank } from '../core/symbols.js';
import { LIFT, PLACE_ICON_SIZE } from '../core/pick.js';
import { selectionPatch, fallbackFor, badgeSelection } from '../core/selection.js';
import { reducedMotion } from '../env.js';
import { PAPER, WATER, INK } from '../core/glyphs.js';
import { stateOf, whenReady, FONT, FONT_BOLD, SEA_HALO } from './state.js';
import { bindIcons } from './icons.js';
import { bindPlaceInteraction } from './events.js';

/**
 * Place symbols: `places` with a coordinate; `colorFor(id)` their scripture colour; `tierOf(id)` their
 * importance tier 1–3 (core/symbols.js) — the symbol's shape follows the place's `kind`; `weightOf(id)` its
 * importance score (its events plus journey stops, core/symbols.js importanceScores), which settles a click
 * between places drawn at one point (core/pick.js) and orders names inside a tier (labelRank).
 * Task 66: `hidden` (ids) are in the source but leave the dot and name layers — a temple of old the 「성전」 switch or
 * the years leave out, so it still shows ringed when its card is open; `kept` (ids) stay drawn while a journey is
 * open (the temples of old core/temples.js oldTemplesOnMap keeps for it); `liftz` (id → zoom) are drawn just above
 * their point, over another place's dot, below that zoom (core/temples.js templeLiftZooms) — mark, ring and name.
 */
export function setPlaces(map, places, colorFor, onClick, tierOf = () => 1, weightOf = () => 0, { hidden = null, kept = null, liftz = null } = {}) {
  const data = {
    type: 'FeatureCollection',
    features: places.filter(p => p.coord).map(p => {
      const tier = tierOf(p.id);
      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: p.coord },
        properties: { id: p.id, nameKo: p.nameKo, color: colorFor(p.id), sym: symbolKey(p, tier), tier, lab: labelClass(p.kind), mz: minZoomOf(p), n: weightOf(p.id), lk: labelRank(tier, weightOf(p.id), p.labelPriority === 'high'), off: hidden && hidden.has(p.id) ? 1 : 0, keep: kept && kept.has(p.id) ? 1 : 0, liftz: (liftz && liftz.get(p.id)) || 0 },
      };
    }),
  };
  whenReady(map, () => {
    // promoteId: the selection is feature-state keyed by place id (no filter or data rewrite)
    if (map.getSource('places')) map.getSource('places').setData(data);
    else map.addSource('places', { type: 'geojson', data, promoteId: 'id' });
    if (!map.getLayer('places-symbol')) { addPlaceLayers(map); applyFocus(map); }
    const st = stateOf(map);
    applySelection(map);
    st.onClick = onClick;
    if (!st.bound) { st.bound = true; bindPlaceInteraction(map, st); }
  });
}

// Detail places (a `minzoom`, e.g. the sites inside Jerusalem at 13) are left out of the dot and name layers
// below their zoom, so they neither clutter nor take label room from the region view. A place marked `off` (a temple
// of old not drawn now, Task 66) is left out of them too. A filter (evaluated per
// tile zoom), not opacity: a transparent name would still win collisions. The selection layers stay unfiltered.
const IN_ZOOM = ['all', ['>=', ['zoom'], ['get', 'mz']], ['!=', ['get', 'off'], 1]];
const PLACE_ICON = ['concat', 'atl:sym:', ['get', 'sym'], ':', ['get', 'color']];
// Task 66: a temple of old on another place's point stands above that point while they would overlap — below its
// `liftz` (core/temples.js templeLiftZooms): a step on whole zooms, lifted while liftz > floor(zoom) (core/pick.js
// liftedAt, which the hit-testing in events.js shares). The icon offset is in icon units (times icon-size); its name is
// moved by the same px with text-translate (PLACE_ICON_SIZE), so mark and name always agree.
const liftStep = (on, off) => ['step', ['zoom'], ['case', ['>', ['get', 'liftz'], 0], on, off],
  ...Array.from({ length: 24 }, (_, i) => [i + 1, ['case', ['>', ['get', 'liftz'], i + 1], on, off]]).flat()];
const ICON_OFFSET = liftStep(['literal', [0, -LIFT]], ['literal', [0, 0]]);
const ICON_SIZE = ['interpolate', ['linear'], ['zoom'], ...PLACE_ICON_SIZE.flat()];
// in filters ['zoom'] is the tile's whole zoom: the same test as the step above
const LIFTED = ['>', ['get', 'liftz'], ['zoom']];
const LIFT_TRANSLATE = ['interpolate', ['linear'], ['zoom'], ...PLACE_ICON_SIZE.flatMap(([z, k]) => [z, ['literal', [0, -LIFT * k]]])];
const LABEL_COLOR = ['match', ['get', 'lab'], 'water', WATER, 'region', '#6B706F', INK];

// Selection is feature-state only (core/selection.js): changing a filter or a layout property on a
// `places` layer re-lays out every place symbol and re-runs collision, which made neighbouring names
// drop out and fade back in and moved the selected name to another side.
const SELECTED = ['boolean', ['feature-state', 'selected'], false];
const FALLBACK = ['boolean', ['feature-state', 'fallback'], false];
// A neighbour's name drawn inside the selected place's ring (final review M3: 「소라」 in Jerusalem's ring at
// z7). The ring takes no part in collision (that would re-run it on every selection), so such a name is
// faded by feature-state instead, and only while it sits in the ring.
const IN_RING = ['boolean', ['feature-state', 'inRing'], false];
const RING_PX = 14; // the crosshair's ring (glyphs.js 'focus': r13; its thin ticks reach 19 and may be crossed)
// Ring samples: the centre, r 7 and r 14. A label's collision box is its glyphs plus text-padding, so a
// box query over the ring's square also caught names beside it (Task 47 review I-1: 실로, 헤브론, 욥바 at
// Jerusalem z6): only a name whose box holds a point inside the ring is faded.
const RING_SAMPLES = [[0, 0], ...[7, 14].flatMap(r => Array.from({ length: r === 7 ? 8 : 16 }, (_, i) => {
  const a = (i / (r === 7 ? 8 : 16)) * 2 * Math.PI;
  return [r * Math.cos(a), r * Math.sin(a)];
}))];
/** Ids of other places whose drawn name lies over the selected place's ring at screen point p. */
function namesInRing(map, p, id) {
  const R = RING_PX;
  const other = (g) => g.id !== undefined && g.id !== id;
  const layers = LABELS.filter(l => map.getLayer(l)); // a lifted temple's name counts too
  // one box query first: most of the time no other name is near
  if (!map.queryRenderedFeatures([[p.x - R, p.y - R], [p.x + R, p.y + R]], { layers }).some(other)) return [];
  const ids = new Set();
  for (const [dx, dy] of RING_SAMPLES) {
    for (const g of map.queryRenderedFeatures([p.x + dx, p.y + dy], { layers })) if (other(g)) ids.add(g.id);
  }
  return [...ids];
}
// Selected name: ink on a paper-white, wider halo. Paint only, so its glyphs, size and side stay put.
const LABELS = ['places-label', 'places-lifted-label'];
const LABEL_PAINT = {
  'text-color': ['case', SELECTED, INK, LABEL_COLOR],
  'text-halo-color': ['case', SELECTED, PAPER, SEA_HALO],
  'text-halo-width': ['case', SELECTED, 3.2, 2.2],
  'text-halo-blur': 0,
  'text-opacity': ['case', IN_RING, 0, 1],
};

function addPlaceLayers(map) {
  bindIcons(map);
  map.addLayer({
    id: 'places-symbol', type: 'symbol', source: 'places', filter: IN_ZOOM,
    layout: {
      'icon-image': PLACE_ICON,
      'icon-size': ICON_SIZE,
      'icon-offset': ICON_OFFSET,
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'symbol-sort-key': ['get', 'tier'],
    },
  });
  // Selected place's own dot, so a place outside an open journey (whose dot places-symbol leaves out)
  // still shows when selected, without changing that filter. Over its own dot elsewhere it is the same dot.
  map.addLayer({
    id: 'places-selected-dot', type: 'symbol', source: 'places',
    layout: {
      'icon-image': PLACE_ICON,
      'icon-size': ICON_SIZE,
      'icon-offset': ICON_OFFSET,
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
    paint: { 'icon-opacity': ['case', SELECTED, 1, 0] },
  });
  // Selected place: a crosshair ring (d1), under its name. Every place has one; only the selected is opaque.
  map.addLayer({
    id: 'places-selected', type: 'symbol', source: 'places',
    layout: { 'icon-image': 'atl:focus', 'icon-offset': ICON_OFFSET, 'icon-allow-overlap': true, 'icon-ignore-placement': true },
    paint: { 'icon-opacity': ['case', SELECTED, 1, 0] },
  });
  map.addLayer({
    id: 'places-label', type: 'symbol', source: 'places', filter: ['all', IN_ZOOM, ['!', LIFTED]],
    layout: {
      'text-field': ['get', 'nameKo'],
      'text-font': ['case', ['==', ['get', 'tier'], 3], ['literal', FONT_BOLD], ['literal', FONT]],
      'text-size': ['interpolate', ['linear'], ['zoom'],
        3, ['match', ['get', 'tier'], 3, 15, 2, 12.5, 12],
        8, ['match', ['get', 'tier'], 3, 17, 2, 14, 13]],
      'text-letter-spacing': ['match', ['get', 'lab'], 'region', 0.3, 'water', 0.08, 0],
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
      'text-radial-offset': ['match', ['get', 'tier'], 3, 0.95, 2, 0.8, 0.7],
      'text-justify': 'auto',
      'text-allow-overlap': false,
      'text-padding': 3,
      // busier places claim their label spot first: by tier, then a hand-set labelPriority, then importance score
      // (core/symbols.js labelRank), so a quiet region or a place with only related events never hides a
      // neighbour's name
      'symbol-sort-key': ['get', 'lk'],
    },
    // a solid halo in the sea colour: water lines and coasts never cross the glyphs (and it is barely seen on land)
    paint: LABEL_PAINT,
  });
  // a lifted temple's name, moved up with its mark (Task 66)
  map.addLayer({
    id: 'places-lifted-label', type: 'symbol', source: 'places', filter: ['all', IN_ZOOM, LIFTED],
    layout: {
      'text-field': ['get', 'nameKo'],
      'text-font': ['case', ['==', ['get', 'tier'], 3], ['literal', FONT_BOLD], ['literal', FONT]],
      'text-size': ['interpolate', ['linear'], ['zoom'],
        3, ['match', ['get', 'tier'], 3, 15, 2, 12.5, 12],
        8, ['match', ['get', 'tier'], 3, 17, 2, 14, 13]],
      'text-letter-spacing': ['match', ['get', 'lab'], 'region', 0.3, 'water', 0.08, 0],
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
      'text-radial-offset': ['match', ['get', 'tier'], 3, 0.95, 2, 0.8, 0.7],
      'text-justify': 'auto',
      'text-allow-overlap': false,
      'text-padding': 3,
      // busier places claim their label spot first: by tier, then a hand-set labelPriority, then importance score
      // (core/symbols.js labelRank), so a quiet region or a place with only related events never hides a
      // neighbour's name
      'symbol-sort-key': ['get', 'lk'],
    },
    // a solid halo in the sea colour: water lines and coasts never cross the glyphs (and it is barely seen on land)
    paint: { ...LABEL_PAINT, 'text-translate': LIFT_TRANSLATE },
  }, 'places-label'); // under the place names: a city's own name wins a collision (placed first)
  // The selected place's name when its own label is not drawn (lost the collision, or, with a journey
  // open, no stop name of that place alone is drawn): larger and bold beside the crosshair, clear of a journey badge, always
  // shown. No label of that place is on screen when it shows, so nothing jumps. Its layout never changes
  // and it takes no part in collision, so showing it never moves another name. Invisible for every other place.
  map.addLayer({
    id: 'places-selected-label', type: 'symbol', source: 'places',
    layout: {
      'text-field': ['get', 'nameKo'],
      'text-font': FONT_BOLD,
      'text-size': 18,
      'text-anchor': 'left',
      'text-offset': liftStep(['literal', [1.35, -0.7]], ['literal', [1.35, 0]]),
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: {
      'text-color': INK, 'text-halo-color': PAPER, 'text-halo-width': 3.2, 'text-halo-blur': 0,
      'text-opacity': ['case', ['all', SELECTED, FALLBACK], 1, 0],
    },
  });
  map.on('idle', () => refreshFallback(map));
  // A selected detail place crossing its minzoom mid-zoom: settle its fallback name now, not at idle.
  map.on('zoom', () => {
    const st = stateOf(map);
    if (!st.shownId || !st.shownMz) return;
    const below = map.getZoom() < st.shownMz;
    if (below !== st.shownBelow) { st.shownBelow = below; refreshFallback(map); }
  });
}

/** Fades the names in `ids` (drawn inside the selected place's ring) and shows again the ones that left it. */
function setRingClear(map, st, ids) {
  const next = new Set(ids);
  for (const n of st.inRing || []) if (!next.has(n)) map.setFeatureState({ source: 'places', id: n }, { inRing: false });
  for (const n of next) if (!(st.inRing || new Set()).has(n)) map.setFeatureState({ source: 'places', id: n }, { inRing: true });
  st.inRing = next;
}

/** Writes the selection into feature-state (ring, label emphasis, stop names) and settles the fallback name. */
function applySelection(map) {
  const st = stateOf(map);
  if (!map.getSource('places')) return;
  const patch = selectionPatch(st.shownId, st.selectedId);
  for (const [id, state] of patch) map.setFeatureState({ source: 'places', id }, state);
  if (patch.length) st.cover = undefined;
  st.shownId = st.selectedId;
  applyBadgeSelection(map);
  refreshFallback(map);
}

/** Stop names: the stop name standing for the selected place emphasised, its other stop names hidden. */
export function applyBadgeSelection(map) {
  const st = stateOf(map);
  if (!map.getSource('journey-badges') || !st.badges) return;
  const members = st.badges.features.map(f => f.properties.members.split('|').filter(Boolean));
  badgeSelection(members, st.selectedId, st.cover).forEach((state, id) => map.setFeatureState({ source: 'journey-badges', id }, state));
}

const COVER_PX = 24; // a stop name stands for the selected place only beside its own dot

/**
 * Shows the selected place's fallback name only while no name of it is drawn: its place label, or with a
 * journey open (place names off), a drawn stop name of that place alone beside its dot.
 */
export function refreshFallback(map) {
  // the queries below read tiles that setData may be reloading right then; MapLibre can throw "feature index
  // out of bounds" from such a tile (fix-wave m5): skip this pass, the next render tries again
  try { refreshFallbackNow(map); } catch (err) { if (!/out of bounds/i.test(String(err && err.message))) throw err; }
}
function refreshFallbackNow(map) {
  const st = stateOf(map);
  const id = st.shownId;
  if (!id && st.inRing && st.inRing.size && map.getSource('places')) setRingClear(map, st, []);
  if (!id || !map.getLayer('places-label')) return;
  const key = { source: 'places', id };
  const current = !!map.getFeatureState(key).fallback;
  const f = map.querySourceFeatures('places', { filter: ['==', ['get', 'id'], id] })[0];
  if (!f) return;
  st.shownMz = f.properties.mz || 0;
  const p = map.project(f.geometry.coordinates);
  const c = map.getCanvas();
  const onScreen = p.x >= 0 && p.y >= 0 && p.x <= c.clientWidth && p.y <= c.clientHeight;
  const journey = map.getLayoutProperty('places-label', 'visibility') === 'none';
  let placed = false;
  let namesHidden = false;
  if (!journey) {
    // rendered symbol features are the placed ones (collision losers are left out)
    placed = map.queryRenderedFeatures({ layers: LABELS.filter(l => map.getLayer(l)), filter: ['==', ['get', 'id'], id] }).length > 0;
  } else if (!map.getLayer('journey-badge-label')) {
    namesHidden = true;
  } else if (onScreen) {
    const near = (g) => { const q = map.project(g.geometry.coordinates); return Math.hypot(q.x - p.x, q.y - p.y) <= COVER_PX; };
    const cover = map.queryRenderedFeatures({ layers: ['journey-badge-label'], filter: ['==', ['get', 'members'], `|${id}|`] }).find(near);
    placed = !!cover;
    const coverId = cover ? cover.id : null;
    if (st.cover !== coverId) { st.cover = coverId; applyBadgeSelection(map); }
  }
  setRingClear(map, st, journey || !onScreen ? [] : namesInRing(map, p, id));
  const belowMinzoom = !journey && map.getZoom() < (f.properties.mz || 0);
  const fallback = fallbackFor({ selected: true, namesHidden, placed, onScreen, current, belowMinzoom });
  if (fallback !== current) map.setFeatureState(key, { fallback });
}

/** Rings the selected place's dot and boxes its label (null clears). Safe to call before the style is ready. */
export function setSelectedPlace(map, id) {
  const st = stateOf(map);
  st.selectedId = id || null;
  whenReady(map, () => {
    if (!map.getLayer('places-selected')) return;
    applySelection(map);
  });
}

// ---------- focus (dim places outside the selected journey) ----------
const FADE_MS = 300;

/** Ids drawn in full (visited/current stops, the selected place) and half (upcoming stops). */
function focusSets(st) {
  return { full: st.focus.full, half: st.focus.half };
}

function applyFocus(map) {
  const st = stateOf(map);
  if (!map.getLayer('places-symbol')) return;
  const t = { duration: reducedMotion() ? 0 : FADE_MS, delay: 0 };
  map.setPaintProperty('places-symbol', 'icon-opacity-transition', t);
  if (!st.focus) {
    map.setFilter('places-symbol', IN_ZOOM);
    map.setPaintProperty('places-symbol', 'icon-opacity', 1);
  } else {
    // While a journey is open, places outside it are hidden entirely (d2 「안내판」, a filter swap, not a data
    // rewrite); upcoming stops are half-tone. A journey's own stops show at every zoom (detail sites too).
    const { full, half } = focusSets(st);
    map.setFilter('places-symbol', ['any', ['in', ['get', 'id'], ['literal', [...full, ...half]]], ['==', ['get', 'keep'], 1]]);
    map.setPaintProperty('places-symbol', 'icon-opacity', ['case', ['in', ['get', 'id'], ['literal', half]], 0.5, 1]);
  }
  // Names of places outside the journey are hidden; stop names come from journey-badge-label.
  for (const l of LABELS) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', st.focus ? 'none' : 'visible');
  refreshFallback(map);
}

/**
 * Dims every place except the journey's stops. `focus`: {full: [placeId], half: [placeId]}
 * (visited/current vs upcoming), or null to restore. Safe before the style is ready.
 */
export function setPlaceFocus(map, focus) {
  const st = stateOf(map);
  st.focus = focus ? { full: [...focus.full], half: [...(focus.half || [])] } : null;
  whenReady(map, () => applyFocus(map));
}

/** Whether any place or temple marker or name is drawn inside the screen box [[x0, y0], [x1, y1]]. */
export function labelsIn(map, box) {
  const layers = ['places-symbol', 'places-label', 'places-lifted-label', 'places-selected-label', 'temples-symbol'].filter(id => map.getLayer(id));
  return layers.length > 0 && map.queryRenderedFeatures(box, { layers }).length > 0;
}
