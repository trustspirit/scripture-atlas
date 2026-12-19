// One roster of people for the 인물 tab, the person view, the search and the name links: data/people.json with
// the Presidents of the Church (data/prophets.json) and the women (data/women.json) folded in (core/people.js
// mergePeople). Someone in two files is one person, under their people.json id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from './helpers.mjs';
import { mergePeople, peopleIndex, peopleRows, firstEventYear, summaryLine, SAME_PERSON } from '../js/core/people.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const people = read('people.json');
const prophets = read('prophets.json');
const women = read('women.json');
const ds = loadAllFromDisk(fileURLToPath(new URL('..', import.meta.url)));
const events = new Map(ds.events.map(e => [e.id, e]));
const eventYear = (id) => { const y = events.get(id) && events.get(id).year; return Array.isArray(y) ? y[0] : null; };
const merged = mergePeople(people, prophets, women, eventYear);
const idx = peopleIndex(merged);

test('mergePeople: one person per human', () => {
  assert.equal(merged.length, people.length + prophets.length + women.length - Object.keys(SAME_PERSON).length);
  assert.equal(merged.length, 119);
  assert.equal(new Set(merged.map(p => p.id)).size, merged.length);
});

test('SAME_PERSON: every prophet or woman sharing an English name with a people.json person is listed', () => {
  for (const x of [...prophets, ...women]) {
    const p = people.find(q => q.nameEn.toLowerCase() === x.nameEn.toLowerCase());
    if (p) assert.equal(SAME_PERSON[x.id], p.id, `${x.id} is ${p.id}`);
  }
  // and every entry names ids that exist
  for (const [from, to] of Object.entries(SAME_PERSON)) {
    assert.ok([...prophets, ...women].some(x => x.id === from), from);
    assert.ok(people.some(p => p.id === to), to);
  }
});

test('mergePeople: a duplicate keeps every event of both, dated ones in time order', () => {
  for (const [from, to] of Object.entries(SAME_PERSON)) {
    const p = idx.byId.get(to);
    const other = [...prophets, ...women].find(x => x.id === from);
    const own = people.find(q => q.id === to);
    for (const id of [...own.eventIds, ...other.eventIds]) assert.ok(p.eventIds.includes(id), `${to}: ${id}`);
    assert.equal(new Set(p.eventIds).size, p.eventIds.length, `${to}: repeated`);
    const years = p.eventIds.map(eventYear).filter(y => y !== null);
    for (let i = 1; i < years.length; i++) assert.ok(years[i] >= years[i - 1], `${to}: ${years[i - 1]} then ${years[i]}`);
    for (const j of other.journeyIds || []) assert.ok(p.journeyIds.includes(j), `${to}: journey ${j}`);
  }
});

test('mergePeople: an extra dated event goes into time order, an undated one last', () => {
  const ev = { a: 10, b: 30, c: 20 };
  const [p] = mergePeople(
    [{ id: 'x', nameKo: 'X', nameEn: 'Some One', collections: ['history'], aliases: [], eventIds: ['a', 'b'] }],
    [{ id: 'prophet-x', nameKo: 'X', nameEn: 'Some One', eventIds: ['c', 'u'] }], [],
    (id) => ev[id] ?? null, { 'prophet-x': 'x' },
  );
  assert.deepEqual(p.eventIds, ['a', 'c', 'b', 'u']);
  assert.deepEqual(p.formerIds, ['prophet-x']);
});

test('peopleIndex: former ids resolve', () => {
  assert.equal(idx.byId.get('prophet-joseph-smith').id, 'joseph-smith');
  assert.equal(idx.byId.get('woman-mary-magdalene').id, 'mary-magdalene');
  assert.equal(idx.byId.get('woman-mary').id, 'mary-mother-of-jesus');
});

test('byEvent: no duplicate person per event', () => {
  for (const [id, list] of idx.byEvent) assert.equal(new Set(list.map(p => p.id)).size, list.length, id);
  assert.ok(!idx.byEvent.get('mary-magdalene-galilee').some(p => p.id === 'woman-mary-magdalene'));
});

