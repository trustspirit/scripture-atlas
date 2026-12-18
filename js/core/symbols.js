// Map symbols for places: what a place is (`kind`) decides the shape, how much happens there decides the
// size. Pure, no DOM — the map draws the images (js/map/icons.js) from the keys made here.
import { isScriptureTemple } from './temples.js';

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
  // 구약
  'jerusalem', 'egypt', 'mount-sinai', 'babylon', 'haran',
  // 신약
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

/**
 * Label placement order (MapLibre symbol-sort-key: lower is placed first, so it wins the collision): by tier,
 * then by importance score (`n`: events plus journey stops, importanceScores). A place with `labelPriority: "high"` (a hand-set boost for a core place boxed
 * in by busier neighbours, e.g. 변형의 산 among 시돈, 두로 and 다메섹) is placed at the head of the tier
 * above its own: its name claims a spot before those neighbours', while its symbol and lettering keep its
 * own tier. The count stays under 0.5, so it never reorders the tiers.
 */
export function labelRank(tier, n = 0, high = false) {
  const t = Math.min(3, Math.max(1, Math.round(tier) || 1));
  const items = Math.min(Math.max(n, 0), 49) / 100;
  return high ? (4 - Math.min(3, t + 1)) - 0.5 - items : (4 - t) - items;
}

/**
 * Image key for a place symbol: "<kind>-<tier>", and for a temple of scripture times (솔로몬, 스룹바벨, 헤롯 성전:
 * core/temples.js isScriptureTemple) "temple-<tier>-old" — its own glyph, an ancient sanctuary, not the Church's
 * temple (owner 12-18). Every other temple, of the restored Church or of today, is the engraved temple outline in
 * its collection colour. No place carries a temple badge any more (Task 66): a temple is a mark of its own.
 */
export function symbolKey(place, tier) {
  const kind = KINDS.includes(place && place.kind) ? place.kind : 'city';
  const t = Math.min(3, Math.max(1, Math.round(tier) || 1));
  return `${kind}-${t}${kind === 'temple' && isScriptureTemple(place) ? '-old' : ''}`;
}

/** Inverse of symbolKey: {kind, tier, old}; null for anything else. */
export function parseSymbolKey(key) {
  const m = /^([a-z]+)-([123])(-old)?$/.exec(String(key || ''));
  if (!m || !KINDS.includes(m[1]) || (m[3] && m[1] !== 'temple')) return null;
  return { kind: m[1], tier: Number(m[2]), old: !!m[3] };
}

/** Place-label class for the map: water names are lettered in blue, lands spaced out in grey. */
export function labelClass(kind) {
  if (kind === 'river' || kind === 'sea') return 'water';
  if (kind === 'region') return 'region';
  return 'ink';
}

/**
 * Legend rows (in order) for the kinds present in `places`, then the temples (Task 66): 「성전」 (a temple of today,
 * the 「성전」 layer's ink outline 'mtemple'), 「교회 역사의 성전」 (the same outline in a collection colour: a temple
 * with Church-history content) and 「옛 성전 (경전 시대)」 (the ancient sanctuary). A row's `collection` is the
 * colour its swatch is drawn in.
 */
export function legendRows(places) {
  const kinds = new Set();
  let church = false;
  let old = false;
  for (const p of places || []) {
    if (!p || !p.coord) continue;
    const kind = KINDS.includes(p.kind) ? p.kind : 'city';
    if (kind === 'temple') { if (isScriptureTemple(p)) old = true; else church = true; continue; }
    kinds.add(kind);
  }
  const LABEL = { city: '도시·마을', mountain: '산', river: '강·시내', sea: '바다·호수', region: '땅·지역', site: '건물·유적' };
  const rows = KINDS.filter(k => kinds.has(k)).map(k => ({ key: `${k}-2`, label: LABEL[k] }));
  rows.push({ key: 'mtemple', label: '성전' });
  if (church) rows.push({ key: 'temple-2', label: '교회 역사의 성전', collection: 'history' });
  if (old) rows.push({ key: 'temple-2-old', label: '옛 성전 (경전 시대)', collection: 'ot' });
  return rows;
}
