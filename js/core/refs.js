// Scripture references ("행 17:10–14", "교성 124", "니전 2:5–6") → 복음 자료실 (Gospel Library) links in Korean.
// Book abbreviations are the Church's Korean ones (quad/abbreviations?lang=kor). Pure, no DOM.

const VOLUMES = {
  ot: {
    창: 'gen', 출: 'ex', 레: 'lev', 민: 'num', 신: 'deut', 수: 'josh', 삿: 'judg', 룻: 'ruth', 삼상: '1-sam', 삼하: '2-sam',
    왕상: '1-kgs', 왕하: '2-kgs', 대상: '1-chr', 대하: '2-chr', 스: 'ezra', 느: 'neh', 에: 'esth', 욥: 'job', 시: 'ps', 잠: 'prov',
    전: 'eccl', 아: 'song', 사: 'isa', 렘: 'jer', 애: 'lam', 겔: 'ezek', 단: 'dan', 호: 'hosea', 욜: 'joel', 암: 'amos',
    옵: 'obad', 욘: 'jonah', 미: 'micah', 나: 'nahum', 합: 'hab', 습: 'zeph', 학: 'hag', 슥: 'zech', 말: 'mal',
  },
  nt: {
    마: 'matt', 막: 'mark', 눅: 'luke', 요: 'john', 행: 'acts', 롬: 'rom', 고전: '1-cor', 고후: '2-cor', 갈: 'gal', 엡: 'eph',
    빌: 'philip', 골: 'col', 살전: '1-thes', 살후: '2-thes', 딤전: '1-tim', 딤후: '2-tim', 딛: 'titus', 몬: 'philem', 히: 'heb',
    약: 'james', 벧전: '1-pet', 벧후: '2-pet', 요일: '1-jn', 요이: '2-jn', 요삼: '3-jn', 유: 'jude', 계: 'rev',
  },
  bofm: {
    니전: '1-ne', 니후: '2-ne', 야곱: 'jacob', 이노: 'enos', 예이: 'jarom', 옴: 'omni', 몰말: 'w-of-m', 모사: 'mosiah',
    앨: 'alma', 힐: 'hel', '3니': '3-ne', '4니': '4-ne', 몰: 'morm', 이더: 'ether', 모로: 'moro',
  },
  'dc-testament': { 교성: 'dc' },
  pgp: { 모세: 'moses', 아브: 'abr', 조마: 'js-m', 조역: 'js-h', 신개: 'a-of-f' },
};
/** Where a book stands in the scriptures (their order above); an unknown book comes last. */
const RANK = new Map(Object.values(VOLUMES).flatMap(books => Object.keys(books)).map((ab, i) => [ab, i]));
/** Every book's abbreviation, in the order of the scriptures. */
export const BOOK_ABBRS = Object.freeze([...RANK.keys()]);
export const bookRank = (book) => RANK.get(book) ?? RANK.size;
const BOOK = new Map(Object.entries(VOLUMES).flatMap(([vol, books]) => Object.entries(books).map(([ab, slug]) => [ab, { vol, slug }])));

// "<book> <chapter>[:<verse>[–[<chapter>:]<verse>]][, <verse>…]" — a chapter alone links to the chapter.
const REF = /^(\S+) (\d+)(?::(\d+)(?:[–-]\d+(?::\d+)?)?(?:, ?\d+(?:[–-]\d+)?)*)?$/;

// "공식 선언 1" / "공식 선언 2": the Official Declarations at the end of the Doctrine and Covenants (dc-testament/od/N).
const OD = /^공식 선언 ([12])$/;

const SLUG = new Map([...BOOK].map(([ab, { slug }]) => [slug, ab]));
/** The book as the references write it, from its 복음 자료실 name ("1-ne" → "니전"); null for an unknown one. */
export const bookOfSlug = (slug) => SLUG.get(slug) || null;

/** {book, vol, slug, chapter, verse|null} for a reference in a known book; null otherwise (e.g. "JST 요 1:34"). */
export function parseScriptureRef(ref) {
  const od = OD.exec(String(ref || '').trim());
  if (od) return { book: '공식 선언', vol: 'dc-testament', slug: 'od', chapter: Number(od[1]), verse: null };
  const m = REF.exec(String(ref || '').trim());
  if (!m || !BOOK.has(m[1])) return null;
  const { vol, slug } = BOOK.get(m[1]);
  return { book: m[1], vol, slug, chapter: Number(m[2]), verse: m[3] ? Number(m[3]) : null };
}

/** Korean 복음 자료실 link to the reference (its first verse when one is given), or null. */
export function scriptureUrl(ref) {
  const r = parseScriptureRef(ref);
  if (!r) return null;
  const base = `https://www.churchofjesuschrist.org/study/scriptures/${r.vol}/${r.slug}/${r.chapter}?lang=kor`;
  return r.verse ? `${base}&id=p${r.verse}#p${r.verse}` : base;
}

const SPAN = /^(\S+) (\d+)(?::(\d+)(?:[–-](?:(\d+):)?(\d+))?((?:, ?\d+(?:[–-]\d+)?)*))?$/;

/**
 * The verses a reference covers, [{book, from, to}] with chapter × 1000 + verse at both ends (a chapter alone is
 * all of it); [] for one in no known book.
 */
export function refSpans(ref) {
  const m = SPAN.exec(String(ref || '').trim());
  if (!m || !BOOK.has(m[1])) return [];
  const [, book, c, v, c2, v2, more] = m;
  const at = (chapter, verse) => Number(chapter) * 1000 + Number(verse);
  if (!v) return [{ book, from: at(c, 0), to: at(c, 999) }];
  const out = [{ book, from: at(c, v), to: at(c2 || c, v2 || v) }];
  for (const [, a, b] of more.matchAll(/(\d+)(?:[–-](\d+))?/g)) out.push({ book, from: at(c, a), to: at(c, b || a) });
  return out;
}
