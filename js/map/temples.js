// F4 temple layer: today's dedicated temples (data/temples.json) as small engraved outlines (core/glyphs.js
// 'mtemple'), their names from zoom 7, and the open temple's crosshair. Under every place layer, so a
// scripture place always wins a tap and a label spot. The temples drawn (the ruler's range) are chosen by
// the caller (core/temples.js visibleTemples); clicks go through events.js (a place under the tap wins).
import { PAPER, INK } from '../core/glyphs.js';
import { stateOf, whenReady, EMPTY, FONT } from './state.js';
import { bindIcons } from './icons.js';

const SELECTED = ['boolean', ['feature-state', 'selected'], false];

function addTempleLayers(map) {
  bindIcons(map);
  // below the places (added before them when they are there already)
  const before = map.getLayer('places-symbol') ? 'places-symbol' : undefined;
  map.addLayer({
    id: 'temples-symbol', type: 'symbol', source: 'temples',
    layout: {
      'icon-image': 'atl:mtemple',
      'icon-size': ['interpolate', ['linear'], ['zoom'], 2, 0.7, 8, 1],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  }, before);
  map.addLayer({
    id: 'temples-selected', type: 'symbol', source: 'temples',
    layout: { 'icon-image': 'atl:focus', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
    paint: { 'icon-opacity': ['case', SELECTED, 1, 0] },
  }, before);
  map.addLayer({
    id: 'temples-label', type: 'symbol', source: 'temples', minzoom: 7,
    layout: {
      'text-field': ['get', 'nameKo'],
      'text-font': FONT,
      'text-size': 11.5,
      'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
      'text-radial-offset': 0.9,
      'text-allow-overlap': false,
      'text-padding': 2,
    },
    paint: {
      'text-color': ['case', SELECTED, INK, '#4A4E52'],
      'text-halo-color': PAPER, 'text-halo-width': ['case', SELECTED, 3, 1.8], 'text-halo-blur': 0,
    },
  }, before);
}

function applyTempleSelection(map) {
  const st = stateOf(map);
  if (!map.getSource('temples')) return;
  if (st.templeShown && st.templeShown !== st.templeSelected) map.setFeatureState({ source: 'temples', id: st.templeShown }, { selected: false });
  if (st.templeSelected) map.setFeatureState({ source: 'temples', id: st.templeSelected }, { selected: true });
  st.templeShown = st.templeSelected;
}

/**
 * Draws `temples` (data/temples.json entries; [] or null clears the layer) and calls `onClick(id)` when one
 * is tapped. Safe before the style has loaded.
 */
export function setTemples(map, temples, onClick = null) {
  const data = !temples || !temples.length ? EMPTY : {
    type: 'FeatureCollection',
    features: temples.map(t => ({ type: 'Feature', geometry: { type: 'Point', coordinates: t.coord }, properties: { id: t.id, nameKo: t.nameKo } })),
  };
  const st = stateOf(map);
  st.onTempleClick = onClick;
  whenReady(map, () => {
    // the cities whose badge stands for one of these temples drop the badge (js/map/places.js PLACE_SYM)
    map.setGlobalStateProperty('templesOn', data !== EMPTY);
    if (map.getSource('temples')) map.getSource('temples').setData(data);
    else {
      map.addSource('temples', { type: 'geojson', data, promoteId: 'id' });
      addTempleLayers(map);
    }
    st.templeShown = null;
    applyTempleSelection(map);
  });
}

/** Rings the open temple (null clears). Safe before the style has loaded. */
export function setSelectedTemple(map, id) {
  const st = stateOf(map);
  st.templeSelected = id || null;
  whenReady(map, () => applyTempleSelection(map));
}

