// The atlas map (MapLibre GL): created here with its controls; the satellite switch. What it draws lives
// beside it — places.js (dots, names, selection, focus), events.js (hover and click), journey.js (routes,
// stops, the traveller), bridge.js (the sea crossing and the Book of Mormon portal), eras.js (the era
// overlay), camera.js (fitting) — over the per-map state in state.js. js/map/facade.js is what the ui uses.
import { baseStyle, VECTOR_LAYER_IDS } from './style.js';
import { TEXT_FONT } from '../core/glyphs.js';
import { stateOf, whenReady } from './state.js';
import { AttributionToggle, setCreditsSatellite } from './credits.js';
import { paintEras } from './eras.js';
import { showLayer } from './visibility.js';

// Every map-attached visual (dots, labels, rings, routes) is a GL layer, so it moves in the same frame
// as the map. No DOM overlays that track coordinates.
const LOCAL_FONT = TEXT_FONT;

// MapLibre's own names for the map and its buttons are English; a screen reader says them.
const LOCALE = { 'Map.Title': '지도 (화살표 키로 움직이고 +와 − 키로 확대)', 'NavigationControl.ZoomIn': '확대', 'NavigationControl.ZoomOut': '축소' };

export function createMap(container) {
  const map = new maplibregl.Map({
    container,
    style: baseStyle({ satellite: false }),
    center: [33, 34],
    zoom: 4,
    attributionControl: false,
    localIdeographFontFamily: LOCAL_FONT,
    locale: LOCALE,
    // north stays up and the map flat: there is no compass to turn it back, and the graticule and the scale read so
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new AttributionToggle(), 'bottom-right');
  stateOf(map); // register the style listener now, before it can fire
  return map;
}

export function setSatellite(map, on) {
  setCreditsSatellite(map, on);
  whenReady(map, () => {
    showLayer(map, 'imagery', on);
    for (const id of VECTOR_LAYER_IDS) showLayer(map, id, !on);
    if (map.getLayer('era-fill')) paintEras(map, on);
  });
}
