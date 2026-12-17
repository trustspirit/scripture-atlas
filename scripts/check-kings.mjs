// Checks data/kings.json (F1 「그때의 왕과 선지자」) against the live pages it was taken from:
//   1. every source URL answers 200;
//   2. every name (or its `match` words) is printed in the Korean chapter of its first ref (?lang=kor); the
//      other refs date the entry (e.g. 사 6:1 "웃시야 왕이 죽던 해") and need not name the person;
//   3. Old Testament kings: the first year is the Bible Chronology table's first column for that king;
//   4. Book of Mormon entries: the years fall inside the dates of the chapter headings of their refs
//      (fuzzy entries may run to the neighbour's date; they are listed, not failed).
//   5. per-event overrides: the first ref names the person pinned as current (or the override's `match`).
//   node scripts/check-kings.mjs
// Exits 1 when a check fails.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseScriptureRef } from '../js/core/refs.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const data = JSON.parse(readFileSync(`${root}data/kings.json`, 'utf8'));

const pages = new Map();
function get(url) {
  if (!pages.has(url)) {
    pages.set(url, (async () => {
      for (let i = 0; ; i++) {
        const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (scripture-atlas kings check)' } });
        if (res.ok) return res.text();
        if (i >= 2) throw new Error(`${res.status} ${url}`);
        await new Promise(r => setTimeout(r, 1500 * (i + 1)));
      }
    })());
  }
  return pages.get(url);
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#'
  ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e.toLowerCase()] ?? m)));
