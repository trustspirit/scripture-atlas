// The 「지도 설정·기호」 menu's switches the reader set (바탕 지도, 옛 경계 and its era, 성전, how long
// playing stays on a stop), remembered between visits.
// Pure: parsing what was stored and adding one choice to it; js/ui/prefs.js reads and writes the storage.

export const LAYER_PREFS_KEY = 'scripture-atlas.layers.v1';

export const BOOL_KEYS = ['satellite', 'eras', 'temples', 'dwellByText'];

// Until the reader changes them, 성전 and 옛 경계 겹쳐 보기 start on (owner 12-18); 바탕 지도 starts on 지형.
export const LAYER_DEFAULTS = Object.freeze({ temples: true, eras: true });

/** The remembered switches in `raw` (the stored JSON text, or null) as a state patch; anything malformed is dropped. */
export function readLayerPrefs(raw) {
  let v;
  try { v = JSON.parse(raw); } catch { return {}; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out = {};
  for (const k of BOOL_KEYS) if (typeof v[k] === 'boolean') out[k] = v[k];
  if (typeof v.eraChoice === 'string' && /^[a-z0-9-]{1,40}$/.test(v.eraChoice)) out.eraChoice = v.eraChoice;
  return out;
}

/** The stored JSON text after the reader sets `key` to `value` (unknown keys and bad values leave it as it was). */
export function withLayerPref(raw, key, value) {
  const prefs = readLayerPrefs(raw);
  if (BOOL_KEYS.includes(key) ? typeof value !== 'boolean' : key !== 'eraChoice' || typeof value !== 'string') return JSON.stringify(prefs);
  return JSON.stringify(readLayerPrefs(JSON.stringify({ ...prefs, [key]: value })));
}
