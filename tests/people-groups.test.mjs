// People live once, in data/people.json; 후기의 선지자 (data/prophets.json) and 여성들의 이야기 (data/women.json) are
// groups that point at a person and hold only what belongs to the group. Old ids (prophet-…, woman-…) still open
// the person through MERGED_IDS.person.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from './helpers.mjs';
import { MERGED_IDS, parseHash } from '../js/core/hash.js';
import { peopleRows, comparePeople, summaryLine } from '../js/core/people.js';
import { buildIndex } from '../js/core/query.js';

const ds = loadAllFromDisk(fileURLToPath(new URL('..', import.meta.url)));
const index = buildIndex(ds);
const byId = new Map(ds.people.map(p => [p.id, p]));

test('people: one entry per person, 195 of them', () => {
  assert.equal(ds.people.length, 195);
  assert.equal(byId.size, 195);
});

test('prophets.json: every entry points at a person and holds only group fields', () => {
  // eventIds / journeyIds here only pick which of the person's events and journeys the row shows
  const allowed = new Set(['personId', 'n', 'presidency', 'birthPlaceId', 'birthLabel', 'eventIds', 'journeyIds']);
  assert.equal(ds.prophets.length, 18);
  for (const g of ds.prophets) {
    assert.ok(byId.has(g.personId), g.personId);
    for (const k of Object.keys(g)) assert.ok(allowed.has(k), `${g.personId}: ${k} belongs to the person`);
    for (const e of g.eventIds || []) assert.ok(byId.get(g.personId).eventIds.includes(e), `${g.personId}: ${e}`);
    for (const j of g.journeyIds || []) assert.ok(byId.get(g.personId).journeyIds.includes(j), `${g.personId}: ${j}`);
  }
  assert.equal(new Set(ds.prophets.map(g => g.personId)).size, 18);
});

test('women.json: every entry points at a person and holds nothing else but the events her row shows', () => {
  assert.equal(ds.women.length, 40);
  for (const g of ds.women) {
    assert.ok(byId.has(g.personId), g.personId);
    for (const k of Object.keys(g)) assert.ok(['personId', 'eventIds', 'journeyIds'].includes(k), `${g.personId}: ${k}`);
    for (const e of g.eventIds || []) assert.ok(byId.get(g.personId).eventIds.includes(e), `${g.personId}: ${e}`);
    for (const j of g.journeyIds || []) assert.ok(byId.get(g.personId).journeyIds.includes(j), `${g.personId}: ${j}`);
  }
  assert.equal(new Set(ds.women.map(g => g.personId)).size, 40);
});

test('people moved from the groups keep their events, life and text', () => {
  const mckay = byId.get('david-o-mckay');
  for (const e of ['dom-birth-huntsville', 'dc-mckay-scotland-1897', 'dom-swiss-temple']) assert.ok(mckay.eventIds.includes(e), e);
  assert.deepEqual(mckay.life, [1873, 1970]);
  assert.deepEqual(mckay.collections, ['history']);
  assert.ok(mckay.summary && mckay.url && mckay.sources.length);
  const emma = byId.get('emma-smith');
  assert.ok(emma.summary && emma.story && emma.story.length > emma.summary.length, 'emma: a summary and the longer story');
  assert.ok(Array.isArray(emma.nameRefs) && emma.nameRefs.length);
  const rebekah = byId.get('rebekah');
  assert.deepEqual(rebekah.collections, ['ot']);
  assert.ok(rebekah.story);
  for (const p of ds.people) assert.ok(p.summary || p.story, `${p.id}: summary or story`);
});

test('MERGED_IDS.person: every old group id opens its person', () => {
  const m = MERGED_IDS.person;
  assert.equal(m['prophet-joseph-smith'], 'joseph-smith');
  assert.equal(m['woman-mary-magdalene'], 'mary-magdalene');
  assert.equal(m['prophet-david-o-mckay'], 'david-o-mckay');
  assert.equal(m['woman-rebekah'], 'rebekah');
  assert.equal(Object.keys(m).length, 58);
  for (const to of Object.values(m)) assert.ok(byId.has(to), to);
  assert.equal(parseHash('#person=prophet-david-o-mckay').personId, 'david-o-mckay');
  assert.equal(parseHash('#person=paul').personId, 'paul');
});

