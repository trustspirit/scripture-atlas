import { badgeWidth } from '../core/journey.js';
import { unwrapLngs } from '../core/path.js';
import { pickPlace, shouldZoomIn } from '../core/pick.js';
import { baseStyle, VECTOR_LAYER_IDS, COLORS } from './style.js';
import { VESSELS, drawVesselCanvas, faceOf } from './vessel.js';
import { portalGeoJSON, crossingFade, PORTAL_LOW_ZOOM } from '../core/bridge.js';
import { symbolKey, labelClass, minZoomOf } from '../core/symbols.js';
import { MOBILE_MQ } from '../core/sheet.js';
import { selectionPatch, fallbackFor, badgeSelection } from '../core/selection.js';
import { symbolParts, paintParts, SYMBOL_BOX, PAPER, WATER, INK } from './glyphs.js';
const SEA_HALO = COLORS.water; // label halo: the sea colour

// Every map-attached visual (dots, labels, rings, routes) is a GL layer, so it moves in the same frame
// as the map. No DOM overlays that track coordinates.
const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
const LOCAL_FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic',sans-serif";
const TODO_GREY = '#6E6E6E';

// Esri credit lines, shortened from each MapServer's "Copyright Text" (World_Hillshade: "Sources: Esri, Vantor,
// Airbus DS, USGS, NGA, NASA, CGIAR, ..."; World_Imagery: the string below, verbatim). Checked 2026-12.
const ESRI_HILLSHADE = 'Esri, Vantor, USGS';
const ESRI_IMAGERY = 'Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community';

const CREDITS = [
  ['© OpenFreeMap', 'https://openfreemap.org'],
  ['© OpenMapTiles', 'https://www.openmaptiles.org/'],
  ['© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'],
  ['Coordinates: OpenBible.info (CC BY 4.0)', 'https://www.openbible.info/geo/'],
  // the era overlay's ancient boundaries (data/overlays/eras.json, ODbL; README "Third-party data")
  ['Ancient boundaries: AWMC (ODbL)', 'https://github.com/AWMC/geodata'],
  ['Natural Earth', 'https://www.naturalearthdata.com/'],
];

const attribs = new WeakMap();

/**
 * Credits (d1: one slim line). All of them show at load; they fold behind the "i" button on the first
 * interaction with the map (pan, zoom, click) and, on phones, after FOLD_MS as well — whichever comes
 * first — leaving "i" + "© OpenStreetMap" in view. "i" always reopens the full list. (The OSMF attribution
 * guidelines allow credits to collapse or fade after they have been shown at load; see the Task 24 report.)
 */
