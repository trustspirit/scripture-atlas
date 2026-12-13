import { pickNearest, shouldZoomIn } from '../core/pick.js';
import { baseStyle, VECTOR_LAYER_IDS } from './style.js';

const FONT = ['Noto Sans Regular'];
const LOCAL_FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic',sans-serif";
const empty = () => ({ type: 'FeatureCollection', features: [] });

export function createMap(container) {
  const map = new maplibregl.Map({
    container,
    style: baseStyle({ satellite: false }),
    center: [35.2, 31.8],
    zoom: 4,
    attributionControl: false,
    localIdeographFontFamily: LOCAL_FONT,
  });
  map.addControl(new maplibregl.AttributionControl({
    compact: true,
    customAttribution: 'Map data © OpenFreeMap, © OpenStreetMap contributors · Relief & imagery © Esri · Coordinates: OpenBible.info (CC BY 4.0)',
  }));
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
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
      const q = st.queue.splice(0);
      for (const fn of q) {
        try { fn(); } catch (err) { console.error('map update failed', err); }
      }
    });
  }
  return st;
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
    if (!map.getLayer('places-circle')) {
      map.addLayer({
        id: 'places-circle', type: 'circle', source: 'places',
        paint: {
          'circle-radius': 5,
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#fff',
          'circle-stroke-width': 1.5,
        },
      });
      map.addLayer({
        id: 'places-label', type: 'symbol', source: 'places',
        layout: {
          'text-field': ['get', 'nameKo'],
          'text-font': FONT,
          'text-size': 12,
          'text-offset': [0.8, 0],
          'text-anchor': 'left',
          'text-allow-overlap': false,
        },
        paint: { 'text-color': '#111', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
      });
      map.addLayer({
        id: 'places-selected', type: 'circle', source: 'places',
        filter: ['==', ['get', 'id'], stateOf(map).selectedId || ''],
        paint: {
          'circle-radius': 10, 'circle-color': '#fff', 'circle-opacity': 0,
          'circle-stroke-color': '#111', 'circle-stroke-width': 2.5,
        },
      }, 'places-label');
    }
    const st = stateOf(map);
    st.onClick = onClick;
    if (!st.bound) { st.bound = true; bindPlaceInteraction(map, st); }
  });
}

const PLACE_LAYERS = ['places-circle', 'places-label'];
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
  map.on('mousemove', (e) => {
    map.getCanvas().style.cursor = candidatesAt(map, e.point, TOL_MOUSE).length ? 'pointer' : '';
  });
  map.on('click', (e) => {
    const tol = isTouch(e) ? TOL_TOUCH : TOL_MOUSE;
    const cands = candidatesAt(map, e.point, tol);
    if (!cands.length) return;
    if (shouldZoomIn(e.point, cands, tol, map.getZoom())) {
      map.easeTo({ center: e.lngLat, zoom: map.getZoom() + CLUSTER_ZOOM_STEP });
      return;
    }
    const id = pickNearest(e.point, cands);
    if (id && st.onClick) st.onClick(id);
  });
}

/** Rings the selected place's dot (null clears). Safe to call before the style is ready. */
export function setSelectedPlace(map, id) {
  const st = stateOf(map);
  st.selectedId = id || null;
  whenReady(map, () => {
    if (map.getLayer('places-selected')) map.setFilter('places-selected', ['==', ['get', 'id'], st.selectedId || '']);
  });
}

const JOURNEY_SOURCES = ['journey', 'journey-progress'];
const JOURNEY_LAYERS = [
  'journey-line-dashed', 'journey-line', 'journey-stops',
  'journey-progress-line-dashed', 'journey-progress-line', 'journey-progress-stops',
];

function clearJourney(map) {
  for (const id of JOURNEY_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of JOURNEY_SOURCES) if (map.getSource(id)) map.removeSource(id);
}

function addJourneyLayers(map, source, prefix, color, opacity) {
  const before = map.getLayer('places-circle') ? 'places-circle' : undefined;
  const line = { 'line-color': color, 'line-width': 3, 'line-opacity': opacity };
  const isLine = ['==', ['geometry-type'], 'LineString'];
  // line-dasharray cannot be data-driven, so dashed segments get their own layer.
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
    paint: { ...line, 'line-dasharray': [2, 2] },
  }, before);
  map.addLayer({
    id: `${prefix}-stops`, type: 'circle', source,
    filter: ['==', ['geometry-type'], 'Point'],
    paint: {
      'circle-radius': 4, 'circle-color': '#fff', 'circle-opacity': opacity,
      'circle-stroke-color': color, 'circle-stroke-width': 2, 'circle-stroke-opacity': opacity,
    },
  }, before);
}

/**
 * Draws `fc` (the whole route) faintly; with `progressFc` the part reached so far is drawn solid
 * on top. Idempotent: replaces any previous journey. Pass null to clear.
 */
export function setJourney(map, fc, color = '#111111', { progressFc = null } = {}) {
  whenReady(map, () => {
    clearJourney(map);
    if (!fc) return;
    map.addSource('journey', { type: 'geojson', data: fc });
    addJourneyLayers(map, 'journey', 'journey', color, progressFc ? 0.25 : 1);
    if (progressFc) {
      map.addSource('journey-progress', { type: 'geojson', data: progressFc });
      addJourneyLayers(map, 'journey-progress', 'journey-progress', color, 1);
    }
  });
}

/** Updates only the solid (progress) part of the journey drawn by setJourney. */
export function setJourneyProgress(map, progressFc) {
  whenReady(map, () => {
    const src = map.getSource('journey-progress');
    if (src) src.setData(progressFc);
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
    const set = (id, show) => map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
    set('imagery', on);
    for (const id of VECTOR_LAYER_IDS) set(id, !on);
  });
}
