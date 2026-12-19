// People live once, in data/people.json; 후기의 선지자 (data/prophets.json) and 여성들의 이야기 (data/women.json) are
// groups that point at a person and hold only what belongs to the group. Old ids (prophet-…, woman-…) still open
// the person through MERGED_IDS.person.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from './helpers.mjs';
import { MERGED_IDS, parseHash } from '../js/core/hash.js';
import { peopleRows, firstEventYear, summaryLine } from '../js/core/people.js';
import { buildIndex } from '../js/core/query.js';

const ds = loadAllFromDisk(fileURLToPath(new URL('..', import.meta.url)));
const index = buildIndex(ds);
const byId = new Map(ds.people.map(p => [p.id, p]));

test('people: one entry per person, 119 of them', () => {
  assert.equal(ds.people.length, 119);
  assert.equal(byId.size, 119);
});

test('prophets.json: every entry points at a person and holds only group fields', () => {
  const allowed = new Set(['personId', 'n', 'presidency', 'birthPlaceId', 'birthLabel']);
  assert.equal(ds.prophets.length, 18);
  for (const g of ds.prophets) {
    assert.ok(byId.has(g.personId), g.personId);
    for (const k of Object.keys(g)) assert.ok(allowed.has(k), `${g.personId}: ${k} belongs to the person`);
  }
  assert.equal(new Set(ds.prophets.map(g => g.personId)).size, 18);
});

test('women.json: every entry points at a person and holds nothing else', () => {
  assert.equal(ds.women.length, 40);
  for (const g of ds.women) {
    assert.ok(byId.has(g.personId), g.personId);
    assert.deepEqual(Object.keys(g), ['personId']);
  }
  assert.equal(new Set(ds.women.map(g => g.personId)).size, 40);
});

test('people moved from the groups keep their events, life and text', () => {
  const mckay = byId.get('david-o-mckay');
  assert.deepEqual(mckay.eventIds, ['dom-birth-huntsville', 'dc-mckay-scotland-1897', 'dom-swiss-temple']);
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

test('the 인물 tab lists every person once', () => {
  const order = ds.collections.map(c => c.id);
  const rows = peopleRows(ds.people, new Set(order), order, (p) => firstEventYear(p, index));
  assert.equal(rows.reduce((n, g) => n + g.items.length, 0), 119);
});

test('summaryLine: the first sentence, cut only at a full stop', () => {
  assert.equal(summaryLine('교회를 박해하다 회심한 사도. 그는 전도했다.'), '교회를 박해하다 회심한 사도.');
  assert.equal(summaryLine('아닥사스다 왕의 술 맡은 관원'), '아닥사스다 왕의 술 맡은 관원');
  assert.equal(summaryLine(undefined), '');
});
