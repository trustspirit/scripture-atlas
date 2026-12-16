// 핵심 구절 (Task 36): a place's key verses — 1–2 verses quoted word for word from the Korean scriptures
// (churchofjesuschrist.org ?lang=kor), each with its reference. Pure, no DOM; js/ui/detail.js draws the
// pull-quote and scripts/check-verses.mjs compares every quote with the live page.
import { parseScriptureRef, scriptureUrl } from './refs.js';

export const MAX_VERSE_CHARS = 200; // per quote
export const MAX_QUOTES = 2;        // per place

// "<book> <chapter>:<verse>" or "<book> <chapter>:<verse>–<verse>" (one chapter, en dash).
const SPAN = /^(\S+ \d+):(\d+)(?:–(\d+))?$/;

/** {chapter ref, verses:[n…]} for a reference of 1 or 2 verses in one chapter; null for anything else. */
export function verseSpan(ref) {
  const m = SPAN.exec(String(ref || ''));
  if (!m || !parseScriptureRef(ref)) return null;
  const a = Number(m[2]), b = m[3] ? Number(m[3]) : a;
  if (!(a >= 1) || b !== a && b !== a + 1) return null;
  return { chapter: m[1], verses: a === b ? [a] : [a, b] };
}

/** Problems with a place's `verses` (empty when fine or absent). */
export function verseErrors(place) {
  const v = place && place.verses;
  if (v === undefined) return [];
  const id = place.id;
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_QUOTES) return [`invalid verses: ${id}`];
  const errs = [];
  const seen = new Set();
  v.forEach((q, i) => {
    if (!q || typeof q !== 'object' || Array.isArray(q)) { errs.push(`invalid verse: ${id}#${i}`); return; }
    if (!verseSpan(q.ref)) errs.push(`verse ref must be 1–2 verses of one chapter: ${id}#${i}`);
    if (typeof q.text !== 'string' || q.text.trim() === '') errs.push(`verse without text: ${id}#${i}`);
    else {
      if ([...q.text].length > MAX_VERSE_CHARS) errs.push(`verse over ${MAX_VERSE_CHARS} chars: ${id}#${i}`);
      if (q.text !== q.text.trim() || /^[“"「]|[”"」]$/.test(q.text)) errs.push(`verse text must be the bare quote: ${id}#${i}`);
    }
    if (seen.has(q.ref)) errs.push(`duplicate verse: ${id}#${i}`);
    seen.add(q.ref);
  });
  return errs;
}

/** The quotes a card shows: [{ref, text, url}] (url = the 복음 자료실 verse). */
export function keyVerses(place) {
  if (!place || !Array.isArray(place.verses)) return [];
  return place.verses
    .filter(q => q && verseSpan(q.ref) && typeof q.text === 'string' && q.text.trim())
    .map(q => ({ ref: q.ref, text: q.text, url: scriptureUrl(q.ref) }));
}