test('mergePeople: a prophet becomes a person', () => {
  const p = idx.byId.get('prophet-david-o-mckay');
  assert.equal(p.nameKo, '데이비드 오 맥케이');
  assert.deepEqual(p.collections, ['history']);
  assert.deepEqual(p.journeyIds, ['dc-mckay-world-tour-1920']);
  assert.equal(p.eventIds.length, 3);
  assert.deepEqual(p.aliases, []);
  assert.deepEqual(idx.byId.get('woman-rebekah').collections, ['ot']);
});

test('mergePeople: works on core items without summary', () => {
  const bare = (x) => { const { summary, sources, nameRefs, ...rest } = x; return rest; };
  const m = mergePeople(people, prophets.map(bare), women.map(bare), eventYear);
  assert.equal(m.length, 119);
  assert.equal(m.find(p => p.id === 'prophet-david-o-mckay').summary, undefined);
});

test('mergePeople: inputs untouched', () => {
  const before = JSON.stringify([people, prophets, women]);
  mergePeople(people, prophets, women, eventYear);
  assert.equal(JSON.stringify([people, prophets, women]), before);
});

const ORDER = ['ot', 'nt', 'bom', 'history'];
const firstYear = (p) => { for (const id of p.eventIds) { const y = eventYear(id); if (y !== null) return y; } return null; };
const groupOf = (rows, id) => (rows.find(g => g.items.some(p => p.id === id)) || {}).id;

test('peopleRows: grouped by first selected collection', () => {
  const all = peopleRows(merged, new Set(ORDER), ORDER, firstYear);
  assert.equal(groupOf(all, 'moses'), 'ot');
  assert.equal(all.filter(g => g.items.some(p => p.id === 'moses')).length, 1);
  assert.equal(groupOf(peopleRows(merged, new Set(['nt', 'bom', 'history']), ORDER, firstYear), 'moses'), 'nt');
  assert.equal(groupOf(peopleRows(merged, new Set(['bom', 'history']), ORDER, firstYear), 'moses'), 'history');
  assert.deepEqual(peopleRows(merged, new Set(), ORDER, firstYear), []);
  assert.deepEqual(all.map(g => g.id), ORDER);
});

test('peopleRows: time order within a group, undated last', () => {
  const rows = peopleRows([
    { id: 'u', collections: ['ot'], eventIds: [] },
    { id: 'b', collections: ['ot'], eventIds: ['b'] },
    { id: 'a', collections: ['ot'], eventIds: ['a'] },
    { id: 'a2', collections: ['ot'], eventIds: ['a'] },
  ], new Set(['ot']), ORDER, (p) => ({ a: -100, b: -50 }[p.eventIds[0]] ?? null));
  assert.deepEqual(rows[0].items.map(p => p.id), ['a', 'a2', 'b', 'u']);
  const history = peopleRows(merged, new Set(ORDER), ORDER, firstYear).find(g => g.id === 'history').items.map(p => p.id);
  assert.ok(history.indexOf('joseph-smith') < history.indexOf('prophet-david-o-mckay'));
});

test('peopleRows: counts add up', () => {
  const n = peopleRows(merged, new Set(ORDER), ORDER, firstYear).reduce((s, g) => s + g.items.length, 0);
  assert.equal(n, 119);
});

test('firstEventYear: the first dated event of the person, else null', () => {
  const index = { eventById: new Map([['u', { year: null }], ['d', { year: [-600, -590] }]]) };
  assert.equal(firstEventYear({ eventIds: ['u', 'gone', 'd'] }, index), -600);
  assert.equal(firstEventYear({ eventIds: ['u'] }, index), null);
  assert.equal(firstEventYear({}, index), null);
});

test('summaryLine: the first sentence, cut only at a full stop', () => {
  assert.equal(summaryLine('교회를 박해하다 회심한 사도. 그는 전도했다.'), '교회를 박해하다 회심한 사도.');
  assert.equal(summaryLine('아닥사스다 왕의 술 맡은 관원'), '아닥사스다 왕의 술 맡은 관원');
  assert.equal(summaryLine('기원전 1.5세기 사람이다. 끝.'), '기원전 1.5세기 사람이다.');
  assert.equal(summaryLine(undefined), '');
  for (const p of merged) if (p.summary) assert.ok(p.summary.startsWith(summaryLine(p.summary)) && (summaryLine(p.summary).endsWith(".") || summaryLine(p.summary) === p.summary), `${p.id}: ${summaryLine(p.summary)}`);
});