const ORDER = ds.collections.map(c => c.id);
const byFirst = comparePeople(index);
const groupOf = (rows, id) => (rows.find(g => g.items.some(p => p.id === id)) || {}).id;

test('the 인물 tab lists every person once', () => {
  const rows = peopleRows(ds.people, new Set(ORDER), ORDER, byFirst);
  assert.equal(rows.reduce((n, g) => n + g.items.length, 0), 195);
});

test('peopleRows: grouped by the first selected collection of the person', () => {
  const all = peopleRows(ds.people, new Set(ORDER), ORDER, byFirst);
  assert.equal(groupOf(all, 'moses'), 'ot');
  assert.equal(all.filter(g => g.items.some(p => p.id === 'moses')).length, 1);
  assert.equal(groupOf(peopleRows(ds.people, new Set(['nt', 'bom', 'history']), ORDER, byFirst), 'moses'), 'nt');
  assert.equal(groupOf(peopleRows(ds.people, new Set(['bom', 'history']), ORDER, byFirst), 'moses'), 'history');
  assert.deepEqual(peopleRows(ds.people, new Set(), ORDER, byFirst), []);
  assert.deepEqual(all.map(g => g.id), ORDER);
});

test('peopleRows: time order within a group, one without events last', () => {
  const rows = peopleRows([
    { id: 'u', collections: ['ot'], eventIds: [] },
    { id: 'b', collections: ['ot'], eventIds: ['b'] },
    { id: 'a', collections: ['ot'], eventIds: ['a'] },
    { id: 'a2', collections: ['ot'], eventIds: ['a'] },
  ], new Set(['ot']), ORDER, comparePeople({ eventById: new Map([['a', { id: 'a', year: [-100, -90] }], ['b', { id: 'b', year: [-50, -40] }]]) }));
  assert.deepEqual(rows[0].items.map(p => p.id), ['a', 'a2', 'b', 'u']);
  const history = peopleRows(ds.people, new Set(ORDER), ORDER, byFirst).find(g => g.id === 'history').items.map(p => p.id);
  assert.ok(history.indexOf('joseph-smith') < history.indexOf('david-o-mckay'));
});

test('comparePeople: by each one’s earliest event, whatever the order of eventIds', () => {
  const cmp = comparePeople({ eventById: new Map([['late', { id: 'late', year: [-600, -590] }], ['early', { id: 'early', year: [-900, -890] }], ['mid', { id: 'mid', year: [-700, -690] }]]) });
  assert.ok(cmp({ eventIds: ['late', 'gone', 'early'] }, { eventIds: ['mid'] }) < 0);
  assert.ok(cmp({ eventIds: [] }, { eventIds: ['mid'] }) > 0);
  assert.equal(cmp({}, {}), 0);
});

test('summaryLine: the first sentence, cut only at a full stop', () => {
  assert.equal(summaryLine('교회를 박해하다 회심한 사도. 그는 전도했다.'), '교회를 박해하다 회심한 사도.');
  assert.equal(summaryLine('아닥사스다 왕의 술 맡은 관원'), '아닥사스다 왕의 술 맡은 관원');
  assert.equal(summaryLine('기원전 1.5세기 사람이다. 끝.'), '기원전 1.5세기 사람이다.');
  assert.equal(summaryLine(undefined), '');
  // every person's tab line: a whole first sentence of the summary, or of the story
  for (const p of ds.people) {
    const t = p.summary || p.story;
    const line = summaryLine(t);
    assert.ok(t.startsWith(line) && (line.endsWith('.') || line === t), `${p.id}: ${line}`);
  }
});
