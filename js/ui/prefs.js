// Storage for the 「지도 설정·기호」 menu's remembered switches (js/core/prefs.js); quiet where storage is unavailable.
import { LAYER_DEFAULTS, LAYER_PREFS_KEY, readLayerPrefs, withLayerPref } from '../core/prefs.js';

const get = () => { try { return localStorage.getItem(LAYER_PREFS_KEY); } catch { return null; } };

/** The remembered switches over the defaults, as a state patch for the first state. */
export function loadLayerPrefs() { return { ...LAYER_DEFAULTS, ...readLayerPrefs(get()) }; }

/** Remembers one switch the reader set. */
export function saveLayerPref(key, value) {
  try { localStorage.setItem(LAYER_PREFS_KEY, withLayerPref(get(), key, value)); } catch { /* private mode */ }
}
