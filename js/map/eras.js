import { COLORS } from './style.js';
import { whenReady, FONT } from './state.js';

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
export function paintEras(map, satellite) {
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
