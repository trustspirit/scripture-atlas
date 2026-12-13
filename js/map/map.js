import { pickPlace, shouldZoomIn } from '../core/pick.js';
import { baseStyle, VECTOR_LAYER_IDS } from './style.js';

// Every map-attached visual (dots, labels, rings, routes) is a GL layer, so it moves in the same frame
// as the map. No DOM overlays that track coordinates.
const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
const LOCAL_FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic',sans-serif";
const INK = '#111111';
const TODO_GREY = '#6E6E6E';

const CREDITS = [
  ['© OpenFreeMap', 'https://openfreemap.org'],
  ['© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'],
  ['Relief & imagery © Esri', 'https://www.esri.com'],
  ['Coordinates: OpenBible.info (CC BY 4.0)', 'https://www.openbible.info/geo/'],
];

/** Collapsed credits: an "i" button that expands to the full attribution on click. */
class AttributionToggle {
  onAdd() {
    const box = document.createElement('div');
    box.className = 'maplibregl-ctrl atl-attrib';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'atl-attrib__btn';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', '지도 출처 보기');
    btn.textContent = 'i';
    const panel = document.createElement('p');
    panel.className = 'atl-attrib__text';
    panel.id = 'map-credits';
    panel.hidden = true;
    btn.setAttribute('aria-controls', panel.id);
    CREDITS.forEach(([label, url], i) => {
      if (i) panel.append(' · ');
      const a = document.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = label;
      panel.append(a);
    });
    btn.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      btn.setAttribute('aria-expanded', String(!panel.hidden));
      box.classList.toggle('is-open', !panel.hidden);
    });
    box.append(panel, btn);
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

/** Plain black box stretched behind the selected place's label (icon-text-fit). */
function addImages(map) {
  if (map.hasImage('label-box')) return;
  const n = 8;
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) data.set([17, 17, 17, 255], i * 4);
  map.addImage('label-box', { width: n, height: n, data });
}

function whenReady(map, fn) {
  const st = stateOf(map);
  if (st.ready) fn();
  else st.queue.push(fn);
}

function upsertSource(map, id, data) {
  const src = map.getSource(id);
  if (src) src.setData(data);
  else map.addSource(id, { type: 'geojson', data });
}

const selectedFilter = (id) => ['==', ['get', 'id'], id || ''];

export function setPlaces(map, places, colorFor, onClick) {
  const data = {
    type: 'FeatureCollection',
    features: places.filter(p => p.coord).map(p => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: p.coord },
      properties: { id: p.id, nameKo: p.nameKo, color: colorFor(p.id) },
    })),
  };
  whenReady(map, () => {
    upsertSource(map, 'places', data);
    if (!map.getLayer('places-circle')) addPlaceLayers(map);
    const st = stateOf(map);
    st.onClick = onClick;
    if (!st.bound) { st.bound = true; bindPlaceInteraction(map, st); }
  });
}

function addPlaceLayers(map) {
  const sel = stateOf(map).selectedId;
  const radius = ['interpolate', ['linear'], ['zoom'], 3, 4.5, 8, 6.5];
  // Thin dark outline under the white stroke: the dot reads on pale terrain and on imagery alike.
  map.addLayer({
    id: 'places-outline', type: 'circle', source: 'places',
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 6.75, 8, 8.75], 'circle-color': INK, 'circle-opacity': 0.55 },
  });
  map.addLayer({
    id: 'places-circle', type: 'circle', source: 'places',
    paint: {
      'circle-radius': radius,
      'circle-color': ['get', 'color'],
      'circle-stroke-color': '#fff',
      'circle-stroke-width': 1.75,
    },
  });
  map.addLayer({
    id: 'places-selected', type: 'circle', source: 'places',
    filter: selectedFilter(sel),
    paint: {
      'circle-radius': 13, 'circle-color': '#fff', 'circle-opacity': 0,
      'circle-stroke-color': INK, 'circle-stroke-width': 2.5,
    },
  });
  map.addLayer({
    id: 'places-label', type: 'symbol', source: 'places',
    filter: ['!', selectedFilter(sel)],
    layout: {
      'text-field': ['get', 'nameKo'],
      'text-font': FONT,
      'text-size': ['interpolate', ['linear'], ['zoom'], 3, 12.5, 8, 14],
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
      'text-radial-offset': 0.85,
      'text-justify': 'auto',
      'text-allow-overlap': false,
      'text-padding': 3,
    },
    paint: { 'text-color': INK, 'text-halo-color': '#fff', 'text-halo-width': 2, 'text-halo-blur': 0.4 },
  });
  // Selected place: white bold name on a black box, always shown.
  map.addLayer({
    id: 'places-selected-label', type: 'symbol', source: 'places',
    filter: selectedFilter(sel),
    layout: {
      'text-field': ['get', 'nameKo'],
      'text-font': FONT_BOLD,
      'text-size': 15,
      'text-anchor': 'left',
      'text-offset': [1.3, 0],
      'text-allow-overlap': true,
      'text-ignore-placement': true,
      'icon-image': 'label-box',
      'icon-text-fit': 'both',
      'icon-text-fit-padding': [3, 6, 3, 6],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
    paint: { 'text-color': '#fff' },
  });
}

