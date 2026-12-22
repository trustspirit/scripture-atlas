// F3 data/people.json: key people of the four collections, each tagged to the events that are about them.
// The tags were made by name match and then checked one by one against the event text (see
// scripts/people-candidates.mjs); these tests keep the file well formed and its ids resolving.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from './helpers.mjs';
import { namesIn } from '../js/core/kings.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const people = JSON.parse(readFileSync(new URL('../data/people.json', import.meta.url), 'utf8'));
const ds = loadAllFromDisk(root);
const events = new Map(ds.events.map(e => [e.id, e]));
const journeys = new Map(ds.journeys.map(j => [j.id, j]));
const COLLECTIONS = ['ot', 'nt', 'bom', 'history'];
const display = (p) => p.qualifierKo ? `${p.nameKo} (${p.qualifierKo})` : p.nameKo;

/** Encyclopedia entries a person may cite beside the Church's pages: 김호직 was a scholar and a vice-minister. */
const ENCYCLOPEDIAS = { 'kim-ho-jik': ['https://encykorea.aks.ac.kr/Article/E0011073', 'https://busan.grandculture.net/Contents/Contents?contents_id=GC04201803&dataType=01'] };

test('people: shape of every entry', () => {
  assert.ok(people.length >= 100 && people.length <= 200, `count ${people.length}`);
  for (const p of people) {
    assert.match(p.id, /^[a-z0-9-]+$/, p.id);
    for (const k of ['nameKo', 'nameEn']) assert.ok(typeof p[k] === 'string' && p[k].trim(), `${p.id}.${k}`);
    // a one-line summary (the list), a longer story (a woman of 여성들의 이야기), or both
    assert.ok([p.summary, p.story].some(t => typeof t === 'string' && t.trim()), `${p.id}: summary or story`);
    assert.ok(p.qualifierKo === undefined || (typeof p.qualifierKo === 'string' && p.qualifierKo.trim()), `${p.id}.qualifierKo`);
    assert.ok(Array.isArray(p.collections) && p.collections.length, `${p.id}.collections`);
    for (const c of p.collections) assert.ok(COLLECTIONS.includes(c), `${p.id}: collection ${c}`);
    assert.ok(Array.isArray(p.aliases), `${p.id}.aliases`);
    assert.ok(Array.isArray(p.eventIds) && p.eventIds.length, `${p.id}: no eventIds`);
    // Church pages (in Korean where there is one: the Bible Dictionary is English only) and the Church Historian's Press
    // (the Church's Korean sites too; a well-known national figure may also cite Korea's encyclopedias, owner 2026-12-22)
    for (const s of p.sources || []) if (!/^https:\/\/(news-)?kr\.churchofjesuschrist\.org\/.+/.test(s.url) && !(ENCYCLOPEDIAS[p.id] || []).includes(s.url)) assert.match(s.url, /^https:\/\/www\.(churchofjesuschrist\.org\/.+lang=(kor|eng)|churchhistorianspress\.org\/)|^https:\/\/www\.josephsmithpapers\.org\/person\/[a-z0-9-]+$|^https:\/\/kr\.churchofjesuschrist\.org\/bc\/content\/.+\.pdf$/, `${p.id} source`);
  }
});

test('people: life is [birth, death|null] in years AD, lifeCirca only with it; no event begins after death', () => {
  for (const p of people) {
    if (p.life === undefined) { assert.equal(p.lifeCirca, undefined, `${p.id}: lifeCirca without life`); continue; }
    const [b, d] = p.life;
    assert.ok(p.life.length === 2 && Number.isInteger(b) && b > 0 && (d === null || (Number.isInteger(d) && d >= b)), `${p.id}.life`);
    assert.ok(p.lifeCirca === undefined || p.lifeCirca === true, `${p.id}.lifeCirca`);
    if (d === null) continue;
    for (const id of p.eventIds) {
      const e = events.get(id);
      if (e && e.year) assert.ok(e.year[0] <= d, `${p.id}: ${id} begins ${e.year[0]}, after death ${d}`);
    }
  }
});

test('people: ids and display names are unique', () => {
  const ids = people.map(p => p.id);
  assert.equal(new Set(ids).size, ids.length);
  const names = people.map(display);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
});

test('people: every eventId and journeyId resolves, no repeats, events within the person\'s collections', () => {
  for (const p of people) {
    assert.equal(new Set(p.eventIds).size, p.eventIds.length, `${p.id}: repeated eventId`);
    for (const id of p.eventIds) {
      assert.ok(events.has(id), `${p.id}: unknown event ${id}`);
      assert.ok(p.collections.includes(events.get(id).collection), `${p.id}: ${id} is ${events.get(id).collection}`);
    }
    for (const id of p.journeyIds || []) {
      assert.ok(journeys.has(id), `${p.id}: unknown journey ${id}`);
      assert.ok(p.collections.includes(journeys.get(id).collection), `${p.id}: journey ${id}`);
    }
  }
});

