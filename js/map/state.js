// Per-map state shared by the map modules: the style-ready flag and the updates queued before it, the
// selection and journey state the layers read, and the GeoJSON sources the app draws into. Also the label
// fonts (served with the basemap's glyphs).
import { addImages } from './icons.js';
import { COLORS } from './style.js';

export const FONT = ['Noto Sans Regular'];
export const FONT_BOLD = ['Noto Sans Bold'];
export const SEA_HALO = COLORS.water; // label halo: the sea colour

// Per-map state: style-ready flag, queued updates, and the places click handler.
// `style.load`, not `load`: that one waits for every basemap tile in view, so one slow tile kept all the places
// off the map. isStyleLoaded() is false whenever tiles are in flight, so it cannot be asked instead.
const states = new WeakMap();

export function stateOf(map) {
  let st = states.get(map);
  if (!st) {
    st = { ready: false, queue: [], onClick: null, bound: false, selectedId: null };
    states.set(map, st);
    map.once('style.load', () => {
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

export function whenReady(map, fn) {
  const st = stateOf(map);
  if (st.ready) fn();
  else st.queue.push(fn);
}

export const EMPTY = { type: 'FeatureCollection', features: [] };

// the tappable layers of the temple (F4) and person (F3) modules, known to events.js without loading them
export const TEMPLE_LAYERS = ['temples-symbol', 'temples-label'];
export const PERSON_LAYERS = ['person-badge'];

// GeoJSON sources the app draws into are added once and then only emptied or refilled, never removed:
// a source removed while its data is still being sent to the map's worker leaves that request unanswered,
// and MapLibre keeps the request's abort listener (and what it holds) for good — a dozen per journey played
// when every journey re-created its six sources (final review M6).
export function putSource(map, id, data) {
  const src = map.getSource(id);
  if (src) src.setData(data);
  else map.addSource(id, { type: 'geojson', data });
}
