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
  ['global histories', '세계사'],
  ['church history topics', '교회 역사 주제'],
  ['워싱턴 디시', '워싱턴 d.c.'],
  ['워싱턴 dc', '워싱턴 d.c.'],
  ['스노우플레이크', '스노플레이크'],
];

/** A lower-cased query with every old spelling replaced by the official one. */
export function normalizeQuery(query) {
  let q = String(query || '').trim().toLowerCase();
  for (const [from, to] of ALIASES) q = q.split(from).join(to);
  return q;
}