const PLACE_LAYERS = ['places-circle', 'places-label', 'places-selected-label'];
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
  return map.queryRenderedFeatures(box, { layers }).map(f => {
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
      map.getCanvas().style.cursor = candidatesAt(map, pending, TOL_MOUSE).length ? 'pointer' : '';
    });
  });
  map.on('movestart', () => { map.getCanvas().style.cursor = ''; });
  map.on('click', (e) => {
    const tol = isTouch(e) ? TOL_TOUCH : TOL_MOUSE;
    const cands = candidatesAt(map, e.point, tol);
    if (!cands.length) return;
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

const LABEL_LAYERS = ['places-selected-label', 'places-label'];

/** Ids of place labels drawn exactly under `point` (1px box), topmost first. */
function labelsAt(map, point) {
  const layers = LABEL_LAYERS.filter(id => map.getLayer(id));
  if (!layers.length) return [];
  const box = [[point.x - 1, point.y - 1], [point.x + 1, point.y + 1]];
  return map.queryRenderedFeatures(box, { layers }).map(f => f.properties.id);
}

/** Rings the selected place's dot and boxes its label (null clears). Safe to call before the style is ready. */
export function setSelectedPlace(map, id) {
  const st = stateOf(map);
  st.selectedId = id || null;
  whenReady(map, () => {
    if (!map.getLayer('places-selected')) return;
    map.setFilter('places-selected', selectedFilter(st.selectedId));
    map.setFilter('places-selected-label', selectedFilter(st.selectedId));
    map.setFilter('places-label', ['!', selectedFilter(st.selectedId)]);
  });
}

// ---------- journey ----------
// Layer stack (bottom → top), all inserted under the place dots:
//   journey-casing, journey-line(-dashed)            whole route (grey while playing, else colour)
//   journey-progress-casing, journey-progress-line(-dashed)   reached part, collection colour
//   journey-stops, journey-progress-stops
//   journey-current                                  ring on the current stop (above dots)
// Task 7d adds smoothing, arrows, numbered markers and travel animation on top of these sources.
const JOURNEY_SOURCES = ['journey', 'journey-progress', 'journey-current'];
const JOURNEY_LAYERS = [
  'journey-casing', 'journey-line', 'journey-line-dashed', 'journey-stops',
  'journey-progress-casing', 'journey-progress-line', 'journey-progress-line-dashed', 'journey-progress-stops',
  'journey-current',
];
const isLine = ['==', ['geometry-type'], 'LineString'];

function clearJourney(map) {
  for (const id of JOURNEY_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of JOURNEY_SOURCES) if (map.getSource(id)) map.removeSource(id);
}

function addJourneyLayers(map, source, prefix, color, width) {
  const before = map.getLayer('places-outline') ? 'places-outline' : undefined;
  // White casing keeps the line legible on relief and on satellite imagery.
  map.addLayer({
    id: `${prefix}-casing`, type: 'line', source, filter: isLine,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#fff', 'line-width': width + 3, 'line-opacity': 0.9 },
  }, before);
  const line = { 'line-color': color, 'line-width': width };
  // line-dasharray cannot be data-driven, so dashed (uncertain) segments get their own layer.
  map.addLayer({
    id: `${prefix}-line`, type: 'line', source,
    filter: ['all', isLine, ['!=', ['get', 'dashed'], true]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: line,
  }, before);
  map.addLayer({
    id: `${prefix}-line-dashed`, type: 'line', source,
    filter: ['all', isLine, ['==', ['get', 'dashed'], true]],
    layout: { 'line-join': 'round' },
    paint: { ...line, 'line-dasharray': [1.6, 1.2] },
  }, before);
  map.addLayer({
    id: `${prefix}-stops`, type: 'circle', source,
    filter: ['==', ['geometry-type'], 'Point'],
    paint: {
      'circle-radius': 5, 'circle-color': '#fff',
      'circle-stroke-color': color, 'circle-stroke-width': 2.5,
    },
  }, before);
}

/**
 * Draws the journey: `fc` is the whole route, `progressFc` the part reached so far. With progress
 * the unreached part is grey; without, the whole route is drawn in the collection colour.
 * Idempotent: replaces any previous journey. Pass null to clear.
 */
export function setJourney(map, fc, color = INK, { progressFc = null } = {}) {
  whenReady(map, () => {
    clearJourney(map);
    if (!fc) return;
    map.addSource('journey', { type: 'geojson', data: fc });
    addJourneyLayers(map, 'journey', 'journey', progressFc ? TODO_GREY : color, progressFc ? 2.5 : 3.5);
    map.addSource('journey-progress', { type: 'geojson', data: progressFc || { type: 'FeatureCollection', features: [] } });
    addJourneyLayers(map, 'journey-progress', 'journey-progress', color, 4);
    map.addSource('journey-current', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'journey-current', type: 'circle', source: 'journey-current',
      paint: {
        'circle-radius': 15, 'circle-opacity': 0,
        'circle-stroke-color': INK, 'circle-stroke-width': 3,
      },
    }, map.getLayer('places-label') ? 'places-label' : undefined);
  });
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

export function fitTo(map, coords, options = {}) {
  if (!coords || !coords.length) return;
  const b = new maplibregl.LngLatBounds(coords[0], coords[0]);
  for (const c of coords) b.extend(c);
  map.fitBounds(b, { padding: 60, maxZoom: 9, duration: 600, ...options });
}

export function setSatellite(map, on) {
  whenReady(map, () => {
    const set = (id, show) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none'); };
    set('imagery', on);
    for (const id of VECTOR_LAYER_IDS) set(id, !on);
  });
}