test('people: an alias belongs to one person; a bare name two people share is a sharedAlias, never an alias', () => {
  const owner = new Map();
  const shared = new Set(people.flatMap(p => p.sharedAliases || []));
  for (const p of people) {
    for (const a of [p.nameKo, ...p.aliases]) {
      if (shared.has(a)) {
        assert.ok((p.sharedAliases || []).includes(a), `${p.id}: ${a} is shared by others — list it in sharedAliases`);
        continue;
      }
      assert.ok(!owner.has(a) || owner.get(a) === p.id, `alias ${a}: ${owner.get(a)} and ${p.id}`);
      owner.set(a, p.id);
    }
  }
  // a shared name used by two or more people must be told apart by a qualifier on all but at most one of them
  for (const a of shared) {
    const users = people.filter(p => (p.sharedAliases || []).includes(a));
    if (users.length > 1) assert.ok(users.filter(p => !p.qualifierKo).length <= 1, `${a}: ${users.map(p => p.id)}`);
  }
});

// Tagged events whose title and text do not name the person. Each was checked by hand; most come from the
// already verified eventIds of data/women.json and data/prophets.json.
const UNNAMED = {
  ruth: ['elimelech-to-moab'], // Ruth's story begins with Naomi's family leaving for Moab, where she marries in (Ruth 1:1–4); women.json
  'mary-mother-of-jesus': [
    'return-to-nazareth', // "요셉의 가족" — Mary returns with Joseph and the child (Matt 2:21–23); women.json
    'jesus-temple-age-twelve', // "부모" — Mary is the mother who finds him (Luke 2:48); women.json
    'water-into-wine', // the text names only Christ; Mary is there and speaks (John 2:1–5); women.json
    'crucifixion', // Mary stands by the cross (John 19:25); women.json
    'jesus-returns-nazareth-twelve', // "부모" — he goes down to Nazareth with them (Luke 2:51)
  ],
  'jesus-christ': ['return-to-nazareth'], // "아기" / "그" — Matthew 2:19–23 does not use his name
  'joseph-husband-of-mary': [
    'jesus-temple-age-twelve', // "부모" — Joseph is the father who seeks him (Luke 2:48)
    'jesus-returns-nazareth-twelve', // "부모" (Luke 2:51)
  ],
  'mary-magdalene': ['crucifixion'], // she stands by the cross (John 19:25); women.json
  sariah: ['lehi-jerusalem'], // the family leaving Jerusalem includes Sariah (1 Ne 2:4–5); women.json
  'joseph-smith': [
    'dc-kirtland-temple-dedication', // "선지자" — Joseph offered the dedicatory prayer (D&C 109 heading); prophets.json
    'dc-nauvoo', // Joseph led the founding of Nauvoo and received D&C 124 there; prophets.json
  ],
  'lucy-mack-smith': ['js-birth-sharon'], // her son's birth; she is the mother; women.json
  'eliza-r-snow': ['dc-relief-society-organized'], // she was the first secretary of the Relief Society; women.json
  // people who were only in data/women.json or data/prophets.json until 2026-12-20, tags verified there
  miriam: ['moses-in-the-nile'], // "그의 누이" (Ex 2:4)
  samaritan: ['samaritan-woman'], // the woman at the well (John 4)
  'mary-of-bethany': ['mary-and-martha', 'lazarus-raised', 'anointing-at-bethany'], // named 마리아 only (Luke 10; John 11–12)
  'ishmael-daughters': ['lehi-sons-ishmael', 'lehi-nahom', 'bom-lehi-storm-at-sea'], // "이스마엘의 가족" (1 Ne 7; 16; 18)
  'lamoni-queen': ['bom-lamoni-converted'], // "왕후" (Alma 18–19)
  'lamoni-father-queen': ['bom-lamoni-father-converted'], // "왕후" (Alma 22)
  'stripling-mothers': ['bom-weapons-buried', 'bom-city-of-antiparah', 'bom-city-of-cumeni'], // "그들의 어머니" (Alma 56–57)
  'spencer-w-kimball': ['swk-thatcher-youth'], // "스펜서" in the text
  'mary-fielding-smith': ['mfs-canada-conversion', 'mfs-kirtland-marriage'], // "메리 필딩" in the text
  'jane-manning-james': ['jmj-wilton-1843', 'jmj-buffalo-1843', 'jmj-peoria-1843', 'jmj-nauvoo-1843'], // "제인 매닝" in the text
};

test('people: every tagged event names the person (title or text), but for the listed exceptions', () => {
  const people_ = new Map(people.map(p => [p.id, p]));
  for (const [id, evs] of Object.entries(UNNAMED)) {
    assert.ok(people_.has(id), `allow-list: unknown person ${id}`);
    for (const e of evs) assert.ok(people_.get(id).eventIds.includes(e), `allow-list: ${id} is not tagged with ${e}`);
  }
  for (const p of people) {
    const words = [p.nameKo, ...p.aliases, ...(p.sharedAliases || [])];
    const allowed = new Set(UNNAMED[p.id] || []);
    for (const id of p.eventIds) {
      const e = events.get(id);
      const named = words.some(w => namesIn(`${e.title} ${e.text || ''}`, w));
      if (allowed.has(id)) assert.ok(!named, `${p.id}: ${id} names the person — drop it from the allow-list`);
      else assert.ok(named, `${p.id}: ${id} does not name ${display(p)}`);
    }
  }
});

test('people: events about a person are linked to them (audit 2026-12-20)', () => {
  const byId = new Map(people.map(p => [p.id, p]));
  for (const [pid, eid] of [['joshua', 'joshua-death'], ['captain-moroni', 'bom-city-of-moroni']]) {
    assert.ok(byId.get(pid).eventIds.includes(eid), `${pid} ← ${eid}`);
  }
});
