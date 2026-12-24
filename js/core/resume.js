// Where a reader left the atlas, as an address: for a page that shows it in a frame and opens it there again (js/host.js),
// because a browser may forget everything in a frame between two visits. What is open has its link as ever (core/hash.js);
// beside it stands the little that a link does not hold: the camera of a map with nothing open, the eras and years that
// were chosen, and the switches of 「지도 설정·기호」. Read only in a frame (js/main.js). Pure, no DOM.
import { hashFor } from './hash.js';
import { outsidePerson } from './people.js';
import { BOOL_KEYS, LAYER_DEFAULTS, readLayerPrefs } from './prefs.js';

const round = (n, digits) => String(Number(n.toFixed(digits)));
const end = (year) => (Number.isFinite(year) ? String(year) : '');

/**
 * '#at=<lng>,<lat>,<zoom>&collections=…&years=<from>,<to>&layers=…&era=…' behind the link of what is open; '' for the
 * atlas as it is found. `camera`: {lng, lat, zoom}, or null for the first view. `allIds`: every collection id.
 */
export function resumeHash(state, camera, allIds) {
  const open = hashFor(state).slice(1);
  const { collections, yearRange } = outsidePerson(state);
  const parts = open ? [open] : [];
  if (!open && camera) parts.push(`at=${round(camera.lng, 4)},${round(camera.lat, 4)},${round(camera.zoom, 2)}`);
  if (collections.size < allIds.length) parts.push(`collections=${[...collections].join(',')}`);
  if (yearRange) parts.push(`years=${yearRange.map(end).join(',')}`);
  if (BOOL_KEYS.some(k => state[k] !== !!LAYER_DEFAULTS[k])) parts.push(`layers=${BOOL_KEYS.filter(k => state[k]).join(',') || 'none'}`);
  if (state.eraChoice !== 'auto') parts.push(`era=${state.eraChoice}`);
  return parts.length ? `#${parts.join('&')}` : '';
}

function cameraIn(text) {
  const m = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,2}(?:\.\d+)?),(\d{1,2}(?:\.\d+)?)$/.exec(text || '');
  if (!m) return null;
  const [lng, lat, zoom] = m.slice(1).map(Number);
  return Math.abs(lng) <= 180 && Math.abs(lat) <= 85 && zoom <= 22 ? { center: [lng, lat], zoom } : null;
}

function yearsIn(text) {
  const m = /^(-?\d{1,5})?,(-?\d{1,5})?$/.exec(text || '');
  if (!m || (!m[1] && !m[2])) return null;
  const range = [m[1] ? Number(m[1]) : -Infinity, m[2] ? Number(m[2]) : Infinity];
  return range[0] <= range[1] ? range : null;
}

function switchesIn(text) {
  const on = text ? text.split(',') : [];
  if (!on.length || (text !== 'none' && !on.every(k => BOOL_KEYS.includes(k)))) return {};
  return Object.fromEntries(BOOL_KEYS.map(k => [k, on.includes(k)]));
}

/**
 * What resumeHash wrote beside the link, whose own parts (collections= among them) are read by core/hash.js:
 * {camera: {center, zoom} | null, state: a patch for the first state}. Anything malformed is dropped.
 */
export function resumeIn(hash) {
  const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const yearRange = yearsIn(params.get('years'));
  return {
    camera: cameraIn(params.get('at')),
    state: {
      ...(yearRange ? { yearRange } : {}),
      ...switchesIn(params.get('layers')),
      ...readLayerPrefs(JSON.stringify({ eraChoice: params.get('era') })),
    },
  };
}
