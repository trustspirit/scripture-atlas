// The atlas map (MapLibre GL): created here with its controls; the satellite switch. What it draws lives
// beside it — places.js (dots, names, selection, focus), events.js (hover and click), journey.js (routes,
// stops, the traveller), bridge.js (the sea crossing and the Book of Mormon portal), eras.js (the era
// overlay), camera.js (fitting) — over the per-map state in state.js. js/map/facade.js is what the ui uses.
import { baseStyle, VECTOR_LAYER_IDS } from './style.js';
import { stateOf, whenReady } from './state.js';
import { AttributionToggle, setCreditsSatellite } from './credits.js';
import { paintEras } from './eras.js';

// Every map-attached visual (dots, labels, rings, routes) is a GL layer, so it moves in the same frame
// as the map. No DOM overlays that track coordinates.
const LOCAL_FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic',sans-serif";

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

export function setSatellite(map, on) {
  setCreditsSatellite(map, on);
  whenReady(map, () => {
    const set = (id, show) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none'); };
    set('imagery', on);
    for (const id of VECTOR_LAYER_IDS) set(id, !on);
    if (map.getLayer('era-fill')) paintEras(map, on);
  });
}
