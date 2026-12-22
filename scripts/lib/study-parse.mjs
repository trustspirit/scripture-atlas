// Reads the Church's study pages for scripts/build-study.mjs. Pure: HTML in, data out (tests/study-parse.test.mjs).

const clean = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

const BOOKS = [
  '창세기', '출애굽기', '레위기', '민수기', '신명기', '여호수아', '사사기', '룻기', '사무엘상', '사무엘하', '열왕기상', '열왕기하', '역대상', '역대하',
  '에스라', '느헤미야', '에스더', '욥기', '시편', '잠언', '전도서', '아가', '이사야', '예레미야애가', '예레미야', '에스겔', '다니엘', '호세아', '요엘', '아모스',
  '오바댜', '요나', '미가', '나훔', '하박국', '스바냐', '학개', '스가랴', '말라기',
  '마태복음', '마가복음', '누가복음', '요한복음', '사도행전', '로마서', '고린도전서', '고린도후서', '갈라디아서', '에베소서', '빌립보서', '골로새서',
  '데살로니가전서', '데살로니가후서', '디모데전서', '디모데후서', '디도서', '빌레몬서', '히브리서', '야고보서', '베드로전서', '베드로후서',
  '요한1서', '요한2서', '요한3서', '유다서', '요한계시록',
  '니파이전서', '니파이후서', '야곱서', '이노스서', '예이롬서', '옴나이서', '몰몬의 말씀', '모사이야서', '앨마서', '힐라맨서', '제3니파이', '제4니파이',
  '몰몬서', '이더서', '모로나이서', '교리와 성약', '모세서', '아브라함서', '조셉 스미스—마태', '조셉 스미스—역사', '신앙개조',
];
const FULL = { '교리와 성약': '교성', 요한1서: '요한일서', 요한2서: '요한이서', 요한3서: '요한삼서' };
const LAST = 999;
const NAME = [...BOOKS].sort((a, b) => b.length - a.length).join('|');
const ITEM = `(?:(?:${NAME})(?:\\s*\\d+(?::\\d+)?(?:~\\d+)?(?:장|편)?)?|\\d+(?:~\\d+)?(?:장|편))`;
const RUN = new RegExp(`(?<![가-힣])(?:${NAME})(?:\\s*\\d+(?::\\d+)?(?:~\\d+)?(?:장|편)?)?(?:(?:;\\s*|,\\s*|~)${ITEM})*`);
const PART = new RegExp(`(;\\s*|,\\s*|~)?(${NAME})?\\s*(?:(\\d+)(?::(\\d+))?(?:~(\\d+))?(?:장|편)?)?`, 'y');

/**
 * The first run of chapters a title names, 「모사이야서 29장~앨마서 4장」 → {title, at: [[book, from, to]]} with
 * chapter × 1000 + verse at both ends; null when it names none. `abbr(name)` gives the book as the references write it.
 */
export function parseChapters(text, abbr) {
  const run = RUN.exec(text);
  if (!run) return null;
  const title = run[0].trim();
  const at = [];
  let book = null;
  PART.lastIndex = 0;
  while (PART.lastIndex < title.length) {
    const m = PART.exec(title);
    if (!m || !m[0]) break;
    const [, sep, name, c, v, z] = m;
    const to = name || book;
    if (sep === '~' && name && at.length) {
      // a run across books: the rest of the first, the books between, and the last to its chapter
      const [i, j] = [BOOKS.indexOf(book), BOOKS.indexOf(name)];
      at[at.length - 1][2] = LAST * 1000 + LAST;
      for (const b of BOOKS.slice(i + 1, j)) at.push([b, 0, LAST * 1000 + LAST]);
      at.push([name, 0, (c ? Number(z || c) : LAST) * 1000 + LAST]);
    } else if (v) at.push([to, Number(c) * 1000 + Number(v), Number(c) * 1000 + Number(z || v)]);
    else if (c) at.push([to, Number(c) * 1000, Number(z || c) * 1000 + LAST]);
    else at.push([to, 0, LAST * 1000 + LAST]);
    book = to;
  }
  // written as the references' book list writes it (tests/terms.test.mjs)
  return { title: title.replace(/제([34])니파이/g, '제 $1 니파이'), at: at.map(([b, x, y]) => [abbr(FULL[b] || b), x, y]) };
}

/** The pages a table of contents links under `base`: [{path, text}], each once. */
export function parseToc(html, base) {
  const out = new Map();
  for (const m of html.matchAll(new RegExp(`<a[^>]*href="/study/(${base}/[^"?#]*)[^"]*"[^>]*>([\\s\\S]*?)</a>`, 'g'))) {
    const text = clean(m[2]);
    if (text && !out.has(m[1])) out.set(m[1], text);
  }
  return [...out].map(([path, text]) => ({ path, text }));
}

/**
 * 「계시를 받은 배경」's index by section: [{title, path, at}], each article once with all its sections. A row whose
 * title belongs to another article (교성 79–80 link 「율법」 under 「초기 선교사들」) goes by its title.
 */
export function parseSectionIndex(html, abbr) {
  const rows = [];
  for (const [row] of html.matchAll(/<tr[\s\S]*?<\/tr>/g)) {
    const cells = [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(m => m[1]);
    const link = /href="\/study\/(manual\/revelations-in-context\/[^"?#]+)/.exec(row);
    const c = cells.length > 1 ? parseChapters(clean(cells[0]), abbr) : null;
    if (c && link) rows.push({ at: c.at, title: clean(cells[cells.length - 1]), path: link[1] });
  }
  const count = new Map();
  for (const r of rows) { const k = `${r.title}\n${r.path}`; count.set(k, (count.get(k) || 0) + 1); }
  const pathOf = (title) => [...count].filter(([k]) => k.startsWith(`${title}\n`)).sort((a, b) => b[1] - a[1])[0][0].split('\n')[1];
  const out = new Map();
  for (const r of rows) {
    if (!out.has(r.title)) out.set(r.title, { title: r.title, path: pathOf(r.title), at: [] });
    out.get(r.title).at.push(...r.at);
  }
  return [...out.values()];
}

/** The verses a page's scripture links point at: {book: [chapter × 1000 + verse, …]}, sorted, each once. */
export function parseVerses(html, bookOfSlug) {
  const article = (/<article[\s\S]*<\/article>/.exec(html) || [html])[0];
  const sets = {};
  for (const m of article.matchAll(/href="\/study\/scriptures\/(?:ot|nt|bofm|dc-testament|pgp)\/([a-z0-9-]+)\/(\d+)\?([^"]*)"/g)) {
    const book = bookOfSlug(m[1]);
    const id = /(?:^|&(?:amp;)?)id=([^#&]+)/.exec(m[3]);
    if (!book || !id) continue;
    for (const part of id[1].split(',')) {
      const v = /^p(\d+)(?:-p?(\d+))?$/.exec(part);
      if (v) for (let n = Number(v[1]); n <= Number(v[2] || v[1]); n++) (sets[book] ||= new Set()).add(Number(m[2]) * 1000 + n);
    }
  }
  return Object.fromEntries(Object.entries(sets).map(([b, s]) => [b, [...s].sort((x, y) => x - y)]));
}
