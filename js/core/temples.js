// F4 temple map, model side: data/temples.json (the dedicated temples; Task 58) read for the 「성전」 layer,
// its card and the search. Pure, no DOM, no fetch: js/main.js loads the file (js/core/load.js createDocLoader)
// the first time the layer is switched on, a #temple= link arrives or the search box is used.

import { textLevel, wordsMatch } from './match.js';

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
/**
 * The id of the person in the people data who dedicated `temple` (both names, English and Korean, must agree,
 * so a namesake or another spelling never links the wrong person), else null. `people`: core/people.js
 * peopleIndex, null while it is not there.
 */
export function dedicatorId(temple, people) {
  const by = temple && temple.dedicatedBy;
  if (!by || !people) return null;
  const p = people.list.find(x => x.nameEn === by.nameEn && x.nameKo === by.nameKo);
  return p ? p.id : null;
}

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
 * Temples whose Korean or English name, or place, answers the query `m` (core/match.js compileQuery): [{t, level}]. Every
 * temple answers a bare 「성전」 / "temple". Never filtered by the ruler or the eras: a pick switches the layer on
 * (core/actions.js templeFromSearch).
 */
export function matchTemples(doc, m) {
  if (!doc || !m.key) return [];
  const names = (t) => [t.nameKo, t.nameEn, t.locationKo];
  return (doc.temples || []).map(t => ({ t, level: textLevel(names(t), m) ?? (wordsMatch(names(t), m) ? 4 : null) })).filter(x => x.level !== null);
}

// ---------- Task 66: the temples of old ----------
// Places of kind "temple" with their own `years` ([built, destroyed | null]): the three temples on Mount Moriah
// (솔로몬, 스룹바벨, 헤롯) and the restored Church's first two (커틀랜드, 옛 나부). They are drawn by the place layer,
// but only while the 「성전」 switch is on and their years meet the ruler's (or the open journey's); temples sharing a
// `site` (a place id) show one at a time: the latest standing then.

/** A temple of old: a place of kind "temple" with `years`. */
export const isOldTemple = (p) => !!p && p.kind === 'temple' && Array.isArray(p.years);

/** A temple of scripture times (구약 / 신약), not a temple of the restored Church: drawn with its own glyph. */
export const isScriptureTemple = (p) => isOldTemple(p) && (p.collection === 'ot' || p.collection === 'nt');

/** `years` ([from, to | null]: still standing) meet `range` ([from, to]; null: the whole span). */
export function yearsOverlap(years, range) {
  if (!Array.isArray(years)) return false;
  if (!range) return true;
  const [a, b] = years;
  return a <= range[1] && (b === null || b >= range[0]);
}

/**
 * The temples of old the place layer draws for state `s` ({temples, collections, yearRange}): none while the
 * 「성전」 switch is off; those whose collection is on and whose years meet the ruler's range — with a journey open
 * (`journey`: {year, coords, placeIds}), the journey's years instead, and only near one of its stops (as
 * journeyTemples) or at a site its stops name. Of the temples on one `site` only the latest of those left is drawn,
 * and none when that site's temple of today (`siteTemple(siteId)`: its templeId) is among `drawn` (the ids the
 * 「성전」 layer draws now): the rebuilt temple is the latest there.
 */
export function oldTemplesOnMap(places, s, { journey = null, drawn = null, siteTemple = () => null } = {}) {
  if (!s || !s.temples) return [];
  let range = s.yearRange || null;
  if (journey) {
    const y = journey.year;
    if (y === null || y === undefined) return [];
    range = Array.isArray(y) ? [y[0], y[y.length - 1]] : [y, y];
  }
  const coords = (journey && journey.coords) || [];
  const stopIds = new Set((journey && journey.placeIds) || []);
  const bySite = new Map();
  for (const p of places || []) {
    if (!isOldTemple(p) || !Array.isArray(p.coord)) continue;
    if (s.collections && !s.collections.has(p.collection)) continue;
    if (!yearsOverlap(p.years, range)) continue;
    if (journey && !(stopIds.has(p.site) || stopIds.has(p.id) || coords.some(c => km(c, p.coord) <= NEAR_STOP_KM))) continue;
    const key = p.site || p.id;
    const had = bySite.get(key);
    if (!had || had.years[0] < p.years[0]) bySite.set(key, p);
  }
  return [...bySite.values()].filter(p => !(drawn && p.site && drawn.has(siteTemple(p.site))));
}

