import { parseScriptureRef } from './refs.js';

// Old or common spellings → the Church's official Korean form. Used only to match what people type
// (search box); never shown, never written back to the data.
export const ALIASES = [
  ['모르몬', '몰몬'],
  ['솔트레이크 계곡', '솔트레이크밸리'],
  ['솔트레이크계곡', '솔트레이크밸리'],
  ['솔트레이크 밸리', '솔트레이크밸리'],
  ['포트 래러미', '래러미 요새'],
  ['포트래러미', '래러미 요새'],
  ['제니프', '지니프'],
  ['후기성도', '후기 성도'],
  ['제3 니파이', '제 3 니파이'],
  ['제 3니파이', '제 3 니파이'],
  ['제3니파이', '제 3 니파이'],
  ['제4 니파이', '제 4 니파이'],
  ['제 4니파이', '제 4 니파이'],
  ['제4니파이', '제 4 니파이'],
  ['감람산', '감람 산'],
  ['첫 번째 시현', '첫번째 시현'],
  ['봉헌', '헌납'],
  ['더블유', '더블류'],
  ['히버 킴볼', '히버 시 킴볼'],
  ['에마 스미스', '에머 스미스'],
  ['global histories', '세계사'],
  ['church history topics', '교회 역사 주제'],
  ['워싱턴 디시', '워싱턴 d.c.'],
  ['워싱턴 dc', '워싱턴 d.c.'],
  ['스노우플레이크', '스노플레이크'],
  ['마운틴메도스', '마운틴 메도스'],
  // other biblical names for a mapped place (Task 45 #40): the name a reader may know → the place the map uses.
  // 시온 산 is left out: it already finds 다락방 and 다윗 성이 된 시온 산성, which a rewrite would lose.
  ['긴네렛 바다', '갈릴리 바다'],
  ['엘라 골짜기', '아세가'],
  ['에스드랠론', '이스르엘'],
];

/** A lower-cased query with every old spelling replaced by the official one. */
export function normalizeQuery(query) {
  let q = String(query || '').trim().toLowerCase();
  for (const [from, to] of ALIASES) q = q.split(from).join(to);
  return q;
}

// Pearl of Great Price book names → the abbreviation the refs use (Task 44: its items now sit in 구약, 신약 and
// 교회 역사, so "아브라함서" or "조셉 스미스—마태" finds them by their refs). Longest names first.
const BOOK_NAMES = [
  [/^조셉\s*스미스\s*[—–-]?\s*마태(?:복음)?/, '조마'],
  [/^조셉\s*스미스\s*[—–-]?\s*역사/, '조역'],
  [/^아브라함서/, '아브'],
  [/^모세서/, '모세'],
  [/^신앙\s*개조/, '신개'],
];
// A whole volume typed as the query: every ref into it matches ("값진 진주").
const VOLUME_NAMES = [[/^값진\s*진주$/, 'pgp']];

/**
 * A query naming a Doctrine and Covenants section in words ("교리와 성약 76편", "교리와성약 76") or a Pearl of
 * Great Price book ("아브라함서 2", "조셉 스미스—마태") in the abbreviated form the refs use ("교성 76",
 * "아브 2", "조마"); any other query unchanged. Lower-cased like normalizeQuery.
 */
export function refQuery(query) {
  let q = normalizeQuery(query).replace(/^교리와\s*성약\s*(\d+)\s*편?/, '교성 $1').replace(/^교성\s*(\d+)\s*편?/, '교성 $1');
  for (const [re, ab] of BOOK_NAMES) q = q.replace(re, ab);
  return q;
}

/** The volume a query names as a whole ('pgp' for "값진 진주"), or null. */
export function volumeQuery(query) {
  const q = normalizeQuery(query);
  const hit = VOLUME_NAMES.find(([re]) => re.test(q));
  return hit ? hit[1] : null;
}

/**
 * `ref` ("교성 105:25") matches a reference query ("교성 105", "교리와 성약 105편") without running into
 * a longer number: "교성 10" is not "교성 105", and "5" is not "105".
 */
export function refMatches(ref, query) {
  const vol = volumeQuery(query);
  if (vol) return (parseScriptureRef(ref) || {}).vol === vol;
  const q = refQuery(query);
  const s = String(ref || '').toLowerCase();
  if (!q) return false;
  for (let i = s.indexOf(q); i !== -1; i = s.indexOf(q, i + 1)) {
    const before = i === 0 ? '' : s[i - 1];
    const after = s[i + q.length] || '';
    if (/\d/.test(q[0]) && /\d/.test(before)) continue;
    if (/\d/.test(q[q.length - 1]) && /\d/.test(after)) continue;
    return true;
  }
  return false;
}
