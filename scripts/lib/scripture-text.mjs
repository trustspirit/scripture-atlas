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

/** The plain text of verse `n` on a chapter page: verse number and footnote markers dropped, tags stripped. */
export function verseFromHtml(html, n) {
  const m = new RegExp(`<p[^>]*\\bid="p${n}"[^>]*>([\\s\\S]*?)</p>`).exec(html);
  if (!m) return null;
  return decode(m[1]
    .replace(/<span class="verse-number">[\s\S]*?<\/span>/g, '')
    .replace(/<sup[^>]*>[\s\S]*?<\/sup>/g, '')
    .replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ').trim();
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
