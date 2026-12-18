// F4 temple map, model side: data/temples.json (the dedicated temples; Task 58) read for the 「성전」 layer,
// its card and the search. Pure, no DOM, no fetch: js/main.js loads the file (js/core/load.js createDocLoader)
// the first time the layer is switched on, a #temple= link arrives or the search box is used.

export const TEMPLES_FILE = 'data/temples.json';

/** Whether the temples are needed (and with them data/temples.json and the temple layer): the 「성전」 layer on, a temple card open, the search in use. */
export const templesNeeded = (s) => !!(s.temples || s.selectedTempleId || (s.queryLive && (s.query || '').trim()));

/** A temple is drawn while the ruler's range reaches its dedication year; with no range every temple shows. */
export function templeInRange(temple, yearRange) {
  if (!yearRange) return true;
  return !!(temple && temple.dedicated) && temple.dedicated.year <= yearRange[1];
}

/**
 * The temples a place of kind "temple" stands for (its `templeId`: new-zealand-temple, st-george-ut …): the
 * same building at the same coordinate, a marker of its own. `places`: the places the map draws now (js/main.js
 * passes core/query.js visiblePlaces(…mapFilterState(state)).mapped, the place layer's own list), so a temple
 * whose stand-in the filters or the ruler hide keeps its own marker. `keepId`, the open temple card's temple, is
 * never a stand-in: the layer draws it, ringed, so the card always has something marked on the map.
 */
export function templeStandIns(places, keepId = null) {
  return new Set((places || []).filter(p => p.kind === 'temple' && p.templeId && Array.isArray(p.coord) && p.templeId !== keepId).map(p => p.templeId));
}

/**
 * The temples the 「성전」 layer draws under the ruler's range (`doc`: the loaded file, or null), but for the
 * ids in `skip` (templeStandIns: a temple-place is drawn there already, no second marker).
 */
export function visibleTemples(doc, yearRange, skip = null) {
  const all = (doc && doc.temples) || [];
  return all.filter(t => Array.isArray(t.coord) && templeInRange(t, yearRange) && !(skip && skip.has(t.id)));
}

/**
 * What the 「성전」 layer draws for state `s` ({temples, yearRange, selectedTempleId}): nothing while it is off or
 * the file is not in; with a journey open (`journey`, as journeyTemples takes it) that journey's temples, else
 * the ruler's; never one in `skip` (templeStandIns of the places drawn).
 */
export function layerTemples(doc, s, { journey = null, skip = null } = {}) {
  if (!s.temples || !doc) return [];
  const list = journey ? journeyTemples(doc, journey, s.selectedTempleId) : visibleTemples(doc, s.yearRange);
  return skip ? list.filter(t => !skip.has(t.id)) : list;
}

const NEAR_STOP_KM = 30;
const km = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180), a[1] - b[1]) * 111.2;

/**
 * While a journey is open the 「성전」 layer draws only the temples that belong to it (owner 12-18): dedicated by the
 * journey's last year and standing within NEAR_STOP_KM of one of its stops. `journey`: {year: [from, to] or a year,
 * coords: [[lng, lat]] of its mapped stops}. An open temple card's temple (`keepId`) stays drawn.
 */
export function journeyTemples(doc, journey, keepId = null) {
  const all = (doc && doc.temples) || [];
  const y = journey && journey.year;
  const end = Array.isArray(y) ? y[y.length - 1] : y;
  const coords = (journey && journey.coords) || [];
  return all.filter(t => Array.isArray(t.coord) && (t.id === keepId || (
    Number.isFinite(end) && !!t.dedicated && t.dedicated.year <= end && coords.some(c => km(c, t.coord) <= NEAR_STOP_KM))));
}

/** The temple with `id`, or null (also while the file is not loaded). */
export function templeOf(doc, id) {
  if (!doc || !id) return null;
  return (doc.temples || []).find(t => t.id === id) || null;
}

/** "1877년 4월 6일" from "1877-04-06"; '' when malformed. */
export function dedicationLabel(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  return m ? `${Number(m[1])}년 ${Number(m[2])}월 ${Number(m[3])}일` : '';
}

/** A temple closed for renovation (status "renovation"; operating temples have no status). */
export const isRenovating = (t) => !!t && t.status === 'renovation';

/**
 * The temple card's source line for its coordinate check (`sources.coord`, `coordCheck`): what Church News'
 * coordinate was compared with, exactly — a building outline, a point or a site boundary in OpenStreetMap, or
 * the temple's Wikidata coordinate. Null for a temple with no second source.
 */
export function coordCheckLabel(t) {
  const url = t && t.sources && t.sources.coord;
  if (typeof url !== 'string') return null;
  if (/wikidata\.org/.test(url)) return '좌표 · Wikidata: 성전 항목의 좌표와 대조';
  const [what, and] = { building: ['건물 윤곽', '과'], point: ['성전 지점', '과'], site: ['부지 경계', '와'] }[t.coordCheck] || ['위치', '와'];
  return t.coordSource === 'churchnews' ? `좌표 · OpenStreetMap: ${what}${and} 대조` : `좌표 · OpenStreetMap: ${what}`;
}

/** The card's note for a temple closed for renovation. */
export const RENOVATION_LABEL = '개보수 중';

/** The official page link's label (the Church's Korean site, as other 교회 links in the app). */
export const TEMPLE_PAGE_LABEL = '교회 · 성전 안내 페이지';

/**
 * Temples whose Korean or English name, or place, holds `q` (already lower-cased and trimmed, as
 * core/search.js passes it). Every temple answers a bare 「성전」 / "temple". Never filtered by the ruler or
 * the eras: a pick switches the layer on (core/actions.js templeFromSearch).
 */
export function matchTemples(doc, q, has) {
  if (!doc || !q) return [];
  return (doc.temples || []).filter(t => [t.nameKo, t.nameEn, t.locationKo].some(s => has(s, q)));
}