/** The temples of old on `place`'s site, oldest first (with `place` itself); [] for any other place. */
export function templesOnSite(places, place) {
  if (!isOldTemple(place) || !place.site) return [];
  return (places || []).filter(p => isOldTemple(p) && p.site === place.site).sort((a, b) => a.years[0] - b.years[0]);
}

const yearText = (y) => (y < 0 ? `BC ${-y}` : `${y}`);
/** "BC 1005년경 – BC 587년", "1836년 – 오늘날까지 서 있음": a temple of old's years (`yearsCirca`: its first is approximate). */
export function templeYearsLabel(p) {
  if (!p || !Array.isArray(p.years)) return '';
  const [a, b] = p.years;
  return `${yearText(a)}년${p.yearsCirca ? '경' : ''} – ${b === null ? '오늘날까지 서 있음' : `${yearText(b)}년`}`;
}

/** The card's line for a temple of scripture times (owner 12-18). */
export const SCRIPTURE_TEMPLE_NOTE = '경전 시대의 성전입니다. 오늘날 예수 그리스도 후기 성도 교회의 성전이 아닙니다.';

const EARTH_M = 40075016.686; // the equator, in metres
const APART_PX = 24; // a temple's mark is lifted while it is nearer than this to another drawn place's point
const ALWAYS = 99;
/**
 * The zoom below which each temple of old in `temples` is lifted above its point (0: never): while another place
 * drawn now (`drawn`, the place layer's) stands nearer than APART_PX on screen — 커틀랜드 성전 on 커틀랜드's own
 * point (always), the Mount Moriah temples beside 예루살렘 (until about z13). Whole zooms: the map lifts a mark
 * while liftz > floor(zoom) (core/pick.js liftedAt). MapLibre's 512 px tiles.
 */
export function templeLiftZooms(temples, drawn) {
  const ids = new Set((temples || []).map(p => p.id));
  const others = (drawn || []).filter(p => !ids.has(p.id) && Array.isArray(p.coord));
  const out = new Map();
  for (const t of temples || []) {
    if (!Array.isArray(t.coord)) continue;
    let z = 0;
    for (const p of others) {
      const m = km(p.coord, t.coord) * 1000;
      if (m > 50000) continue;
      const apart = m < 5 ? ALWAYS : Math.ceil(Math.log2((APART_PX * EARTH_M * Math.cos(t.coord[1] * Math.PI / 180)) / (512 * m)));
      z = Math.max(z, Math.min(ALWAYS, apart));
    }
    if (z > 0) out.set(t.id, z);
  }
  return out;
}

/**
 * What the place layer needs for the temples of old (js/main.js renderMap): `mapped` (visiblePlaces' mapped), `shown`
 * (oldTemplesOnMap), `stops` (the open journey's stop ids, or null). {hidden: ids in the source but off the dot and
 * name layers, kept: ids kept drawn while a journey is open, liftz: id → the zoom below which it is lifted}. The lift
 * is worked out for every temple of old in `mapped`, shown or not, so one opened from the list is ringed where its
 * mark stands; its neighbours are the places drawn now (with a journey open, its stops).
 */
export function oldTempleMarks(mapped, shown, stops = null) {
  const on = new Set((shown || []).map(p => p.id));
  const old = (mapped || []).filter(isOldTemple);
  const hidden = new Set(old.filter(p => !on.has(p.id)).map(p => p.id));
  const beside = (mapped || []).filter(p => !isOldTemple(p) && (stops ? stops.has(p.id) : true));
  return { hidden, kept: stops ? on : null, liftz: templeLiftZooms(old, beside) };
}
