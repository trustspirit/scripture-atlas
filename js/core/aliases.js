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
  // other Korean spellings of a place in the Church's own materials (Task 20 review §4, M5; Task 45 review M9)
  ['예르바 부에나', '여바부에나'],
  ['예르바부에나', '여바부에나'],
  ['후안 페르난데스', '후안페르난데스'],
  ['디윗', '드윗'],
  ['턴브릿지', '턴브리지'],
  // Book of Mormon women as the Korean Book of Mormon spells them (Task 55: 니전 2:5, 앨 19:16)
  ['사라이아', '새라이아'],
  ['아비시', '에이비시'], // 교회 역사 지도 1; 교회 역사 주제 「조셉 스미스 일세」 writes 턴브리지
];

/** A lower-cased query with every old spelling replaced by the official one. */
export function normalizeQuery(query) {
  let q = String(query || '').trim().toLowerCase();
  for (const [from, to] of ALIASES) q = q.split(from).join(to);
  return q;
}

// Book names → the abbreviation the refs use (js/core/refs.js), so "사도행전 17", "제 3 니파이 11" or
// "아브라함서 2" find what "행 17", "3니 11" or "아브 2" find (final review M5). Pearl of Great Price names
// since Task 44 (its items sit in 구약, 신약 and 교회 역사). A whole word only, longest names first.
const BOOK_NAMES = [
  [/^조셉\s*스미스\s*[—–-]?\s*마태(?:복음)?/, '조마'],
  [/^조셉\s*스미스\s*[—–-]?\s*역사/, '조역'],
  [/^아브라함서/, '아브'],
  [/^모세서/, '모세'],
  [/^신앙\s*개조/, '신개'],
  ...[
    ['창세기', '창'], ['출애굽기', '출'], ['레위기', '레'], ['민수기', '민'], ['신명기', '신'], ['여호수아', '수'],
    ['사사기', '삿'], ['룻기', '룻'], ['사무엘상', '삼상'], ['사무엘하', '삼하'], ['열왕기상', '왕상'], ['열왕기하', '왕하'],
    ['역대상', '대상'], ['역대하', '대하'], ['에스라', '스'], ['느헤미야', '느'], ['에스더', '에'], ['욥기', '욥'],
    ['시편', '시'], ['잠언', '잠'], ['전도서', '전'], ['아가', '아'], ['이사야', '사'], ['예레미야애가', '애'],
    ['예레미야', '렘'], ['에스겔', '겔'], ['다니엘', '단'], ['호세아', '호'], ['요엘', '욜'], ['아모스', '암'],
    ['오바댜', '옵'], ['요나', '욘'], ['미가', '미'], ['나훔', '나'], ['하박국', '합'], ['스바냐', '습'], ['학개', '학'],
    ['스가랴', '슥'], ['말라기', '말'],
    ['마태복음', '마'], ['마가복음', '막'], ['누가복음', '눅'], ['요한복음', '요'], ['사도행전', '행'], ['로마서', '롬'],
    ['고린도전서', '고전'], ['고린도후서', '고후'], ['갈라디아서', '갈'], ['에베소서', '엡'], ['빌립보서', '빌'],
    ['골로새서', '골'], ['데살로니가전서', '살전'], ['데살로니가후서', '살후'], ['디모데전서', '딤전'], ['디모데후서', '딤후'],
    ['디도서', '딛'], ['빌레몬서', '몬'], ['히브리서', '히'], ['야고보서', '약'], ['베드로전서', '벧전'], ['베드로후서', '벧후'],
    ['요한일서', '요일'], ['요한이서', '요이'], ['요한삼서', '요삼'], ['유다서', '유'], ['요한계시록', '계'],
    ['니파이전서', '니전'], ['니파이후서', '니후'], ['야곱서', '야곱'], ['이노스서', '이노'], ['예이롬서', '예이'],
    ['옴나이서', '옴'], ['몰몬의 말씀', '몰말'], ['모사이야서', '모사'], ['앨마서', '앨'], ['힐라맨서', '힐'],
    ['제 3 니파이', '3니'], ['제 4 니파이', '4니'], ['몰몬서', '몰'], ['이더서', '이더'], ['모로나이서', '모로'],
    // any spacing inside a name is accepted ("예레미야 애가", "고린도 전서", "제3니파이"): spaces are dropped
    // from the name and a space may stand between any two of its letters
  ].map(([name, ab]) => [new RegExp(`^${[...name.replace(/ /g, '')].join('\\s*')}(?=\\s|\\d|$)`), ab]),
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
  // one book name at most: the first (longest) that matches, so "예레미야 애가" is not read as 예레미야
  const hit = BOOK_NAMES.find(([re]) => re.test(q));
  return hit ? q.replace(hit[0], hit[1]) : q;
}

/** The volume a query names as a whole ('pgp' for "값진 진주"), or null. */
export function volumeQuery(query) {
  const q = normalizeQuery(query);
  const hit = VOLUME_NAMES.find(([re]) => re.test(q));
  return hit ? hit[1] : null;
}

/**
 * `ref` ("교성 105:25") matches a reference query ("교성 105", "교리와 성약 105편", "사도행전 17") without
 * running into a longer number or book: "교성 10" is not "교성 105", "5" is not "105", "요" is not "요일".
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
    // nor into a longer book abbreviation: "요" (요한복음) is not "요일", "전" (전도서) is not "고전"
    if (/[가-힣]/.test(q[0]) && /[가-힣]/.test(before)) continue;
    if (/[가-힣]/.test(q[q.length - 1]) && /[가-힣]/.test(after)) continue;
    return true;
  }
  return false;
}
