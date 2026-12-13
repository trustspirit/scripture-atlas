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
    st = { ready: false, queue: [], clickHandler: null };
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
      map.on('mouseenter', 'places-circle', () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'places-circle', () => { map.getCanvas().style.cursor = ''; });
    }
    const st = stateOf(map);
    if (st.clickHandler) map.off('click', 'places-circle', st.clickHandler);
    st.clickHandler = (e) => {
      const f = e.features && e.features[0];
      if (f && onClick) onClick(f.properties.id);
    };
    map.on('click', 'places-circle', st.clickHandler);
  });
}

const JOURNEY_LAYERS = ['journey-line-dashed', 'journey-line', 'journey-stops'];

function clearJourney(map) {
  for (const id of JOURNEY_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource('journey')) map.removeSource('journey');
}

export function setJourney(map, fc, color = '#111111') {
  whenReady(map, () => {
    clearJourney(map);
    if (!fc) return;
    map.addSource('journey', { type: 'geojson', data: fc });
    const line = { 'line-color': color, 'line-width': 3 };
    const isLine = ['==', ['geometry-type'], 'LineString'];
    // line-dasharray cannot be data-driven, so dashed segments get their own layer.
    map.addLayer({
      id: 'journey-line', type: 'line', source: 'journey',
      filter: ['all', isLine, ['!=', ['get', 'dashed'], true]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: line,
    }, map.getLayer('places-circle') ? 'places-circle' : undefined);
    map.addLayer({
      id: 'journey-line-dashed', type: 'line', source: 'journey',
      filter: ['all', isLine, ['==', ['get', 'dashed'], true]],
      layout: { 'line-join': 'round' },
      paint: { ...line, 'line-dasharray': [2, 2] },
    }, map.getLayer('places-circle') ? 'places-circle' : undefined);
    map.addLayer({
      id: 'journey-stops', type: 'circle', source: 'journey',
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': 4, 'circle-color': '#fff',
        'circle-stroke-color': color, 'circle-stroke-width': 2,
      },
    }, map.getLayer('places-circle') ? 'places-circle' : undefined);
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
