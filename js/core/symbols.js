// Map symbols for places: what a place is (`kind`) decides the shape, how much happens there decides the
// size. Pure, no DOM — the map draws the images (js/map/map.js) from the keys made here.

export const KINDS = ['city', 'mountain', 'river', 'sea', 'region', 'temple', 'site'];

/** Zoom from which a place is drawn on the map (its `minzoom`; 0 = always). */
export function minZoomOf(place) {
  const z = place && place.minzoom;
  return Number.isFinite(z) && z > 0 ? z : 0;
}

/**
 * How much the scriptures do at each place: its events plus every journey stop there (a place a journey
 * passes twice counts twice). Map placeId → score; places with neither are left out (score 0).
 */
export function importanceScores(ds) {
  const out = new Map();
  const add = (id) => out.set(id, (out.get(id) || 0) + 1);
  for (const e of ds.events || []) if (e.placeId) add(e.placeId);
  for (const j of ds.journeys || []) for (const s of j.stops || []) add(s.placeId);
  return out;
}

/**
 * The places lettered bold with the large symbol (tier 3): a fixed, curated list balanced across the
 * collections (owner's choice, Task 43 option A), not the busiest by count — a count put six church-history
 * farms in New York and Ohio above 로마 and 갈릴리 바다. Book of Mormon lands are drawn on the schematic
 * and are styled there.
 */
export const MAJOR_PLACES = Object.freeze([
  // 구약전서 (and the Pearl of Great Price's Abraham)
  'jerusalem', 'egypt', 'mount-sinai', 'babylon', 'haran',
  // 신약전서
  'bethlehem', 'nazareth', 'sea-of-galilee', 'antioch-syria', 'rome',
  // 교회 역사
  'palmyra-ny', 'kirtland-oh', 'independence-mo', 'nauvoo-il', 'salt-lake-valley',
]);
const MAJOR = new Set(MAJOR_PLACES);
export const isMajorPlace = (id) => MAJOR.has(id);

/**
 * Size class 1 (small) – 3 (large). Tier 3 only for the curated MAJOR_PLACES (pass `major`); every other
 * place is tier 2 from a score of 3, else tier 1.
 */
export function importanceTier(score, major = false) {
  if (major) return 3;
  if (score >= 3) return 2;
  return 1;
}

/** Tier of place `id` from the scores of importanceScores(). */
export const placeTier = (scores, id) => importanceTier(scores.get(id) || 0, isMajorPlace(id));

/** Image key for a place symbol: "<kind>-<tier>" plus "-t" for a temple badge (temples carry none). */
export function symbolKey(place, tier) {
  const kind = KINDS.includes(place && place.kind) ? place.kind : 'city';
  const t = Math.min(3, Math.max(1, Math.round(tier) || 1));
  const badge = place && place.temple === true && kind !== 'temple' ? '-t' : '';
  return `${kind}-${t}${badge}`;
}

/** Inverse of symbolKey: {kind, tier, temple}; null for anything else. */
export function parseSymbolKey(key) {
  const m = /^([a-z]+)-([123])(-t)?$/.exec(String(key || ''));
  if (!m || !KINDS.includes(m[1])) return null;
  return { kind: m[1], tier: Number(m[2]), temple: !!m[3] };
}

/** Place-label class for the map: water names are lettered in blue, lands spaced out in grey. */
export function labelClass(kind) {
  if (kind === 'river' || kind === 'sea') return 'water';
  if (kind === 'region') return 'region';
  return 'ink';
}

/** Legend rows (in order) for the kinds and badges present in `places`. */
export function legendRows(places) {
  const kinds = new Set();
  let badge = false;
  for (const p of places || []) {
    if (!p || !p.coord) continue;
    kinds.add(KINDS.includes(p.kind) ? p.kind : 'city');
    if (p.temple === true && p.kind !== 'temple') badge = true;
  }
  const LABEL = { city: '도시·마을', mountain: '산', river: '강·시내', sea: '바다·호수', region: '땅·지역', temple: '성전', site: '건물·유적' };
  const rows = KINDS.filter(k => kinds.has(k)).map(k => ({ key: `${k}-2`, label: LABEL[k] }));
  if (badge) rows.push({ key: 'city-2-t', label: '성전이 있는 곳' });
  return rows;
}
