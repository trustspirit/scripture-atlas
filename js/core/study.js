// The Church's study pages for what an event tells, found by its scripture references: one table
// (data/study.json, written by scripts/build-study.mjs) instead of links on every event, so an event added later
// has them at once and a new year's course changes one file. Pure, no DOM, no fetch.
//
// - lessons: 경전 도움말, 와서 나를 따르라, 계시를 받은 배경, 교리와 성약 역사 자료, by the chapters they cover
// - topics: the Topical Guide's own verse lists; a topic goes with an event when it lists one of its verses. The
//   Topical Guide is in English only, so a topic opens the Korean 경전 안내서 where it has the entry
// - places, people: their entries in the Topical Guide and the Bible Dictionary (English) and 교리와 성약 인물 약전
import { refSpans } from './refs.js';

export const STUDY_FILE = 'data/study.json';

const pageUrl = (doc, path, lang) => `${doc.base}${path}?lang=${lang}`;
const spansOf = (refs) => (refs || []).flatMap(refSpans);

// the topics' verses by book, made once: a place card asks for dozens of events at a time
const indexes = new WeakMap();
function verseIndex(doc) {
  let idx = indexes.get(doc);
  if (!idx) {
    idx = { byBook: new Map(), size: doc.topics.map(t => Object.values(t.verses).reduce((n, vs) => n + vs.length, 0)) };
    doc.topics.forEach((t, i) => { for (const [book, vs] of Object.entries(t.verses)) for (const v of vs) { if (!idx.byBook.has(book)) idx.byBook.set(book, []); idx.byBook.get(book).push([v, i]); } });
    indexes.set(doc, idx);
  }
  return idx;
}

/** [{label, url, series}] for the lessons on the verses the references name, in the order of `doc.series`. */
export function lessonsFor(doc, refs) {
  const spans = spansOf(refs);
  if (!doc || !spans.length) return [];
  const hits = doc.lessons.filter(l => l.at.some(([book, a, b]) => spans.some(s => s.book === book && s.from <= b && s.to >= a)));
  return Object.keys(doc.series).flatMap(id => hits.filter(l => l.series === id))
    .map(l => ({ label: `${doc.series[l.series]}: ${l.title}`, url: pageUrl(doc, l.path, 'kor'), series: l.series }));
}

/**
 * [{name, url, tg}] for the topics that list a verse of the references, at most `max`: `url` the Korean entry (null:
 * none), `tg` the Topical Guide's. A topic of few verses says more about an event than one of many, so the verses in
 * common count against the length of its list.
 */
export function topicsFor(doc, refs, max = 4) {
  const spans = spansOf(refs);
  if (!doc || !spans.length) return [];
  const { byBook, size } = verseIndex(doc);
  const common = new Map();
  for (const book of new Set(spans.map(s => s.book))) {
    const here = spans.filter(s => s.book === book);
    for (const [v, i] of byBook.get(book) || []) if (here.some(s => v >= s.from && v <= s.to)) common.set(i, (common.get(i) || 0) + 1);
  }
  const score = ([i, n]) => n / Math.sqrt(size[i]);
  return [...common].sort((a, b) => score(b) - score(a) || a[0] - b[0]).slice(0, max).map(([i]) => doc.topics[i])
    .map(t => ({ name: t.name, url: t.gs ? pageUrl(doc, `scriptures/gs/${t.gs}`, 'kor') : null, tg: pageUrl(doc, `scriptures/tg/${t.tg}`, 'eng') }));
}

/** The events with a verse the Topical Guide lists under `topic` (one of doc.topics), those with most of them first. */
export function eventsOnTopic(doc, topic, events) {
  const i = doc.topics.indexOf(topic);
  const { byBook } = verseIndex(doc);
  const verses = (e) => spansOf(e.refs).reduce((n, s) => n + (byBook.get(s.book) || []).filter(([v, t]) => t === i && v >= s.from && v <= s.to).length, 0);
  return events.map(e => ({ e, n: verses(e) })).filter(x => x.n).sort((a, b) => b.n - a.n).map(x => x.e);
}

const ENTRY = [
  ['bio', '교회 · 교리와 성약 역사 자료: 인물 약전', (p) => [p, 'kor']],
  ['bd', '교회 · 성경 사전(영문)', (p) => [`scriptures/bd/${p}`, 'eng']],
  ['tg', '교회 · 주제별 안내 Topical Guide(영문)', (p) => [`scriptures/tg/${p}`, 'eng']],
];

/** The entries of a place or person (`kind`: 'places' | 'people') as links [{label, url}]. */
export function entriesFor(doc, kind, id) {
  const e = doc && doc[kind] && Object.hasOwn(doc[kind], id) ? doc[kind][id] : null;
  return e ? ENTRY.filter(([k]) => e[k]).map(([k, label, at]) => ({ label, url: pageUrl(doc, ...at(e[k])) })) : [];
}