const FOLD_MS = 5000;
class AttributionToggle {
  onAdd(map) {
    const box = document.createElement('div');
    box.className = 'maplibregl-ctrl atl-attrib is-open';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'atl-attrib__btn';
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-label', '지도 출처 모두 보기');
    btn.textContent = 'i';
    const short = document.createElement('a');
    short.className = 'atl-attrib__short';
    short.href = 'https://www.openstreetmap.org/copyright'; short.target = '_blank'; short.rel = 'noopener';
    short.textContent = '© OpenStreetMap · Esri'; // Esri's hillshade (terrain) or imagery (satellite) is always on
    const panel = document.createElement('p');
    panel.className = 'atl-attrib__text';
    panel.id = 'map-credits';
    btn.setAttribute('aria-controls', panel.id);
    CREDITS.forEach(([label, url], i) => {
      if (i) panel.append(' · ');
      const a = document.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = label;
      panel.append(a);
    });
    const esri = document.createElement('a');
    esri.href = 'https://server.arcgisonline.com/arcgis/rest/services/Elevation/World_Hillshade/MapServer'; esri.target = '_blank'; esri.rel = 'noopener';
    esri.textContent = ESRI_HILLSHADE;
    panel.append(' · ', esri);
    const show = (open) => {
      panel.hidden = !open;
      short.hidden = open;
      btn.setAttribute('aria-expanded', String(open));
      box.classList.toggle('is-open', open);
    };
    btn.addEventListener('click', () => show(panel.hidden));
    let folded = false;
    const fold = () => {
      if (folded) return;
      folded = true;
      clearTimeout(timer);
      // keep it open while the reader is in it (keyboard focus on a credit link); fold once they leave
      if (!box.contains(document.activeElement) || document.activeElement === btn) { show(false); return; }
      const leave = (e) => {
        if (box.contains(e.relatedTarget)) return;
        box.removeEventListener('focusout', leave);
        show(false);
      };
      box.addEventListener('focusout', leave);
    };
    const timer = window.matchMedia(MOBILE_MQ).matches ? setTimeout(fold, FOLD_MS) : 0;
    map.on('movestart', (e) => { if (e.originalEvent) fold(); });
    map.on('click', fold);
    // the first interaction anywhere in the app counts too (a list click, a key)
    const first = (e) => {
      if (box.contains(e.target)) return;
      document.removeEventListener('pointerdown', first, true);
      document.removeEventListener('keydown', first, true);
      fold();
    };
    document.addEventListener('pointerdown', first, true);
    document.addEventListener('keydown', first, true);
    attribs.set(map, { setSatellite: (on) => {
      esri.textContent = on ? ESRI_IMAGERY : ESRI_HILLSHADE;
    } });
    short.hidden = true;
    box.append(btn, short, panel);
    // wide screens opened on a place or journey link: the reader came for that view, and the open credits
    // would lie across the cartouche (UI audit, finding 9 / UX 14) — they start folded behind "i"
    if (!window.matchMedia(MOBILE_MQ).matches && /[#&](place|journey)=/.test(location.hash)) { folded = true; clearTimeout(timer); show(false); }
    this.box = box;
    return box;
  }
  onRemove() { this.box.remove(); }
}

export function createMap(container) {
  const map = new maplibregl.Map({
    container,
    style: baseStyle({ satellite: false }),
    center: [33, 34],
    zoom: 4,
    attributionControl: false,
    localIdeographFontFamily: LOCAL_FONT,
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new AttributionToggle(), 'bottom-right');
  stateOf(map); // register the load listener now, before `load` can fire
  return map;
}

// Per-map state: style-ready flag, queued updates, and the places click handler.
// `load` fires once; isStyleLoaded() is false whenever tiles are in flight, so it
// cannot be used to decide whether to defer.
const states = new WeakMap();

function stateOf(map) {
  let st = states.get(map);
  if (!st) {
    st = { ready: false, queue: [], onClick: null, bound: false, selectedId: null };
    states.set(map, st);
    map.once('load', () => {
      st.ready = true;
      addImages(map);
      const q = st.queue.splice(0);
      for (const fn of q) {
        try { fn(); } catch (err) { console.error('map update failed', err); }
      }
    });
  }
  return st;
}

/** Symbols that do not depend on a place's colour: the dimmed speck and the selection crosshair. */
function addImages(map) {
  if (map.hasImage('atl:speck')) return;
  for (const key of ['speck', 'focus']) {
    const size = key === 'focus' ? SYMBOL_BOX.focus : 16;
    map.addImage(`atl:${key}`, canvasImage(size, size, g => paintParts(g, symbolParts(key), INK, size)), { pixelRatio: PR });
  }
}

function whenReady(map, fn) {
  const st = stateOf(map);
  if (st.ready) fn();
  else st.queue.push(fn);
}


/**
 * Place symbols: `places` with a coordinate; `colorFor(id)` their scripture colour; `tierOf(id)` their
 * importance tier 1–3 (core/symbols.js) — the symbol's shape follows the place's `kind`.
 */
export function setPlaces(map, places, colorFor, onClick, tierOf = () => 1) {
  const data = {
    type: 'FeatureCollection',
    features: places.filter(p => p.coord).map(p => {
      const tier = tierOf(p.id);
      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: p.coord },
        properties: { id: p.id, nameKo: p.nameKo, color: colorFor(p.id), sym: symbolKey(p, tier), tier, lab: labelClass(p.kind), mz: minZoomOf(p) },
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
// below their zoom, so they neither clutter nor take label room from the region view. A filter (evaluated per
// tile zoom), not opacity: a transparent name would still win collisions. The selection layers stay unfiltered.
const IN_ZOOM = ['>=', ['zoom'], ['get', 'mz']];
const PLACE_ICON = ['concat', 'atl:sym:', ['get', 'sym'], ':', ['get', 'color']];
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
  // one box query first: most of the time no other name is near
  if (!map.queryRenderedFeatures([[p.x - R, p.y - R], [p.x + R, p.y + R]], { layers: ['places-label'] }).some(other)) return [];
  const ids = new Set();
  for (const [dx, dy] of RING_SAMPLES) {
    for (const g of map.queryRenderedFeatures([p.x + dx, p.y + dy], { layers: ['places-label'] })) if (other(g)) ids.add(g.id);
  }
  return [...ids];
}
// Selected name: ink on a paper-white, wider halo. Paint only, so its glyphs, size and side stay put.
const LABEL_PAINT = {
  'text-color': ['case', SELECTED, INK, LABEL_COLOR],
  'text-halo-color': ['case', SELECTED, PAPER, SEA_HALO],
  'text-halo-width': ['case', SELECTED, 3.2, 2.2],
  'text-halo-blur': 0,
  'text-opacity': ['case', IN_RING, 0, 1],
};

function addPlaceLayers(map) {
  const st = stateOf(map);
  if (!st.imagesBound) { st.imagesBound = true; map.on('styleimagemissing', onImageMissing(map)); }
  map.addLayer({
    id: 'places-symbol', type: 'symbol', source: 'places', filter: IN_ZOOM,
    layout: {
      'icon-image': PLACE_ICON,
      'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.86, 8, 1.08],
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
      'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.86, 8, 1.08],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
    paint: { 'icon-opacity': ['case', SELECTED, 1, 0] },
  });
  // Selected place: a crosshair ring (d1), under its name. Every place has one; only the selected is opaque.
  map.addLayer({
    id: 'places-selected', type: 'symbol', source: 'places',
    layout: { 'icon-image': 'atl:focus', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
    paint: { 'icon-opacity': ['case', SELECTED, 1, 0] },
  });
  map.addLayer({
    id: 'places-label', type: 'symbol', source: 'places', filter: IN_ZOOM,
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
      // busier places claim their label spot first
      'symbol-sort-key': ['-', 4, ['get', 'tier']],
    },
    // a solid halo in the sea colour: water lines and coasts never cross the glyphs (and it is barely seen on land)
    paint: LABEL_PAINT,
  });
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
      'text-offset': [1.35, 0],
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
function applyBadgeSelection(map) {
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
function refreshFallback(map) {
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
    placed = map.queryRenderedFeatures({ layers: ['places-label'], filter: ['==', ['get', 'id'], id] }).length > 0;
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

const PLACE_LAYERS = ['places-symbol', 'places-label', 'places-selected-label'];
// The fallback name layer holds an invisible name for every place; only a shown one is a hit.
const shownHit = (f) => (f.layer.id !== 'places-selected-label' || !!(f.state && f.state.selected && f.state.fallback))
  && !(f.layer.id === 'places-label' && f.state && f.state.inRing);
const TOL_MOUSE = 12;
const TOL_TOUCH = 22;
const CLUSTER_ZOOM_STEP = 2;

const isTouch = (e) =>
  (e.originalEvent && e.originalEvent.pointerType === 'touch') ||
  (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);

/** Rendered place features (dots and labels) within `tol` px of `point`, as screen-space candidates. */
function candidatesAt(map, point, tol) {
  const box = [[point.x - tol, point.y - tol], [point.x + tol, point.y + tol]];
  const layers = PLACE_LAYERS.filter(id => map.getLayer(id));
  if (!layers.length) return [];
  return map.queryRenderedFeatures(box, { layers }).filter(shownHit).map(f => {
    const p = map.project(f.geometry.coordinates);
    return { id: f.properties.id, x: p.x, y: p.y };
  });
}

function bindPlaceInteraction(map, st) {
  // Hover feedback: at most one query per animation frame, and none while the map is moving
  // (queryRenderedFeatures during a pan would steal frame time from the render).
  let pending = null;
  let raf = 0;
  map.on('mousemove', (e) => {
    pending = e.point;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!pending || map.isMoving()) return;
      const hit = badgeAt(map, pending, TOL_MOUSE) || candidatesAt(map, pending, TOL_MOUSE).some(c => !isDimmed(st, c.id)) || portalAt(map, pending, 4);
      map.getCanvas().style.cursor = hit ? 'pointer' : '';
    });
  });
  map.on('movestart', () => { map.getCanvas().style.cursor = ''; });
  map.on('click', (e) => {
    const tol = isTouch(e) ? TOL_TOUCH : TOL_MOUSE;
    // A numbered journey stop wins over the dot under it: it jumps to that step.
    const badge = badgeAt(map, e.point, Math.min(tol, 14));
    if (badge && st.onStopClick) { st.onStopClick(JSON.parse(badge.properties.steps)); return; }
    const cands = candidatesAt(map, e.point, tol);
    if (!cands.length) {
      if (portalAt(map, e.point, isTouch(e) ? 10 : 4)) portalState(map).onClick?.(e);
      return;
    }
    const labelIds = labelsAt(map, e.point);
    // A label hit exactly means that place, even inside a dense cluster.
    if (!labelIds.length && shouldZoomIn(e.point, cands, tol, map.getZoom())) {
      map.easeTo({ center: e.lngLat, zoom: map.getZoom() + CLUSTER_ZOOM_STEP });
      return;
    }
    const id = pickPlace(e.point, cands, labelIds);
    if (id && st.onClick) st.onClick(id);
  });
}

/** Dimmed = outside the selected journey (still clickable, but no hover cue). */
const isDimmed = (st, id) => !!st.focus && id !== st.selectedId && !st.focus.full.includes(id) && !st.focus.half.includes(id);

/** Topmost numbered journey badge (or its name) within `tol` px of `point`, nearest first. */
function badgeAt(map, point, tol) {
  const layers = ['journey-badge', 'journey-badge-label'].filter(id => map.getLayer(id));
  if (!layers.length) return null;
  const box = [[point.x - tol, point.y - tol], [point.x + tol, point.y + tol]];
  const feats = map.queryRenderedFeatures(box, { layers });
  if (!feats.length) return null;
  const d = (f) => { const p = map.project(f.geometry.coordinates); return Math.hypot(p.x - point.x, p.y - point.y); };
  return feats.sort((a, b) => d(a) - d(b))[0];
}

const LABEL_LAYERS = ['places-selected-label', 'places-label'];

/** Ids of place labels drawn exactly under `point` (1px box), topmost first. */
function labelsAt(map, point) {
  const layers = LABEL_LAYERS.filter(id => map.getLayer(id));
  if (!layers.length) return [];
  const box = [[point.x - 1, point.y - 1], [point.x + 1, point.y + 1]];
  return map.queryRenderedFeatures(box, { layers }).filter(shownHit).map(f => f.properties.id);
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

// ---------- journey ----------
// Layer stack (bottom → top). Lines, prints and arrows sit under the place dots; the traveller,
// the current-stop ring, the numbered stop badges and their names sit above everything.
//   journey-casing, journey-line, journey-line-dashed, journey-line-sea      whole route
//   journey-progress-casing, journey-progress-line(-dashed, -sea)            reached part (player)
//   journey-foot                  footprints along reached land legs (player)
//   journey-arrows                one direction chevron per leg (line-center)
//   — places-symbol / places-selected / places-label —
//   journey-traveler              ship/boat on sea/river legs
//   journey-current               ring on the current stop
//   journey-badge-label, journey-badge   stop names, then numbered stops (1, 2, "1·5") and start/end square on top
// Line styles: solid = land, dotted = sea/river, dashed = uncertain land leg.
const JOURNEY_SOURCES = ['journey', 'journey-progress', 'journey-foot', 'journey-traveler', 'journey-current', 'journey-badges'];
const JOURNEY_LAYERS = [
  'journey-alt', 'journey-alt-label',
  'journey-casing', 'journey-line', 'journey-line-dashed', 'journey-line-sea',
  'journey-progress-casing', 'journey-progress-line', 'journey-progress-line-dashed', 'journey-progress-line-sea',
  'journey-foot', 'journey-arrows', 'journey-traveler', 'journey-current', 'journey-badge', 'journey-badge-label',
];
// Route lines; the faint alternate routes (Task 17, `alt`) have their own layers.
const isAlt = ['==', ['get', 'alt'], true];
const isLine = ['all', ['==', ['geometry-type'], 'LineString'], ['!', isAlt]];
const isSea = ['in', ['get', 'mode'], ['literal', ['sea', 'river']]];
// A leg retracing earlier ones is shifted to its right so every pass stays distinguishable: out and
// back already fall on opposite sides, so passes 1–2 sit one step out, passes 3–4 two steps, …
const BACK_OFFSET = 4;
const passStep = ['ceil', ['/', ['coalesce', ['get', 'pass'], ['case', ['==', ['get', 'back'], true], 1, 0]], 2]];
const lineOffset = ['*', BACK_OFFSET, passStep];
/** Footprint offset (icon units): walker's left/right foot plus the pass shift. */
function footOffset(size) {
  const out = ['case'];
  for (const k of [1, 2, 3]) {
    out.push(['all', ['==', ['get', 'side'], 'L'], ['==', passStep, k]], ['literal', [(-6 + k * BACK_OFFSET) / size, 0]]);
    out.push(['==', passStep, k], ['literal', [(6 + k * BACK_OFFSET) / size, 0]]);
  }
  out.push(['==', ['get', 'side'], 'L'], ['literal', [-6 / size, 0]], ['literal', [6 / size, 0]]);
  return out;
}
const EMPTY = { type: 'FeatureCollection', features: [] };

// GeoJSON sources the app draws into are added once and then only emptied or refilled, never removed:
// a source removed while its data is still being sent to the map's worker leaves that request unanswered,
// and MapLibre keeps the request's abort listener (and what it holds) for good — a dozen per journey played
// when every journey re-created its six sources (final review M6).
function putSource(map, id, data) {
  const src = map.getSource(id);
  if (src) src.setData(data);
  else map.addSource(id, { type: 'geojson', data });
}

function clearJourney(map) {
  for (const id of JOURNEY_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of JOURNEY_SOURCES) if (map.getSource(id)) map.getSource(id).setData(EMPTY);
}

function addJourneyLayers(map, source, prefix, color, width) {
  const before = map.getLayer('places-symbol') ? 'places-symbol' : undefined;
  // White casing keeps the line legible on relief and on satellite imagery (fainter under sea dots).
  map.addLayer({
    id: `${prefix}-casing`, type: 'line', source, filter: isLine,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': PAPER, 'line-width': width + 3, 'line-opacity': ['case', isSea, 0.5, 0.9], 'line-offset': lineOffset },
  }, before);
  // a journey whose stop order is only approximate (orderApproximate) is drawn softer
  const line = { 'line-color': color, 'line-width': width, 'line-offset': lineOffset, 'line-opacity': ['case', ['==', ['get', 'loose'], true], 0.55, 1] };
  // line-dasharray cannot be data-driven, so each line style gets its own layer.
  map.addLayer({
    id: `${prefix}-line`, type: 'line', source,
    filter: ['all', isLine, ['!', isSea], ['!=', ['get', 'dashed'], true]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: line,
  }, before);
  map.addLayer({
    id: `${prefix}-line-dashed`, type: 'line', source,
    filter: ['all', isLine, ['!', isSea], ['==', ['get', 'dashed'], true]],
    layout: { 'line-join': 'round' },
    paint: { ...line, 'line-dasharray': [2.4, 1.4] },
  }, before);
  // Sea and river legs: round dots (zero-length dashes with round caps).
  map.addLayer({
    id: `${prefix}-line-sea`, type: 'line', source,
    filter: ['all', isLine, isSea],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { ...line, 'line-width': width + 0.5, 'line-dasharray': [0, 1.9] },
  }, before);
}

/**
 * Alternate routes other scholars propose (Task 17): a thin, faint dashed line under the route, named
 * along the line. Never played, so it stays in the collection colour while the route turns grey.
 */
function addAltLayers(map, color) {
  const before = map.getLayer('places-symbol') ? 'places-symbol' : undefined;
  map.addLayer({
    id: 'journey-alt', type: 'line', source: 'journey', filter: isAlt,
    layout: { 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': 2, 'line-opacity': 0.45, 'line-dasharray': [1, 2.2] },
  }, before);
  map.addLayer({
    id: 'journey-alt-label', type: 'symbol', source: 'journey', filter: isAlt,
    layout: {
      'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': FONT_BOLD, 'text-size': 11.5,
      'text-offset': [0, -0.9], 'symbol-spacing': 400, 'text-allow-overlap': false,
    },
    paint: { 'text-color': color, 'text-opacity': 0.8, 'text-halo-color': PAPER, 'text-halo-width': 2 },
  }, before);
}

// ---- icons drawn in code (registered on demand through `styleimagemissing`) ----
// Names: atl:<kind>:<color>[:<width>]. Colours are #rrggbb. Drawn at 2× for crisp edges.
const PR = 2;
const FOOT_SIZE = 1.15;

function canvasImage(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * PR); c.height = Math.ceil(h * PR);
  const g = c.getContext('2d');
  g.scale(PR, PR);
  draw(g);
  return g.getImageData(0, 0, c.width, c.height);
}

function footShape(g, mirror) {
  // A single sandal-sole print, toes up (north): one outline, wider at the ball, narrow waist, round heel
  // (owner 12-18: simpler than sole + heel + toe dots, which smudged at map size).
  g.save();
  if (mirror) { g.translate(10, 0); g.scale(-1, 1); }
  g.beginPath();
  g.moveTo(5.6, 1.5);
  g.bezierCurveTo(8.6, 1.5, 8.6, 8, 7.2, 10.5);
  g.bezierCurveTo(6.6, 12, 7.2, 14.8, 5, 14.8);
  g.bezierCurveTo(2.8, 14.8, 3, 12, 2.9, 10);
  g.bezierCurveTo(2.4, 6.5, 2.6, 1.5, 5.6, 1.5);
  g.closePath();
  g.restore();
}

function drawIcon(name) {
  const [, kind, color, arg] = name.split(':');
  if (kind === 'sym') {
    // atl:sym:<symbol key>:<colour> — a place symbol (js/map/glyphs.js)
    const [, , key, col] = name.split(':');
    const size = SYMBOL_BOX.default;
    return canvasImage(size, size, g => paintParts(g, symbolParts(key), col, size));
  }
  switch (kind) {
    case 'foot-L':
    case 'foot-R':
      return canvasImage(10, 16, g => {
        footShape(g, kind === 'foot-R');
        g.lineWidth = 2; g.strokeStyle = '#fff'; g.lineJoin = 'round';
        g.stroke(); g.fillStyle = color; g.fill();
      });
    case 'ship-L':
    case 'ship-R':
    case 'boat-L':
    case 'boat-R': {
      const [vk, face] = kind.split('-');
      const v = VESSELS[vk];
      return canvasImage(v.w, v.h, g => drawVesselCanvas(g, vk, face, color));
    }
    case 'arrow':
      return canvasImage(14, 14, g => {
        g.lineCap = 'butt'; g.lineJoin = 'miter';
        g.beginPath(); g.moveTo(2.5, 11); g.lineTo(7, 4); g.lineTo(11.5, 11);
        g.lineWidth = 5.5; g.strokeStyle = '#fff'; g.stroke();
        g.lineWidth = 2.4; g.strokeStyle = color; g.stroke();
      });
    case 'badge':
    case 'badge-sq': {
      const w = Math.max(22, Number(arg) || 22);
      const h = 22;
      return canvasImage(w, h, g => {
        g.beginPath();
        if (kind === 'badge') {
          const r = h / 2 - 1;
          g.arc(r + 1, h / 2, r, Math.PI / 2, Math.PI * 1.5);
          g.arc(w - r - 1, h / 2, r, Math.PI * 1.5, Math.PI / 2);
          g.closePath();
        } else g.rect(1, 1, w - 2, h - 2);
        g.fillStyle = color; g.fill();
        g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
      });
    }
    default:
      return null;
  }
}

function onImageMissing(map) {
  return (e) => {
    const id = e.id;
    if (!id || !id.startsWith('atl:') || map.hasImage(id)) return;
    const img = drawIcon(id);
    if (img) map.addImage(id, img, { pixelRatio: PR });
  };
}

const BADGE_TEXT = ['Noto Sans Bold'];


/**
 * Draws the journey: `fc` is the whole route, `progressFc` the part reached so far. With progress
 * the unreached part is grey; without, the whole route is drawn in the collection colour.
 * Idempotent: replaces any previous journey. Pass null to clear.
 */
export function setJourney(map, fc, color = INK, { progressFc = null } = {}) {
  const st = stateOf(map);
  st.journeyColor = color;
  whenReady(map, () => {
    clearJourney(map);
    if (!fc) return;
    if (!st.imagesBound) { st.imagesBound = true; map.on('styleimagemissing', onImageMissing(map)); }
    const playing = !!progressFc;
    putSource(map, 'journey', fc);
    addAltLayers(map, color);
    addJourneyLayers(map, 'journey', 'journey', playing ? TODO_GREY : color, playing ? 2.5 : 3.5);
    putSource(map, 'journey-progress', progressFc || EMPTY);
    addJourneyLayers(map, 'journey-progress', 'journey-progress', color, 2.5);
    const below = map.getLayer('places-symbol') ? 'places-symbol' : undefined;
    putSource(map, 'journey-foot', EMPTY);
    map.addLayer({
      id: 'journey-foot', type: 'symbol', source: 'journey-foot',
      layout: {
        'icon-image': ['concat', 'atl:foot-', ['get', 'side'], ':', color],
        'icon-rotate': ['get', 'bearing'],
        'icon-rotation-alignment': 'map',
        'icon-pitch-alignment': 'map',
        // icon-offset is in icon units, rotated with the print: +x is to the walker's right.
        'icon-offset': footOffset(FOOT_SIZE),
        'icon-size': FOOT_SIZE,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': ['case', ['get', 'cur'], 1, 0.45] },
    }, below);
    map.addLayer({
      id: 'journey-arrows', type: 'symbol', source: 'journey', filter: ['all', isLine, ['==', ['get', 'arrow'], true]],
      layout: {
        'symbol-placement': 'line-center',
        'icon-image': `atl:arrow:${playing ? TODO_GREY : color}`,
        'icon-rotate': 90, // the chevron is drawn pointing north; along a line, 0 means "east"
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': false,
        'icon-ignore-placement': true,
        'icon-padding': 0,
      },
    }, below);
    putSource(map, 'journey-traveler', EMPTY);
    map.addLayer({
      id: 'journey-traveler', type: 'symbol', source: 'journey-traveler',
      layout: {
        // A side view stays upright; it only turns to face west or east (see faceOf).
        'icon-image': ['concat', 'atl:', ['get', 'kind'], '-', ['get', 'face'], ':', color],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'icon-anchor': 'bottom',
        'icon-offset': [0, 8],
        'icon-size': 1,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
    putSource(map, 'journey-current', EMPTY);
    map.addLayer({
      id: 'journey-current', type: 'circle', source: 'journey-current',
      paint: {
        'circle-radius': 18, 'circle-opacity': 0,
        'circle-stroke-color': INK, 'circle-stroke-width': 3,
      },
    });
    putSource(map, 'journey-badges', st.badges || EMPTY);
    map.addLayer({
      id: 'journey-badge', type: 'symbol', source: 'journey-badges',
      layout: {
        'symbol-sort-key': ['get', 'rank'],
        'icon-image': ['get', 'icon'],
        'icon-size': ['case', ['==', ['get', 'state'], 'cur'], 1.2, 1],
        'icon-allow-overlap': true,
        'icon-ignore-placement': false,
        'text-field': ['get', 'label'],
        'text-font': BADGE_TEXT,
        'text-size': ['case', ['==', ['get', 'state'], 'cur'], 14, 12],
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': '#fff',
        'icon-opacity': ['case', ['==', ['get', 'state'], 'todo'], 0.5, 1],
        'text-opacity': ['case', ['==', ['get', 'state'], 'todo'], 0.75, 1],
      },
    });
    // Stop names beside the badges; they avoid the badges and each other (collision on). MapLibre places the
    // top layer's symbols first, so the names sit just under the badge layer: every badge is placed (and
    // claims its box) before any name. A name never lands on or beside another stop's badge — where its
    // sides are taken it is hidden (the current stop's name goes first, then start/end, then in order) —
    // so on phones a name never reads as another marker's (Task 17: 커틀랜드/뉴욕시).
    map.addLayer({
      id: 'journey-badge-label', type: 'symbol', source: 'journey-badges',
      layout: {
        'symbol-sort-key': ['get', 'rank'],
        'text-field': ['case', ['!=', ['get', 'tag'], ''],
          ['format', ['get', 'name'], {}, '  ', {}, ['get', 'tag'], { 'font-scale': 0.82, 'text-font': ['literal', FONT_BOLD] }],
          ['get', 'name']],
        'text-font': FONT_BOLD,
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 13, 8, 14.5],
        // sides tried in order, each at the badge's radial offset; a stop near a screen edge tries the side
        // facing in first and the side facing out last (Task 47 review: on a phone 「샤론 … 외 2곳 출발」 and
        // 「카테지 … 외 3곳 도착」 ran off the map)
        'text-variable-anchor-offset': BADGE_LABEL_OFFSETS,
        'text-justify': 'auto',
        'text-allow-overlap': false,
        'text-padding': 2,
      },
      // The selected place's stop name: emphasised in place, or hidden (still holding its spot) when the
      // stop is merged and the selected name is drawn instead. Paint only: no stop name moves.
      paint: {
        'text-color': ['case', BADGE_SEL, INK, ['==', ['get', 'state'], 'todo'], '#555555', INK],
        'text-halo-color': ['case', BADGE_SEL, PAPER, SEA_HALO],
        'text-halo-width': ['case', BADGE_SEL, 3.2, 2.4],
        'text-halo-blur': 0,
        'text-opacity': ['case', ['boolean', ['feature-state', 'hide'], false], 0, 1],
      },
    }, 'journey-badge');
    applyBadgeSelection(map);
    refreshFallback(map);
  });
}
const BADGE_SEL = ['boolean', ['feature-state', 'sel'], false];

// Stop-name sides (text-variable-anchor-offset). The radial offset grows with the badge's pill width w
// (0.9 + 0.035·w em), stepped every 8 px of w since an offset collection is a literal.
const BADGE_SIDES = {
  '': ['left', 'right', 'top', 'bottom', 'top-left', 'bottom-right'],
  e: ['right', 'top', 'bottom', 'bottom-right', 'left', 'top-left'], // near the right edge: name to the west
  w: ['left', 'top', 'bottom', 'top-left', 'right', 'bottom-right'], // near the left edge: name to the east
};
const SIDE_DIR = { left: [1, 0], right: [-1, 0], top: [0, 1], bottom: [0, -1], 'top-left': [Math.SQRT1_2, Math.SQRT1_2], 'bottom-right': [-Math.SQRT1_2, -Math.SQRT1_2] };
const sideOffsets = (order, w) => {
  const r = 0.9 + 0.035 * w;
  return ['literal', order.flatMap(a => [a, SIDE_DIR[a].map(d => Math.round(d * r * 100) / 100)])];
};
const BADGE_W_STEPS = Array.from({ length: 14 }, (_, i) => 22 + i * 8); // 22 … 126 px
const byWidth = (order) => ['step', ['get', 'w'], sideOffsets(order, BADGE_W_STEPS[0] + 4),
  ...BADGE_W_STEPS.slice(1).flatMap(w => [w, sideOffsets(order, w + 4)])];
const BADGE_LABEL_OFFSETS = ['match', ['get', 'edge'], 'e', byWidth(BADGE_SIDES.e), 'w', byWidth(BADGE_SIDES.w), byWidth(BADGE_SIDES[''])];
const BADGE_TEXT_PX = 14.5;

/**
 * Which screen edge a stop name would run past from badge b at screen x (px): 'e' | 'w' | ''.
 * The name's width is estimated (one em a Hangul letter; the 출발/도착 tag at 0.82).
 */
function edgeOf(x, b, tag, w, width) {
  if (x === undefined || !width) return '';
  const r = (0.9 + 0.035 * w) * BADGE_TEXT_PX;
  const len = (String(b.name || '').length + (tag ? 2 + tag.length * 0.82 : 0)) * BADGE_TEXT_PX * 0.92;
  const roomE = width - 4 - x - r, roomW = x - r - 4;
  if (len <= roomE && (len <= roomW || x < width / 2)) return roomW >= len ? '' : 'w';
  if (len <= roomW) return 'e';
  return roomW > roomE ? 'e' : 'w'; // fits neither side: the roomier one
}

/**
 * Numbered stop markers. `badges`: [{coord, placeId, name, label, steps, role, state}] where role ∈
 * start | end | startend | mid and state ∈ all | done | cur | todo. null clears.
 */
export function setJourneyBadges(map, badges) {
  const st = stateOf(map);
  const color = st.journeyColor || INK;
  const width = map.getCanvas().clientWidth;
  const fc = {
    type: 'FeatureCollection',
    features: (badges || []).map((b, i) => {
      const w = badgeWidth(b.label);
      const square = b.role !== 'mid';
      const fill = b.state === 'cur' ? INK : color;
      const tag = b.role === 'startend' ? '출발·도착' : b.role === 'start' ? '출발' : b.role === 'end' ? '도착' : '';
      return {
        type: 'Feature',
        id: i, // feature-state key (stop-name emphasis)
        geometry: { type: 'Point', coordinates: b.coord },
        properties: {
          placeId: b.placeId, members: `|${(b.members || [b.placeId]).join('|')}|`, name: b.name, label: b.label, steps: JSON.stringify(b.steps), state: b.state, tag, w,
          edge: edgeOf(b.x, b, tag, w, width),
          icon: `atl:${square ? 'badge-sq' : 'badge'}:${fill}:${w}`,
          // Lower rank = placed first: current, then start/end, then the rest in order.
          rank: b.state === 'cur' ? -2 : square ? -1 : i,
        },
      };
    }),
  };
  st.badges = fc;
  whenReady(map, () => {
    const src = map.getSource('journey-badges');
    if (!src) return;
    src.setData(fc);
    // ids are list positions, so a new list re-keys them
    map.removeFeatureState({ source: 'journey-badges' });
    st.cover = undefined;
    applyBadgeSelection(map);
    refreshFallback(map);
  });
}

/**
 * Footprints (`foot`: [{coord, bearing, side, cur, back}]; undefined leaves them as they are) and
 * the ship/boat (`traveler`: {coord, bearing, kind} | null).
 */
export function setJourneyTravel(map, foot, traveler) {
  whenReady(map, () => {
    const f = map.getSource('journey-foot');
    const t = map.getSource('journey-traveler');
    if (f && foot !== undefined) {
      f.setData({
        type: 'FeatureCollection',
        features: (foot || []).map(p => ({
          type: 'Feature', geometry: { type: 'Point', coordinates: p.coord },
          properties: { bearing: p.bearing, side: p.side, cur: !!p.cur, back: !!p.back, pass: p.pass || 0 },
        })),
      });
    }
    if (t) {
      t.setData({
        type: 'FeatureCollection',
        features: traveler ? [{
          type: 'Feature', geometry: { type: 'Point', coordinates: traveler.coord },
          properties: { bearing: traveler.bearing, kind: traveler.kind, face: faceOf(traveler.bearing) },
        }] : [],
      });
    }
  });
}

/** Called with the clicked badge's step indices (sorted). */
export function onJourneyStopClick(map, fn) {
  stateOf(map).onStopClick = fn;
}

/** Updates only the reached (progress) part of the journey drawn by setJourney. */
export function setJourneyProgress(map, progressFc) {
  whenReady(map, () => {
    const src = map.getSource('journey-progress');
    if (src) src.setData(progressFc);
  });
}

/** Rings the current stop ([lng, lat]) of the playing journey; null clears. */
export function setJourneyCurrent(map, coord) {
  whenReady(map, () => {
    const src = map.getSource('journey-current');
    if (!src) return;
    src.setData({
      type: 'FeatureCollection',
      features: coord ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: coord } }] : [],
    });
  });
}

// ---------- focus (dim places outside the selected journey) ----------
const DIM = 0.2;
const FADE_MS = 300;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    map.setFilter('places-symbol', ['in', ['get', 'id'], ['literal', [...full, ...half]]]);
    map.setPaintProperty('places-symbol', 'icon-opacity', ['case', ['in', ['get', 'id'], ['literal', half]], 0.5, 1]);
  }
  // Names of places outside the journey are hidden; stop names come from journey-badge-label.
  map.setLayoutProperty('places-label', 'visibility', st.focus ? 'none' : 'visible');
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

/**
 * Fit padding on top of the map's own padding: fitBounds/cameraForBounds add their padding to the map's,
 * so the difference gives `pad`. The map's own padding is kept at zero (every easeTo/flyTo goes through
 * core/padding.js freeCamera, guarded by tests/padding.test.mjs), so today this returns `pad` itself; it
 * stays as a safety net should anything leave padding on the map again.
 */
export function relativePadding(map, pad) {
  const cur = map.getPadding();
  const p = typeof pad === 'number' ? { top: pad, right: pad, bottom: pad, left: pad } : pad;
  return {
    top: Math.max(0, p.top - (cur.top || 0)), right: Math.max(0, p.right - (cur.right || 0)),
    bottom: Math.max(0, p.bottom - (cur.bottom || 0)), left: Math.max(0, p.left - (cur.left || 0)),
  };
}

export function fitTo(map, coords, options = {}) {
  if (!coords || !coords.length) return;
  coords = unwrapLngs(coords); // a route in order across the antimeridian frames the short way round
  const b = new maplibregl.LngLatBounds(coords[0], coords[0]);
  for (const c of coords) b.extend(c);
  const opts = { padding: 60, maxZoom: 9, duration: 600, ...options };
  map.fitBounds(b, { ...opts, padding: relativePadding(map, opts.padding) });
}

// ---------- sea crossing (bridge to the schematic) ----------
// The crossing after the last stop of a journey that continues on the schematic (Lehi): a faint dotted
// line — purely illustrative, the route is unknown — and the ship sailing along it. GL layers only.
/**
 * `crossing`: {coords: [[lng, lat]...], ship: {coord, bearing} | null, color} or null to clear.
 * Safe before the style is ready.
 */
export function setCrossing(map, crossing) {
  const st = stateOf(map);
  whenReady(map, () => {
    if (!crossing) {
      for (const id of ['crossing-ship', 'crossing-label', 'crossing-line']) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource('bridge-crossing')) map.getSource('bridge-crossing').setData(EMPTY); // kept: see putSource
      return;
    }
    if (!st.imagesBound) { st.imagesBound = true; map.on('styleimagemissing', onImageMissing(map)); }
    const color = crossing.color || BOM_GREEN;
    const end = crossing.coords[crossing.coords.length - 1];
    const fc = {
      type: 'FeatureCollection',
      features: [
        // the dotted line fades out at sea (core/bridge.js crossingFade): it never reaches a coast
        ...crossingFade(crossing.coords).map(p => ({
          type: 'Feature', properties: { part: 'line', o: p.opacity },
          geometry: { type: 'LineString', coordinates: p.coords },
        })),
        ...(crossing.label ? [{ type: 'Feature', properties: { part: 'label', text: crossing.label }, geometry: { type: 'Point', coordinates: end } }] : []),
        ...(crossing.ship ? [{
          type: 'Feature', properties: { part: 'ship', face: faceOf(crossing.ship.bearing), o: crossing.ship.opacity ?? 1 },
          geometry: { type: 'Point', coordinates: crossing.ship.coord },
        }] : []),
      ],
    };
    putSource(map, 'bridge-crossing', fc);
    if (map.getLayer('crossing-line')) return;
    map.addLayer({
      id: 'crossing-line', type: 'line', source: 'bridge-crossing', filter: ['==', ['get', 'part'], 'line'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': 2.6, 'line-opacity': ['get', 'o'], 'line-dasharray': [0, 2.4] },
    });
    map.addLayer({
      id: 'crossing-label', type: 'symbol', source: 'bridge-crossing', filter: ['==', ['get', 'part'], 'label'],
      layout: {
        'text-field': ['get', 'text'], 'text-font': FONT_BOLD, 'text-size': 13, 'text-line-height': 1.3,
        'text-max-width': 13, 'text-anchor': 'top', 'text-offset': [0, 0.9],
        'text-allow-overlap': true, 'text-ignore-placement': true,
      },
      paint: { 'text-color': '#135A25', 'text-halo-color': PAPER, 'text-halo-width': 2.2, 'text-halo-blur': 0.3 },
    });
    map.addLayer({
      id: 'crossing-ship', type: 'symbol', source: 'bridge-crossing', filter: ['==', ['get', 'part'], 'ship'],
      layout: {
        'icon-image': ['concat', 'atl:ship-', ['get', 'face'], ':', color],
        'icon-rotation-alignment': 'viewport',
        'icon-anchor': 'bottom',
        'icon-offset': [0, 8],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': ['get', 'o'] },
    });
  });
}

// ---------- Book of Mormon portal ----------
// A bracket at sea beside the Americas as a whole, labelled "몰몬경 미 대륙 · 개략도로 보기". It never
// points at a region (the Church takes no position on Book of Mormon geography). Shown only while
// zoomed out with the Americas in view (core/bridge.js portalVisible); clicking it enters the schematic.
const BOM_GREEN = '#23803A';
const PORTAL_LAYERS = ['portal-line', 'portal-label', 'portal-label-low'];
const portals = new WeakMap();
const portalState = (map) => {
  if (!portals.has(map)) portals.set(map, { on: false, onClick: null });
  return portals.get(map);
};

/** Topmost visible portal feature within `tol` px of `point`, or null. */
function portalAt(map, point, tol) {
  if (!portalState(map).on) return null;
  const layers = PORTAL_LAYERS.filter(id => map.getLayer(id));
  if (!layers.length) return null;
  const box = [[point.x - tol, point.y - tol], [point.x + tol, point.y + tol]];
  return map.queryRenderedFeatures(box, { layers })[0] || null;
}

/** White box with a green rule, stretched behind the portal label (nine-slice: the rule stays 1.5 px). */
function addPortalBox(map) {
  if (map.hasImage('portal-box')) return;
  const n = 24;
  const img = canvasImage(n, n, g => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, n, n);
    g.lineWidth = 1.5; g.strokeStyle = BOM_GREEN; g.strokeRect(0.75, 0.75, n - 1.5, n - 1.5);
  });
  map.addImage('portal-box', img, { pixelRatio: PR, stretchX: [[4 * PR, 20 * PR]], stretchY: [[4 * PR, 20 * PR]] });
}

function addPortalLayers(map) {
  if (map.getSource('bom-portal')) return;
  addPortalBox(map);
  map.addSource('bom-portal', { type: 'geojson', data: portalGeoJSON() });
  const before = map.getLayer('places-symbol') ? 'places-symbol' : undefined;
  map.addLayer({
    id: 'portal-line', type: 'line', source: 'bom-portal', filter: ['==', ['get', 'part'], 'bracket'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': BOM_GREEN, 'line-width': 1.6, 'line-dasharray': [3, 2.5], 'line-opacity': 0 },
  }, before);
  const label = (id, part, size, zoom) => ({
    id, type: 'symbol', source: 'bom-portal', filter: ['==', ['get', 'part'], part], ...zoom,
    layout: {
      'text-field': ['get', 'text'],
      'text-font': FONT_BOLD,
      'text-size': size,
      'text-line-height': 1.3,
      'text-justify': 'left',
      'text-max-width': 30,
      'text-anchor': 'left',
      'text-offset': [1.1, 0],
      'text-allow-overlap': true,
      'text-ignore-placement': true,
      'icon-image': 'portal-box',
      'icon-text-fit': 'both',
      'icon-text-fit-padding': [5, 9, 5, 9],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
    paint: { 'text-color': '#135A25', 'text-opacity': 0, 'icon-opacity': 0 },
  });
  // Zoomed far out the label moves south (and shrinks) so it stays off West Africa (core/bridge.js).
  map.addLayer(label('portal-label', 'label', 13, { minzoom: PORTAL_LOW_ZOOM }));
  map.addLayer(label('portal-label-low', 'label-low', ['interpolate', ['linear'], ['zoom'], 0.5, 10.5, PORTAL_LOW_ZOOM, 12], { maxzoom: PORTAL_LOW_ZOOM }));
}

// Phones: a one-line pill with small type and a thinner bracket, so the portal does not take over a
// narrow map; it hangs on the west side of the bracket (toward the map's middle), so it is never cut
// off by the right edge at 320px. Wide screens keep the two-line box east of the bracket.
const PORTAL_SIZE = {
  wide: { field: ['get', 'text'], size: 13, low: ['interpolate', ['linear'], ['zoom'], 0.5, 10.5, PORTAL_LOW_ZOOM, 12], pad: [5, 9, 5, 9], line: 1.6, anchor: 'left', offset: [1.1, 0] },
  compact: { field: ['get', 'short'], size: 12, low: 11, pad: [3, 7, 3, 7], line: 1.1, anchor: 'right', offset: [-1.1, 0] },
};
function applyPortalSize(map, compact) {
  const ps = portalState(map);
  const key = compact ? 'compact' : 'wide';
  if (ps.sized === key) return;
  ps.sized = key;
  const z = PORTAL_SIZE[key];
  for (const layer of ['portal-label', 'portal-label-low']) {
    map.setLayoutProperty(layer, 'text-field', z.field);
    map.setLayoutProperty(layer, 'text-size', layer === 'portal-label' ? z.size : z.low);
    map.setLayoutProperty(layer, 'icon-text-fit-padding', z.pad);
    map.setLayoutProperty(layer, 'text-anchor', z.anchor);
    map.setLayoutProperty(layer, 'text-offset', z.offset);
  }
  map.setPaintProperty('portal-line', 'line-width', z.line);
}

/**
 * Shows or hides the portal (fades; instant under reduced motion). `onClick(e)` is called with the
 * map click event. Safe before the style is ready.
 */
export function setPortal(map, { visible, onClick, compact } = {}) {
  const ps = portalState(map);
  if (onClick) ps.onClick = onClick;
  if (visible !== undefined) ps.on = !!visible;
  if (compact !== undefined) ps.compact = !!compact;
  whenReady(map, () => {
    addPortalLayers(map);
    applyPortalSize(map, ps.compact);
    const t = { duration: reducedMotion() ? 0 : 240, delay: 0 };
    const op = ps.on ? 1 : 0;
    for (const [layer, props] of [['portal-line', ['line-opacity']], ['portal-label', ['text-opacity', 'icon-opacity']], ['portal-label-low', ['text-opacity', 'icon-opacity']]]) {
      for (const prop of props) {
        map.setPaintProperty(layer, `${prop}-transition`, t);
        map.setPaintProperty(layer, prop, layer === 'portal-line' ? op * 0.85 : op);
      }
    }
  });
}

export function setSatellite(map, on) {
  const at = attribs.get(map);
  if (at) at.setSatellite(on);
  whenReady(map, () => {
    const set = (id, show) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none'); };
    set('imagery', on);
    for (const id of VECTOR_LAYER_IDS) set(id, !on);
    if (map.getLayer('era-fill')) paintEras(map, on);
  });
}

// ---------- era overlay (Task 32): approximate ancient boundaries, under everything the app draws ----------
// A hand-coloured atlas plate: a faint wash per region, a wider wash just inside the border (offset to the
// left of each counter-clockwise ring) and a thin dash-dot engraved border; region names letter-spaced.
// All of it sits below the sea names, so routes, place symbols and their labels stay on top and win label
// collisions. One source holds every era; a filter shows one.
const ERA_AREA = ['!', ['has', 'label']];
// each layer's own filter; setEraOverlay and-s it with the era shown
const ERA_FILTERS = {
  'era-fill': ERA_AREA,
  'era-wash': ERA_AREA,
  'era-line': ERA_AREA,
  'era-label': ['all', ['has', 'label'], ['!=', ['get', 'size'], 's']],
  'era-label-s': ['all', ['has', 'label'], ['==', ['get', 'size'], 's']],
};
const ERA_TINTS = ['#B08A3E', '#A8614F', '#6F8A5B', '#5D7F96']; // ochre, madder, sap green, slate: atlas washes
const tintOf = ['match', ['get', 'tint'], 1, ERA_TINTS[1], 2, ERA_TINTS[2], 3, ERA_TINTS[3], ERA_TINTS[0]];
const isRegion = ['==', ['get', 'kind'], 'region'];
const ERA_INK = '#5B4A33'; // sepia engraving ink for borders and names

function addEraLayers(map, data) {
  map.addSource('eras', { type: 'geojson', data });
  const before = map.getLayer('sea-label') ? 'sea-label' : undefined;
  const area = ERA_AREA;
  map.addLayer({ id: 'era-fill', type: 'fill', source: 'eras', filter: area, paint: { 'fill-color': tintOf, 'fill-antialias': false } }, before);
  map.addLayer({
    id: 'era-wash', type: 'line', source: 'eras', filter: area,
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': tintOf,
      'line-width': ['interpolate', ['linear'], ['zoom'], 3, 3, 7, 7, 10, 10],
      'line-offset': ['interpolate', ['linear'], ['zoom'], 3, -1.5, 7, -3.5, 10, -5],
    },
  }, before);
  map.addLayer({
    id: 'era-line', type: 'line', source: 'eras', filter: area,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1, 8, 1.5], 'line-dasharray': [5, 2, 0.5, 2] },
  }, before);
  const label = (id, filter, size, extra = {}) => ({
    id, type: 'symbol', source: 'eras', filter, ...extra,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': FONT,
      'text-size': size,
      'text-letter-spacing': 0.32,
      'text-max-width': 6,
      'text-allow-overlap': false,
      'text-padding': 4,
    },
  });
  map.addLayer(label('era-label', ERA_FILTERS['era-label'],
    ['interpolate', ['linear'], ['zoom'], 3, ['match', ['get', 'size'], 'l', 13, 11.5], 7, ['match', ['get', 'size'], 'l', 17, 14]]), before);
  map.addLayer(label('era-label-s', ERA_FILTERS['era-label-s'],
    ['interpolate', ['linear'], ['zoom'], 6, 11, 9, 14], { minzoom: 6 }), before);
}

/** Paint for the basemap: washes on the white plate, lighter ink with a dark halo over the imagery. */
function paintEras(map, satellite) {
  const regionOr = (v, other) => ['case', isRegion, v, other];
  map.setPaintProperty('era-fill', 'fill-opacity', regionOr(satellite ? 0.16 : 0.1, 0));
  map.setPaintProperty('era-wash', 'line-opacity', regionOr(satellite ? 0.4 : 0.26, satellite ? 0.18 : 0.12));
  map.setPaintProperty('era-line', 'line-color', satellite ? '#F4EBD8' : ERA_INK);
  map.setPaintProperty('era-line', 'line-opacity', satellite ? 0.9 : 0.75);
  for (const id of ['era-label', 'era-label-s']) {
    map.setPaintProperty(id, 'text-color', satellite ? '#F7F1E3' : ERA_INK);
    map.setPaintProperty(id, 'text-halo-color', satellite ? 'rgba(20,18,14,0.75)' : COLORS.land);
    map.setPaintProperty(id, 'text-halo-width', 1.4);
    map.setPaintProperty(id, 'text-opacity', regionOr(1, 0.75));
  }
}

/**
 * Shows the boundaries of one era (`era` id; null hides them). `data` is the overlay FeatureCollection,
 * needed the first time only (it is fetched lazily by the layers popover).
 */
export function setEraOverlay(map, { data = null, era = null, satellite = false } = {}) {
  whenReady(map, () => {
    if (!map.getSource('eras')) {
      if (!data || !era) return;
      addEraLayers(map, data);
    }
    paintEras(map, satellite);
    for (const [id, own] of Object.entries(ERA_FILTERS)) {
      map.setFilter(id, ['all', own, ['==', ['get', 'era'], era || '']]);
      map.setLayoutProperty(id, 'visibility', era ? 'visible' : 'none');
    }
  });
}
