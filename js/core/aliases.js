import { BOOK_ABBRS } from './refs.js';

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
  ['턴브릿지', '턴브리지'], // 교회 역사 지도 1; 교회 역사 주제 「조셉 스미스 일세」 writes 턴브리지
  // names a reader brings from other Bibles, schoolbooks and pictures
  ['세례', '침례'],
  ['이집트', '애굽'],
  ['페르시아', '바사'],
  ['바빌론', '바벨론'],
  ['앗시리아', '앗수르'],
  ['아시리아', '앗수르'],
  ['바오로', '바울'],
  ['올리브산', '감람 산'],
  ['변화산', '변형의 산'],
  ['갈보리', '골고다'],
  ['십계명', '열 계명'],
  ['오병이어', '오천 명을 먹이심'],
  ['최후의 만찬', '마지막 만찬'],
  ['산상 설교', '산상수훈'],
  ['혼인 잔치', '혼례'],
  ['사다리', '사닥다리'],
  ['겟세마네 동산', '겟세마네'],
  ['나사로의 부활', '나사로를 일으키심'],
  // Book of Mormon women as the Korean Book of Mormon spells them (Task 55: 니전 2:5, 앨 19:16)
  ['사라이아', '새라이아'],
  ['아비시', '에이비시'],
];

/** The same for a whole word only (하와 is Eve; 하와이 is not). */
export const WORD_ALIASES = [['하와', '이브']];

/** A lower-cased query with every old spelling replaced by the official one. */
export function normalizeQuery(query) {
  let q = String(query || '').trim().toLowerCase();
  for (const [from, to] of ALIASES) q = q.split(from).join(to);
  return q;
}

// Every book's full name and the abbreviation the refs use (js/core/refs.js).
const FULL_NAMES = [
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
];

// The same names as patterns, for a text that starts with one (refQuery).
const BOOK_NAMES = [
  [/^조셉\s*스미스\s*[—–-]?\s*마태(?:복음)?/, '조마'],
  [/^조셉\s*스미스\s*[—–-]?\s*역사/, '조역'],
  [/^아브라함서/, '아브'],
  [/^모세서/, '모세'],
  [/^신앙\s*개조/, '신개'],
  // any spacing inside a name is accepted ("예레미야 애가", "고린도 전서", "제3니파이"): spaces are dropped
  // from the name and a space may stand between any two of its letters
  ...FULL_NAMES.map(([name, ab]) => [new RegExp(`^${[...name.replace(/ /g, '')].join('\\s*')}(?=\\s|\\d|$)`), ab]),
];
// A whole volume typed as the query: every ref into it matches ("값진 진주").
const VOLUME_NAMES = [[/^값진\s*진주$/, 'pgp']];

/**
 * A query naming a Doctrine and Covenants section in words ("교리와 성약 76편", "교리와성약 76") or a Pearl of
 * Great Price book ("아브라함서 2", "조셉 스미스—마태") in the abbreviated form the refs use ("교성 76",
 * "아브 2", "조마"); any other query unchanged. Lower-cased like normalizeQuery.
 * For scripts/build-study.mjs, which reads the chapters out of a page's title; the search box reads a reference with
 * core/match.js parseRefQuery.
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

// People as well as books: the name alone is the person, a book only with a chapter (모세 7, 앨마 17).
const PEOPLE_TOO = new Set(['모세', '이더', '야곱', '욥', '룻', '앨']);
let names = null;
/**
 * How a book may begin a reference, longest first: [{name, book, alone}], without spaces, lower case: its full name
 * (사도행전), the name without 서 (앨마), its abbreviation (행). `alone`: it names the book without a chapter too.
 */
export function bookNames() {
  if (names) return names;
  const out = new Map();
  const add = (name, book, alone) => { const k = name.replace(/\s|—/g, ''); if (!out.has(k)) out.set(k, { name: k, book, alone }); };
  for (const [name, book] of FULL_NAMES) add(name, book, true);
  for (const [name, book] of [['아브라함서', '아브'], ['모세서', '모세'], ['조셉 스미스—마태', '조마'], ['조셉 스미스-마태', '조마'], ['조셉 스미스—역사', '조역'], ['조셉 스미스-역사', '조역'], ['신앙개조', '신개'], ['교리와 성약', '교성']]) add(name, book, true);
  for (const [name, book] of FULL_NAMES) if (name.endsWith('서')) add(name.slice(0, -1), book, false);
  for (const [name, book] of [['3니파이', '3니'], ['4니파이', '4니'], ['아브라함', '아브'], ['마태', '마'], ['마가', '막'], ['누가', '눅'], ['요한', '요'], ['요한1서', '요일'], ['요한2서', '요이'], ['요한3서', '요삼']]) add(name, book, false);
  for (const book of BOOK_ABBRS) add(book, book, !PEOPLE_TOO.has(book));
  names = [...out.values()].sort((a, b) => b.name.length - a.name.length);
  return names;
}
/** The books in the order of the scriptures. */
bookNames.order = BOOK_ABBRS;
