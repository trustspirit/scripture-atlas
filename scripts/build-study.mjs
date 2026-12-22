// Writes data/study.json (js/core/study.js): the Church's study pages by the chapters they cover, and topics by the
// verses the Topical Guide lists. Run `npm run study` when a course changes (COURSES below) or topics are added
// (scripts/lib/study-topics.mjs); it reads about 230 pages of churchofjesuschrist.org, four at a time.
// `--cache <dir>` keeps the pages there and reads them again from it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { refQuery } from '../js/core/aliases.js';
import { bookOfSlug } from '../js/core/refs.js';
import { STUDY_FILE } from '../js/core/study.js';
import { TOPICS, ENTRIES, BIO_OF } from './lib/study-topics.mjs';
import { parseChapters, parseToc, parseSectionIndex, parseVerses } from './lib/study-parse.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://www.churchofjesuschrist.org/study/';
const cacheDir = process.argv.includes('--cache') ? process.argv[process.argv.indexOf('--cache') + 1] : null;

/** The latest 와서 나를 따르라 course of each volume: a new year's course replaces the one of its volume. */
const COURSES = [
  'manual/come-follow-me-for-home-and-church-old-testament-2026',
  'manual/come-follow-me-for-home-and-church-new-testament-2027',
  'manual/come-follow-me-for-home-and-church-book-of-mormon-2024',
  'manual/come-follow-me-for-home-and-church-doctrine-and-covenants-2025',
];
const HELPS = ['manual/scripture-helps-old-testament', 'manual/scripture-helps-new-testament'];
const CONTEXT = 'manual/revelations-in-context/section-index';
const RESOURCES = 'history/doctrine-and-covenants-historical-resources-2025';
const SERIES = { helps: '경전 도움말', context: '계시를 받은 배경', resources: '교리와 성약 역사 자료', cfm: '와서 나를 따르라' };

async function page(path, lang) {
  const file = cacheDir && join(cacheDir, `${path.replace(/\//g, '_')}_${lang}.html`);
  if (file && existsSync(file)) return readFileSync(file, 'utf8');
  const r = await fetch(`${BASE}${path}?lang=${lang}`, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${path}?lang=${lang}`);
  const html = await r.text();
  if (file) { mkdirSync(cacheDir, { recursive: true }); writeFileSync(file, html); }
  return html;
}
/** `fn` over `items`, four at a time, results in order. */
async function each(items, fn) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } }));
  return out;
}

const toAbbr = (name) => refQuery(name);
const lessons = [];
for (const [series, paths] of [['helps', HELPS], ['resources', [RESOURCES]], ['cfm', COURSES]]) {
  for (const html of await each(paths, async p => [p, await page(p, 'kor')])) {
    for (const { path, text } of parseToc(html[1], html[0])) {
      if (!/\/\d\d(-[a-z0-9-]+)?$/.test(path)) continue; // the lessons are numbered; 「유념할 점」 and the appendices are not
      const c = parseChapters(text, toAbbr);
      if (c) lessons.push({ series, title: c.title, path, at: c.at });
    }
  }
}
for (const a of parseSectionIndex(await page(CONTEXT, 'kor'), toAbbr)) lessons.push({ series: 'context', ...a });

const topics = await each(TOPICS, async ([name, tg, gs]) => {
  if (gs) await page(`scriptures/gs/${gs}`, 'kor'); // the page a reader is sent to exists
  const verses = parseVerses(await page(`scriptures/tg/${tg}`, 'eng'), bookOfSlug);
  if (!Object.keys(verses).length) throw new Error(`no verses: ${tg}`);
  return { name, ...(gs ? { gs } : {}), tg, verses };
});

const ids = JSON.parse(readFileSync(join(root, 'data/people.json'), 'utf8')).map(p => p.id);
const bios = new Set(parseToc(await page(RESOURCES, 'kor'), RESOURCES).map(t => t.path).filter(p => p.includes('/bio-')));
const bioPath = (id) => [...bios].find(p => p.endsWith(`/bio-${BIO_OF[id] || id}`));
const people = structuredClone(ENTRIES.people);
for (const id of ids) { const bio = bioPath(id); if (bio) people[id] = { ...people[id], bio }; }

const line = (o) => `    ${JSON.stringify(o)}`;
const list = (xs) => `[\n${xs.map(line).join(',\n')}\n  ]`;
const head = JSON.stringify({ base: BASE, series: SERIES }, null, 2).slice(0, -2);
writeFileSync(join(root, STUDY_FILE), `${head},\n  "lessons": ${list(lessons)},\n  "topics": ${list(topics)},\n  "places": ${JSON.stringify(ENTRIES.places)},\n  "people": ${JSON.stringify(people)}\n}\n`);
console.log(`${STUDY_FILE}: ${lessons.length} lessons, ${topics.length} topics, ${Object.keys(people).length} people`);
