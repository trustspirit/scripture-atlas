// Storage for the 「지도 설정·기호」 menu's remembered switches (js/core/prefs.js); quiet where storage is unavailable.
import { LAYER_PREFS_KEY, readLayerPrefs, withLayerPref } from '../core/prefs.js';

const get = () => { try { return localStorage.getItem(LAYER_PREFS_KEY); } catch { return null; } };

// Until the reader changes them, 성전 and 옛 경계 겹쳐 보기 start on (owner 12-18); 바탕 지도 starts on 지형.
const DEFAULTS = { temples: true, eras: true };

/** The remembered switches over the defaults, as a state patch for the first state. */
export function loadLayerPrefs() { return { ...DEFAULTS, ...readLayerPrefs(get()) }; }

/** Remembers one switch the reader set. */
export function saveLayerPref(key, value) {
  try { localStorage.setItem(LAYER_PREFS_KEY, withLayerPref(get(), key, value)); } catch { /* private mode */ }
}
