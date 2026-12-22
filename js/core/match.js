// What a typed search matches: the one rule the results, the tabs' counts, the 위치 미상 list and the map share.
// Pure, no DOM.
//
// Text is compared by its key: lower case, without spaces, hyphens and marks, with every other spelling replaced by
// the Church's (core/aliases.js), on both sides. So 요단강 finds 요단 강, and 세례 요한 and 침례요한 the same person.
// A scripture reference is read as a range of verses, so 창 12:3 finds an event told in 창 12:1–5.
import { ALIASES, WORD_ALIASES, bookNames, volumeQuery } from './aliases.js';
import { parseScriptureRef, refSpans } from './refs.js';

const MARKS = /[\s\-\u2010-\u2015·\u30FB.,'’‘"“”「」『』()[\]:;!?…~/]+/g;
/** Lower case without marks; between two digits a bar stays (119·120 is not 119120). */
const bare = (s) => String(s).toLowerCase().replace(/(\d)[\s\-\u2010-\u2015·\u30FB.,:;~/]+(?=\d)/g, '$1|').replace(MARKS, '');
const SPELLINGS = ALIASES.map(([from, to]) => [bare(from), bare(to)]).filter(([a, b]) => a !== b);
const WORDS = new Map(WORD_ALIASES.map(([from, to]) => [bare(from), bare(to)]));

const keys = new Map();
/** The key of a text (kept: the same names and titles are asked for on every letter typed). */
export function keyOf(s) {
  let k = keys.get(s);
  if (k === undefined) {
    k = bare(s);
    for (const [from, to] of SPELLINGS) if (k.includes(from)) k = k.split(from).join(to);
    keys.set(s, k);
  }
  return k;
}

/** `key` holds `q`, and not from the middle of a number (16장 is not in 116장). */
function holds(key, q) {
  if (!/^\d/.test(q)) return key.includes(q);
  for (let i = key.indexOf(q); i !== -1; i = key.indexOf(q, i + 1)) if (i === 0 || !/\d/.test(key[i - 1])) return true;
  return false;
}

const forms = new Map();
/** A text taken apart once, under `spell` (keyOf, or bare: as it is written): {key, words, starts}. */
function formOf(s, spell) {
  const id = spell === bare ? `=${s}` : s;
  let f = forms.get(id);
  if (!f) {
    const at = [...s.matchAll(/[\s(·,“「]+/g)].map(x => x.index + x[0].length).filter(x => x > 0 && x < s.length);
    f = { key: spell(s), words: s.split(/[\s(·,“「]+/).filter(Boolean).map(spell), starts: at.map(x => spell(s.slice(x))) };
    forms.set(id, f);
  }
  return f;
}
/**
 * How well `q` fits the form `f`: 0 the whole of it, 1 its start, 2 the start of a word (it may run on into the next:
 * 요단강 in 저편 요단 강), 3 inside one word; null not at all. Never from the middle of one word into the next, where
 * 가사 would be found in 한나가 사무엘을.
 */
function fit(f, q) {
  if (!q) return null;
  if (f.key === q) return 0;
  if (f.key.startsWith(q)) return 1;
  if (f.starts.some(k => k.startsWith(q))) return 2;
  return f.words.some(w => holds(w, q)) ? 3 : null;
}

// Particles a reader leaves on a word: 바울의 에베소 전도, 다윗과 골리앗.
const PARTICLE = /(?:에서|으로|에게|부터|까지|[과와의을를은는이가에도로])$/;
const stem = (w) => { const s = w.replace(PARTICLE, ''); return s.length >= 2 ? s : w; };

// ---------- references ----------
const LAST = 999999;
const NUMBERS = /^(\d+)(?:장|편)?(?:[:.]?(\d+)절?)?(?:[-–~](?:(\d+)[:장])?(\d+)(?:절|장|편)?)?$/;
const ENGLISH = [
  'genesis', 'exodus', 'leviticus', 'numbers', 'deuteronomy', 'joshua', 'judges', 'ruth', '1samuel', '2samuel', '1kings', '2kings', '1chronicles', '2chronicles', 'ezra', 'nehemiah', 'esther', 'job',
  'psalms', 'proverbs', 'ecclesiastes', 'songofsolomon', 'isaiah', 'jeremiah', 'lamentations', 'ezekiel', 'daniel', 'hosea', 'joel', 'amos', 'obadiah', 'jonah', 'micah', 'nahum', 'habakkuk', 'zephaniah', 'haggai', 'zechariah', 'malachi',
  'matthew', 'mark', 'luke', 'john', 'acts', 'romans', '1corinthians', '2corinthians', 'galatians', 'ephesians', 'philippians', 'colossians', '1thessalonians', '2thessalonians', '1timothy', '2timothy', 'titus', 'philemon', 'hebrews', 'james',
  '1peter', '2peter', '1john', '2john', '3john', 'jude', 'revelation',
  '1nephi', '2nephi', 'jacob', 'enos', 'jarom', 'omni', 'wordsofmormon', 'mosiah', 'alma', 'helaman', '3nephi', '4nephi', 'mormon', 'ether', 'moroni', 'doctrineandcovenants', 'moses', 'abraham', 'josephsmithmatthew', 'josephsmithhistory', 'articlesoffaith',
];

/**
 * A query that is a scripture reference → {book, from, to} (chapter × 1000 + verse, a whole book 0–LAST), else null.
 * 행 17, 행17, 사도행전 17장, 창 12장 3절, 앨마 17, D&C 76, 1 Nephi 3:7. A book's short name alone is one only when it is
 * not a person's too (모세, 이더, 앨마 are people first).
 */
export function parseRefQuery(query) {
  const q = String(query || '').toLowerCase().replace(/\s+/g, '').replace(/^d&?c(?=\d)/, 'doctrineandcovenants').replace(/^(조셉스미스)[—–-]/, '$1');
  if (!q) return null;
  const range = (book, rest) => {
    const m = NUMBERS.exec(rest);
    if (!m) return null;
    const [, c, v, c2, v2] = m.map((x, i) => (i && x ? Number(x) : x));
    if (!v) return { book, from: c * 1000, to: (v2 && !c2 ? v2 : c) * 1000 + 999 };
    return { book, from: c * 1000 + v, to: (c2 || c) * 1000 + (v2 || v) };
  };
  for (const { name, book, alone } of bookNames()) {
    if (!q.startsWith(name)) continue;
    const rest = q.slice(name.length);
    if (!rest && alone) return { book, from: 0, to: LAST };
    const r = rest && range(book, rest);
    if (r) return r;
  }
  const en = /^([1-4]?[a-z]{2,})(\d.*)$/.exec(q);
  const i = en ? ENGLISH.findIndex(n => n.startsWith(en[1])) : -1;
  return i < 0 ? null : range(bookNames.order[i], en[2]);
}

// ---------- the query ----------
let last = null;
/**
 * A query read once: {key, raw, keys, words, ref, vol, land}. `raw`: as typed, without marks. `keys`: the key and, for a word that is another name too, that
 * name's (하와 → 이브, and still 하와이). `land`: the key without the 섬, 산 or 강 a reader adds to a place's name (밧모섬).
 */
export function compileQuery(query) {
  if (last && last.query === query) return last;
  const raw = String(query || '').trim();
  const words = raw.split(/\s+/).map(keyOf).filter(Boolean);
  const key = keyOf(raw);
  const land = key.replace(/(?:골짜기|섬|산|강|성|땅)$/, '');
  last = Object.freeze({
    query, key, raw: bare(raw), words, ref: parseRefQuery(raw), vol: volumeQuery(raw),
    keys: WORDS.has(key) ? [key, WORDS.get(key)] : [key], land: land !== key && land.length > 1 ? land : null,
  });
  return last;
}

/** How well the best of `texts` fits the query (fit above); null not at all. */
export function textLevel(texts, m) {
  let best = null;
  if (!m.key) return best;
  for (const s of texts) {
    if (typeof s !== 'string' || !s) continue;
    // by the Church's spelling, and as it is written: 올리브 is not yet 올리브산, the name that becomes 감람 산
    const f = formOf(s, keyOf);
    for (const at of [...m.keys.map(q => fit(f, q)), fit(formOf(s, bare), m.raw)]) if (at !== null && (best === null || at < best)) best = at;
    if (best === 0) break;
  }
  return best;
}

/** A query of several words: each is in one of `texts` (particles aside). */
export function wordsMatch(texts, m) {
  if (m.words.length < 2 || m.ref || m.vol) return false; // 행 17 is a reference, not 행 and 17
  const has = wordIn(texts);
  return m.words.every(has);
}
/** One of the query's words is in one of `texts`. */
export const someWord = (texts, m) => m.words.some(wordIn(texts));
function wordIn(texts) {
  const fs = texts.filter(s => typeof s === 'string' && s).map(s => formOf(s, keyOf));
  return (w) => fs.some(f => [w, stem(w), WORDS.get(w)].some(q => q && fit(f, q) !== null));
}

const spans = new Map();
const spansOf = (r) => { let s = spans.get(r); if (!s) spans.set(r, s = refSpans(r)); return s; };
/** The query is a reference, or a volume by name, and one of `refs` meets it. */
export function refsMatch(refs, m) {
  if (!refs || !refs.length) return false;
  if (m.vol) return refs.some(r => (parseScriptureRef(r) || {}).vol === m.vol);
  if (m.ref) return refs.some(r => spansOf(r).some(s => s.book === m.ref.book && s.from <= m.ref.to && s.to >= m.ref.from));
  // one the parser does not know (공식 선언 2) by its text
  return /\d/.test(m.key) && refs.some(r => !spansOf(r).length && keyOf(r) === m.key);
}

// ---------- a slip of the finger ----------
/** Hangul syllables as their letters (에 → ㅇㅔ), so one wrong vowel is one letter, not one syllable. */
function letters(s) {
  const out = [];
  for (const ch of keyOf(s)) {
    const n = ch.codePointAt(0) - 0xAC00;
    if (n < 0 || n > 11171) { out.push(ch); continue; }
    out.push(`i${Math.floor(n / 588)}`, `v${Math.floor((n % 588) / 28)}`);
    if (n % 28) out.push(`f${n % 28}`);
  }
  return out;
}
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...next) > max) return max + 1;
    row = next;
  }
  return row[b.length];
}
/** The names nearest a query that found nothing, at most `max`: one letter off, two in a longer name. */
export function nearNames(query, names, max = 3) {
  const q = letters(query);
  if (q.length < 4) return [];
  const far = q.length > 9 ? 2 : 1;
  return [...new Set(names)].map(name => ({ name, d: distance(q, letters(name.replace(/\s*\(.*\)$/, '')), far) }))
    .filter(x => x.d <= far).sort((a, b) => a.d - b.d).slice(0, max).map(x => x.name);
}
