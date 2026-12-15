// "학자들의 여러 제안" (Task 23): scholars' proposed real-world locations for Book of Mormon places.
// The Church takes no position on Book of Mormon geography, so these are text on the card only:
// never coordinates, never pins, never ranked. Pure helpers (no DOM).
import { sourceGroup } from './sources.js';

/** The Church's own statement, verbatim from 주제 및 질문 「몰몬경의 지리」 (?lang=kor). */
export const CHURCH_GEOGRAPHY = {
  quote: '교회는 고대 미 대륙에서 일어난 몰몬경의 사건들과 관련된 구체적인 지리적 위치에 대해 어떠한 입장도 취하지 않는다.',
  label: '교회 · 몰몬경의 지리, 『주제 및 질문』 (복음 자료실)',
  url: 'https://www.churchofjesuschrist.org/study/manual/gospel-topics/book-of-mormon-geography?lang=kor',
};

/** The framing under the quote: scholars disagree, nothing here is established, and the order is no ranking. */
export const PROPOSALS_FRAME = '아래는 학자와 연구자들이 내놓은 여러 제안입니다. 학자들 사이에서도 의견이 일치하지 않으며, 어느 것도 확정된 위치가 아닙니다. 지도에는 표시하지 않습니다. BYU 자료를 포함해 어느 자료도 교회의 공식 입장이 아닙니다. 모델 이름의 가나다순이며 순서는 우열과 관계없습니다.';

// Source label prefix by publisher: BYU hosts say "BYU · ", every other host "기타 · ".
const PREFIX = { byu: 'BYU · ', other: '기타 · ' };

/** Expected label prefix for a proposal source URL, or null when the host may not carry a proposal (Church, maps). */
export function proposalSourcePrefix(url) {
  return PREFIX[sourceGroup(url)] || null;
}

const isStr = v => typeof v === 'string' && v.trim() !== '';
const KEYS = new Set(['model', 'by', 'feature', 'locationKo', 'sources']);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Validation errors for a place's `proposals` / `proposalsNote` (empty when absent or valid). */
export function proposalErrors(p) {
  const errs = [];
  if (p.proposalsNote !== undefined && (!isStr(p.proposalsNote) || p.proposals === undefined)) errs.push(`invalid proposalsNote: ${p.id}`);
  if (p.proposals === undefined) return errs;
  if (!Array.isArray(p.proposals) || !p.proposals.length) return [...errs, `invalid proposals: ${p.id}`];
  // only places the map never draws: no coordinates, location unknown
  if (p.coord !== null || p.certainty !== 'unknown') errs.push(`proposals on a mapped place: ${p.id}`);
  p.proposals.forEach((x, i) => {
    const ok = isObj(x) && isStr(x.model) && isStr(x.locationKo)
      && (x.by === undefined || isStr(x.by)) && (x.feature === undefined || isStr(x.feature))
      && Array.isArray(x.sources) && x.sources.length > 0
      && x.sources.every(s => isObj(s) && isStr(s.label) && typeof s.url === 'string' && /^https:\/\//.test(s.url)
        && proposalSourcePrefix(s.url) !== null && s.label.startsWith(proposalSourcePrefix(s.url)));
    if (!ok) errs.push(`invalid proposal: ${p.id}#${i}`);
    // whitelist: no coordinates or geometry of any kind (coord, lat, lng, lon, geometry …) on a proposal
    if (isObj(x) && Object.keys(x).some(k => !KEYS.has(k))) errs.push(`proposal with extra keys: ${p.id}#${i}`);
  });
  // at least two different models in every block the card shows (the place itself, and each feature such as
  // 작은 지협), so no block ever presents a single view as the answer
  const blocks = new Map();
  for (const x of p.proposals.filter(isObj)) {
    const key = x.feature || '';
    if (!blocks.has(key)) blocks.set(key, new Set());
    blocks.get(key).add(x.model);
  }
  for (const [feature, models] of blocks) {
    if (models.size < 2) errs.push(`proposals need two models: ${p.id}${feature ? ` (${feature})` : ''}`);
  }
  return errs;
}

/**
 * The card's rows: grouped by feature (the place itself first, then e.g. 작은 지협), each group's models in
 * 가나다 order (a neutral order, not a ranking); within a model the data order is kept.
 */
export function proposalGroups(place) {
  const list = Array.isArray(place && place.proposals) ? place.proposals : [];
  const byFeature = new Map();
  for (const x of list) {
    const key = x.feature || '';
    if (!byFeature.has(key)) byFeature.set(key, []);
    byFeature.get(key).push(x);
  }
  const keys = [...byFeature.keys()].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : 0));
  return keys.map(feature => ({
    feature: feature || null,
    rows: byFeature.get(feature)
      .map((x, i) => ({ x, i }))
      .sort((a, b) => a.x.model.localeCompare(b.x.model, 'ko') || a.i - b.i)
      .map(({ x }) => x),
  }));
}
