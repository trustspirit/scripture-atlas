import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { refSpans, bookRank } from '../js/core/refs.js';
import { STUDY_FILE, lessonsFor, topicsFor, entriesFor } from '../js/core/study.js';
import { loadAllFromDisk } from './helpers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ds = loadAllFromDisk(root);

test('refSpans: a chapter, a verse, ranges within and across chapters, and a list of verses', () => {
  assert.deepEqual(refSpans('행 17'), [{ book: '행', from: 17000, to: 17999 }]);
  assert.deepEqual(refSpans('행 17:10'), [{ book: '행', from: 17010, to: 17010 }]);
  assert.deepEqual(refSpans('행 17:10–14'), [{ book: '행', from: 17010, to: 17014 }]);
  assert.deepEqual(refSpans('삼상 6:21–7:2'), [{ book: '삼상', from: 6021, to: 7002 }]);
  assert.deepEqual(refSpans('창 1:3, 5–7'), [{ book: '창', from: 1003, to: 1003 }, { book: '창', from: 1005, to: 1007 }]);
  assert.deepEqual(refSpans('JST 요 1:34'), []);
});

const doc = {
  base: 'https://example.org/study/',
  series: { helps: '경전 도움말', cfm: '와서 나를 따르라' },
  lessons: [
    { series: 'cfm', title: '사도행전 16~21장', path: 'cfm/31', at: [['행', 16000, 21999]] },
    { series: 'helps', title: '사도행전 16~21장', path: 'helps/31', at: [['행', 16000, 21999]] },
    { series: 'helps', title: '사도행전 10~15장', path: 'helps/30', at: [['행', 10000, 15999]] },
  ],
  topics: [
    { name: '성막', gs: 'tabernacle', tg: 'tabernacle', verses: { 마: [17004], 출: Array.from({ length: 60 }, (_, i) => 25001 + i) } },
    { name: '변형', gs: 'transfiguration', tg: 'transfiguration', verses: { 마: [17002] } },
    { name: '기도', tg: 'prayer', verses: { 마: [6009] } },
  ],
  people: { paul: { tg: 'paul', bio: 'x' } },
};

test('lessonsFor: the lessons on the chapters an event cites, in the order of the series, each once', () => {
  assert.deepEqual(lessonsFor(doc, ['행 17:10–14', '행 18:1']).map(l => l.url), ['https://example.org/study/helps/31?lang=kor', 'https://example.org/study/cfm/31?lang=kor']);
  assert.deepEqual(lessonsFor(doc, ['행 15:36–16:1']).map(l => l.label), ['경전 도움말: 사도행전 16~21장', '경전 도움말: 사도행전 10~15장', '와서 나를 따르라: 사도행전 16~21장']);
  assert.deepEqual(lessonsFor(doc, ['창 1:1']), []);
  assert.deepEqual(lessonsFor(null, ['행 17']), []);
  assert.deepEqual(lessonsFor(doc, undefined), []);
});

test('topicsFor: topics that list one of the verses, the more particular topic first', () => {
  const t = topicsFor(doc, ['마 17:1–9']);
  assert.deepEqual(t.map(x => x.name), ['변형', '성막']);
  assert.equal(t[0].url, 'https://example.org/study/scriptures/gs/transfiguration?lang=kor');
  assert.equal(t[0].tg, 'https://example.org/study/scriptures/tg/transfiguration?lang=eng');
  assert.equal(topicsFor(doc, ['마 6:5–13'])[0].url, null);
  assert.equal(topicsFor(doc, ['마 17:1–9'], 1).length, 1);
  assert.deepEqual(topicsFor(null, ['마 17']), []);
});

test('entriesFor: a person’s or a place’s own entries, as links', () => {
  assert.deepEqual(entriesFor(doc, 'people', 'paul').map(l => l.url), ['https://example.org/study/x?lang=kor', 'https://example.org/study/scriptures/tg/paul?lang=eng']);
  assert.deepEqual(entriesFor(doc, 'people', 'nobody'), []);
  assert.deepEqual(entriesFor(doc, 'places', 'paul'), []);
});

// ---------- data/study.json ----------
const study = JSON.parse(readFileSync(join(root, STUDY_FILE), 'utf8'));
const events = new Map(ds.events.map(e => [e.id, e]));

test('on disk: every lesson and topic names known books, and every entry an item of the atlas', () => {
  const known = (b) => bookRank(b) !== bookRank('없는책');
  for (const l of study.lessons) { assert.ok(l.at.length, l.title); for (const [b, from, to] of l.at) assert.ok(known(b) && from <= to, `${l.title}: ${b}`); assert.ok(study.series[l.series], l.series); }
  for (const t of study.topics) assert.ok(Object.keys(t.verses).length && Object.keys(t.verses).every(known), t.name);
  const ids = { places: new Set(ds.places.map(p => p.id)), people: new Set(ds.people.map(p => p.id)) };
  for (const kind of ['places', 'people']) for (const id of Object.keys(study[kind])) assert.ok(ids[kind].has(id), `${kind}: ${id}`);
  assert.equal(new Set(study.lessons.map(l => l.path + JSON.stringify(l.at))).size, study.lessons.length);
});

test('on disk: the events get the lessons and topics of their verses', () => {
  const labels = (id) => lessonsFor(study, events.get(id).refs).map(l => l.label);
  assert.deepEqual(labels('gideon-harod'), ['경전 도움말: 사사기 2~4장; 6~8장; 13~16장', '와서 나를 따르라: 사사기 2~4장; 6~8장; 13~16장']);
  assert.ok(labels('dc-section-6').some(l => l === '계시를 받은 배경: 올리버 카우드리의 은사'), labels('dc-section-6').join(' | '));
  assert.ok(labels('dc-section-54').some(l => l.startsWith('교리와 성약 역사 자료: ')));
  assert.equal(topicsFor(study, events.get('baptism-of-jesus').refs)[0].name, '예수 그리스도의 침례');
  const covered = ds.events.filter(e => lessonsFor(study, e.refs).length).length;
  assert.ok(covered > 600, `only ${covered} events have a lesson`);
});

test('on disk: lesson titles carry no week of the year: the course changes, the chapters do not', () => {
  assert.deepEqual(study.lessons.filter(l => /\d+월|\d+일/.test(l.title)).map(l => l.title), []);
});
