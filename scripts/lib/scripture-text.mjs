// Fetches verse text from the Korean scriptures on churchofjesuschrist.org (?lang=kor) — the source every
// key-verse quote (place.verses, Task 36) is copied from and checked against. Node only (fetch).
import { parseScriptureRef } from '../../js/core/refs.js';
import { verseSpan } from '../../js/core/verses.js';

const pages = new Map(); // chapter url -> Promise<html>

export function chapterUrl(ref) {
  const r = parseScriptureRef(ref);
  if (!r || !r.verse) throw new Error(`not a verse reference: ${ref}`);
  return `https://www.churchofjesuschrist.org/study/scriptures/${r.vol}/${r.slug}/${r.chapter}?lang=kor`;
}

async function page(url) {
  if (!pages.has(url)) {
    pages.set(url, (async () => {
      for (let i = 0; ; i++) {
        const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (scripture-atlas verse check)', 'Accept-Language': 'ko' } });
        if (res.ok) return res.text();
        if (i >= 2) throw new Error(`${res.status} ${url}`);
        await new Promise(r => setTimeout(r, 1500 * (i + 1)));
      }
    })());
  }
  return pages.get(url);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  return ENTITIES[e.toLowerCase()] ?? m;
});

/**
 * The plain text of verse `n` on a chapter page: the verse number and the (empty) footnote markers
 * `<sup class="marker">` dropped, other tags stripped with their text kept. Whitespace, &nbsp; included, is
 * collapsed to single spaces, so a quote is compared by its words and their order, not by spacing runs (a
 * missing space on the page, e.g. 대하 3:1 "예루살렘모리아", still shows as a difference). Throws when a
 * marker carries text, so real superscript text is never silently dropped.
 */
export function verseFromHtml(html, n) {
  const m = new RegExp(`<p[^>]*\\bid="p${n}"[^>]*>([\\s\\S]*?)</p>`).exec(html);
  if (!m) return null;
  const body = m[1]
    .replace(/<span class="verse-number">[\s\S]*?<\/span>/g, '')
    .replace(/<sup class="marker"[^>]*>([\s\S]*?)<\/sup>/g, (all, inner) => {
      if (inner.replace(/<[^>]+>/g, '').trim()) throw new Error(`footnote marker with text in verse ${n}: ${inner}`);
      return '';
    });
  return decode(body.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
}

/** The live Korean text of a reference of 1–2 verses in one chapter ("창 28:16–17"), verses joined by a space. */
export async function liveText(ref) {
  const span = verseSpan(ref);
  if (!span) throw new Error(`not a verse reference: ${ref}`);
  const html = await page(chapterUrl(ref));
  const parts = span.verses.map(v => verseFromHtml(html, v));
  if (parts.some(p => p === null)) throw new Error(`verse not found on page: ${ref}`);
  return parts.join(' ');
}

/**
 * The readable body text of any Church page (「성도들」, 교회 역사 주제): the <head> (title, inline code) and
 * scripts and styles dropped, tags turned to spaces, entities decoded, whitespace collapsed — so a name is
 * found where the page's own text spells it.
 */
export async function livePageText(url) {
  const all = await page(url);
  const at = all.search(/<body[\s>]/i);
  const html = at < 0 ? all : all.slice(at);
  return decode(html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}