const text = h => decode(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
const chapterUrl = (ref) => { const r = parseScriptureRef(ref); return `https://www.churchofjesuschrist.org/study/scriptures/${r.vol}/${r.slug}/${r.chapter}?lang=kor`; };
async function chapter(ref) {
  const h = await get(chapterUrl(ref));
  const verses = [...h.matchAll(/<p class="verse"[^>]*>([\s\S]*?)<\/p>/g)].map(m => text(m[1].replace(/<span class="verse-number">[\s\S]*?<\/span>/g, ''))).join(' ');
  const sm = /<p class="study-summary"[^>]*>([\s\S]*?)<\/p>/.exec(h);
  return { verses, summary: sm ? text(sm[1]) : '' };
}
/**
 * [from, to] over every date in a chapter heading ("주전 91~88년경.", "1~3절, 주전 77년경. 4절, 주전 91~77년경.")
 * (BC negative), or null when it has none (이더서).
 */
function headingYears(summary) {
  const ys = [];
  for (const m of summary.matchAll(/(주전|주후)\s*(?:약\s*)?(\d+)(?:\s*~\s*(\d+))?\s*년/g)) {
    const s = m[1] === '주전' ? -1 : 1;
    ys.push(s * Number(m[2]), s * Number(m[3] || m[2]));
  }
  return ys.length ? [Math.min(...ys), Math.max(...ys)] : null;
}

// the Bible Chronology table: Kings of Judah (heavy type) and Israel (capitals) with their first-column year
const OT_EN = {
  jeroboam: 'Jeroboam Ⅰ', nadab: 'Nadab', baasha: 'Baasha', elah: 'Elah', zimri: 'Zimri', omri: 'Omri (at war with Tibni)', ahab: 'Ahab',
  'ahaziah-israel': 'Ahaziah', 'jehoram-israel': 'Jehoram', jehu: 'Jehu', 'jehoahaz-israel': 'Jehoahaz', 'jehoash-israel': 'Jehoash',
  'jeroboam-2': 'Jeroboam Ⅱ', 'zechariah-israel': 'Zechariah', shallum: 'Shallum', menahem: 'Menahem', pekahiah: 'Pekahiah', pekah: 'Pekah',
  'hoshea-king': 'Hoshea', rehoboam: 'Rehoboam', abijam: 'Abijam', asa: 'Asa', jehoshaphat: 'Jehoshaphat', 'jehoram-judah': 'Joram',
  'ahaziah-judah': 'Ahaziah', athaliah: 'Athaliah', 'joash-judah': 'Joash', amaziah: 'Amaziah', uzziah: 'Azariah or Uzziah', jotham: 'Jotham',
  ahaz: 'Ahaz', hezekiah: 'Hezekiah', manasseh: 'Manasseh', amon: 'Amon', josiah: 'Josiah', 'jehoahaz-judah': 'Jehoahaz',
  jehoiakim: 'Jehoiakim', jehoiachin: 'Jehoiachin', zedekiah: 'Zedekiah',
};
async function chronologyKings(url) {
  const h = await get(url);
  const table = h.slice(h.indexOf('In the following table'));
  const out = [];
  for (const tr of table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1]);
    if (cells.length < 2) continue;
    const year = /<p data-aid[^>]*>(?:<span class="page-break"[^>]*><\/span>)?(\d+)<\/p>/.exec(cells[0]);
    if (!year) continue;
    for (const p of cells[1].matchAll(/<p data-aid[^>]*>([\s\S]*?)<\/p>/g)) {
      const kingdom = p[1].includes('<strong>') ? 'judah' : p[1].includes('uppercase') ? 'israel' : null;
      if (kingdom) out.push({ kingdom, name: decode(p[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(), year: -Number(year[1]) });
    }
  }
  return out;
}

let bad = 0;
const fail = (msg) => { bad++; console.log(`FAIL ${msg}`); };
const urls = new Set();
for (const set of data.sets) {
  for (const s of set.sources) urls.add(s.url);
  for (const e of set.entries) urls.add(e.source.url);
}
for (const u of urls) {
  try { await get(u); } catch (err) { fail(`source ${u}: ${err.message}`); }
}
console.log(`${urls.size} source URLs fetched`);

let names = 0;
const fuzzyNotes = [];
for (const set of data.sets) {
  const chron = set.id === 'ot' ? await chronologyKings(set.sources[0].url) : null;
  for (const e of set.entries) {
    const ch = await chapter(e.refs[0]);
    for (const w of e.match || [e.nameKo]) {
      names++;
      if (!ch.verses.includes(w)) fail(`${set.id}/${e.id}: "${w}" not in ${e.refs[0]} (${chapterUrl(e.refs[0])})`);
    }
    for (const ref of e.refs.slice(1)) {
      if (!(await chapter(ref)).verses) fail(`${set.id}/${e.id}: ${ref} has no verses`);
    }
    if (chron && OT_EN[e.id]) {
      const hit = chron.find(k => k.kingdom === e.row && k.name.replace(/\s/g, ' ') === OT_EN[e.id].replace(/\s/g, ' ') && k.year === e.from);
      if (!hit) fail(`ot/${e.id}: ${OT_EN[e.id]} (${e.row}) not at BC ${-e.from} in the chronology table`);
    }
    if (set.id === 'bom') {
      const spans = [];
      for (const ref of e.refs) { const y = headingYears((await chapter(ref)).summary); if (y) spans.push(y); }
      const lo = Math.min(...spans.map(s => s[0])), hi = Math.max(...spans.map(s => s[1]));
      const inside = e.from >= lo && e.to <= hi;
      if (!inside && !e.fuzzy) fail(`bom/${e.id}: ${e.from}–${e.to} outside the headings ${lo}–${hi} of ${e.refs.join(', ')}`);
      else if (!inside) fuzzyNotes.push(`bom/${e.id}: ${e.from}–${e.to} (headings ${lo}–${hi}, fuzzy)`);
    }
  }
}
// 5. per-event overrides (same-year successions): the first ref names who is pinned as current
for (const set of data.sets) {
  for (const o of set.overrides || []) {
    const ch = await chapter(o.refs[0]);
    const words = o.match || (o.current || []).map(id => set.entries.find(e => e.id === id).nameKo);
    for (const w of words) {
      names++;
      if (!ch.verses.includes(w)) fail(`${set.id}/override ${o.event}: "${w}" not in ${o.refs[0]} (${chapterUrl(o.refs[0])})`);
    }
  }
}
console.log(`${names} name checks`);
if (fuzzyNotes.length) console.log(`fuzzy entries reaching past their headings:\n  ${fuzzyNotes.join('\n  ')}`);
console.log(bad ? `\n${bad} check(s) failed.` : '\nAll checks passed.');
process.exit(bad ? 1 : 0);
