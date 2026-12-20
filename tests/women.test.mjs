import { test } from 'node:test';
import assert from 'node:assert/strict';
import { womenRows, womenErrors, womenOf, lifeLabel, nameChecks, composesName } from '../js/core/women.js';
import { buildIndex } from '../js/core/query.js';
import { validate } from '../js/core/validate.js';
import { legModeRuns as legModes } from '../js/core/journey.js';
import { prophetKey, isProphetCurrent, prophetRows } from '../js/core/prophets.js';
import { loadAllFromDisk } from './helpers.mjs';

const place = (id, coord = [0, 0]) => ({ id, nameKo: id, coord });
const ev = (id, placeId, year, collection = 'ot') => ({ id, placeId, collection, year });
const mini = () => {
  const ds = {
    places: [place('a'), place('b'), place('lost', null)],
    events: [ev('e1', 'a', [-1100, -1100]), ev('e2', 'b', null), ev('e3', null, [-1000, -1000]), ev('e4', 'lost', [-1200, -1200]),
      ev('h1', 'a', [1843, 1843], 'history')],
    journeys: [], hymns: [], saints: [],
    people: [
      { id: 'w1', nameKo: '가', nameEn: 'A', collections: ['ot'], story: 's', eventIds: ['e2', 'e1', 'e3', 'e4', 'gone'] },
      { id: 'w2', nameKo: '나', nameEn: 'B', collections: ['history'], life: [1822, 1908], lifeCirca: true, story: 's', eventIds: ['h1'] },
    ],
    women: [{ personId: 'w1' }, { personId: 'w2' }, { personId: 'nobody' }],
  };
  return { ds, index: buildIndex(ds) };
};
const state = (patch = {}) => ({ collections: new Set(['ot', 'history']), yearRange: null, ...patch });

test('womenRows: file order, each with her placed events oldest first, undated last', () => {
  const { ds, index } = mini();
  const rows = womenRows(ds, index, state());
  assert.deepEqual(rows.map(r => r.woman.id), ['w1', 'w2']);
  // e3 (no place) and the unknown id drop out; e4 stays (its place exists, even off the map); undated e2 last
  assert.deepEqual(rows[0].stops.map(s => s.event.id), ['e4', 'e1', 'e2']);
  // the person, with her era as `collection`; an entry with no person drops out
  assert.equal(rows[0].woman.collection, 'ot');
  assert.equal(rows.length, 2);
});

test('womenRows: her collection must be on; era range filters by life, else by her dated events', () => {
  const { ds, index } = mini();
  assert.deepEqual(womenRows(ds, index, state({ collections: new Set(['ot']) })).map(r => r.woman.id), ['w1']);
  assert.deepEqual(womenRows(ds, index, state({ yearRange: [1900, 1950] })).map(r => r.woman.id), ['w2']);
  assert.deepEqual(womenRows(ds, index, state({ yearRange: [-1150, -1050] })).map(r => r.woman.id), ['w1']);
  assert.deepEqual(womenRows(ds, index, state({ yearRange: [-500, 0] })), []);
  assert.deepEqual(womenRows({ ...ds, women: undefined }, index, state()), []);
});

test('lifeLabel: none, exact and approximate', () => {
  assert.equal(lifeLabel({}), '');
  assert.equal(lifeLabel({ life: [1804, 1879] }), '1804–1879');
  assert.equal(lifeLabel({ life: [1822, 1908], lifeCirca: true }), '약 1822–1908');
  // a person still living (people.json: Dallin H. Oaks): an open end, never "null"
  assert.equal(lifeLabel({ life: [1932, null] }), '1932–');
});

test('womenErrors: the person it points at — her era, life, story, name refs — and nothing of hers in the group', () => {
  const person = {
    id: 'w', nameKo: '가', nameEn: 'A', collections: ['ot'], story: 's', eventIds: ['e1'], nameRefs: [{ ref: '창 1:1' }],
    url: 'https://www.churchofjesuschrist.org/study/scriptures/gs/x?lang=kor',
  };
  const ids = (p = person) => ({ collectionIds: new Set(['ot']), personById: new Map([[p.id, p]]) });
  const ok = { personId: 'w' };
  assert.deepEqual(womenErrors([ok], ids()), []);
  assert.deepEqual(womenErrors([ok], ids({ ...person, life: [1800, 1880], lifeCirca: true })), []);
  assert.deepEqual(womenErrors([ok], ids({ ...person, collections: ['zz'] })), ['unknown collection: zz in w']);
  assert.deepEqual(womenErrors([ok], ids({ ...person, story: undefined })), ['no story: w']);
  assert.deepEqual(womenErrors([ok], ids({ ...person, nameRefs: undefined })), ['no nameRefs: w']);
  assert.deepEqual(womenErrors([{ personId: 'x' }], ids()), ['unknown person: x in women']);
  assert.deepEqual(womenErrors([{ ...ok, story: 's' }], ids()), ['woman w: story belongs in data/people.json']);
  assert.deepEqual(womenErrors([ok, ok], ids()), ['duplicate woman: w']);
});

test('womenErrors: every woman says where the Church’s Korean text names her (Task 55)', () => {
  const person = {
    id: 'w', nameKo: '라모나이 왕의 왕후', nameEn: 'A', collections: ['bom'], story: 's', eventIds: ['e1'],
    nameRefs: [{ ref: '앨 19:6', terms: ['라모나이 왕'] }, { ref: '앨 19:2', terms: ['왕후'] }],
    url: 'https://www.churchofjesuschrist.org/study/scriptures/bofm/alma/19?lang=kor',
  };
  const errs = (patch) => { const p = { ...person, ...patch }; return womenErrors([{ personId: 'w' }], { collectionIds: new Set(['bom', 'history']), personById: new Map([['w', p]]) }); };
  assert.deepEqual(errs({}), []);
  assert.deepEqual(errs({ nameRefs: undefined }), ['no nameRefs: w']);
  assert.deepEqual(errs({ nameRefs: [] }), ['invalid nameRefs: w']);
  assert.deepEqual(errs({ nameRefs: [{ ref: '앨 19' }] }), ['invalid nameRef: 앨 19 in w']);
  assert.deepEqual(errs({ nameRefs: [{ ref: '앨 19:2–9' }] }), ['invalid nameRef: 앨 19:2–9 in w']);
  assert.deepEqual(errs({ nameRefs: [{ ref: '앨 19:17', terms: [] }] }), ['invalid nameRef terms: 앨 19:17 in w']);
  // the terms, in order and joined only by a space or 의/들의, must make up the whole name: the joining words count
  assert.deepEqual(errs({ nameRefs: [{ ref: '앨 19:17', terms: ['왕후', '라모나이 왕'] }] }), ['nameRef terms do not spell the name: 왕후 + 라모나이 왕 in w']);
  assert.deepEqual(errs({ nameRefs: [{ ref: '앨 19:17', terms: ['라모나이', '왕후'] }] }), ['nameRef terms do not spell the name: 라모나이 + 왕후 in w'], '왕 is not a joining word');
  assert.deepEqual(errs({ nameRefs: [{ ref: '앨 19:17', terms: ['라모나이 왕', '왕비'] }] }), ['nameRef terms do not spell the name: 라모나이 왕 + 왕비 in w']);
  // a name she is known by (an alias) may be the one spelled: 막달라 마리아 for 마리아 (막달라)
  assert.deepEqual(errs({ nameKo: '마리아', aliases: ['막달라 마리아'], nameRefs: [{ ref: '요 20:1', terms: ['막달라', '마리아'] }] }), []);
  assert.deepEqual(errs({ nameKo: '마리아', nameRefs: [{ ref: '요 20:1', terms: ['막달라', '마리아'] }] }), ['nameRef terms do not spell the name: 막달라 + 마리아 in w']);
  // with no terms the whole name must stand in the verse
  assert.deepEqual(errs({ nameRefs: [{ ref: '앨 19:17' }] }), []);
  // a woman of Church history cites a Korean Church page, not a verse; a woman of scripture a verse, not a page
  const page = 'https://www.churchofjesuschrist.org/study/history/saints-v1/16-only-a-prelude?lang=kor';
  const hist = { nameKo: '메리 엘리자베스 롤린스', collections: ['history'], nameRefs: [{ url: page }] };
  assert.deepEqual(errs(hist), []);
  assert.deepEqual(errs({ ...hist, nameRefs: [{ ref: '앨 19:2' }] }), ['invalid nameRef: 앨 19:2 in w']);
  assert.deepEqual(errs({ ...hist, nameRefs: [{ url: page.replace('kor', 'eng') }] }), [`invalid nameRef: ${page.replace('kor', 'eng')} in w`]);
  assert.deepEqual(errs({ nameRefs: [{ url: page }] }), [`invalid nameRef: ${page} in w`]);
  assert.deepEqual(nameChecks({ ...person, nameRefs: [{ ref: '앨 19:16' }] }), [{ key: '앨 19:16', ref: '앨 19:16', url: undefined, terms: ['라모나이 왕의 왕후'] }]);
  assert.deepEqual(nameChecks({ nameKo: 'x' }), []);
});

test('composesName: the terms in order, joined by a space, 의 or 들의, and nothing else', () => {
  assert.ok(composesName('청년 병사들의 어머니들', ['청년 병사', '어머니들']));
  assert.ok(composesName('라모나이 부친의 왕후', ['라모나이', '부친', '왕후']));
  assert.ok(composesName('막달라 마리아', ['막달라', '마리아']));
  assert.ok(composesName('에이비시', ['에이비시']));
  assert.ok(!composesName('청년 병사들의 어머니들', ['청년 병사', '어머니']));
  assert.ok(!composesName('라모나이 왕의 왕후', ['라모나이', '왕후']));
  assert.ok(!composesName('수넴 여인', ['여인', '수넴']));
  assert.ok(!composesName('수넴의 귀한 여인', ['수넴', '여인']));
});

test('on disk: the women of scripture and Church history, all valid, scripture first', () => {
  const ds = loadAllFromDisk('.');
  assert.deepEqual(validate(ds), []);
  const women = womenOf(ds);
  const names = women.map(w => w.nameKo);
  assert.ok(women.some(w => w.id === 'mary-magdalene'), 'Mary Magdalene, under her person');
  for (const n of ['드보라', '에스더', '한나', '마리아', '리브가', '라헬',
    '에머 스미스', '루시 맥 스미스', '엘리자 알 스노우', '메리 필딩 스미스', '제인 매닝 제임스']) assert.ok(names.includes(n), n);
  // the box lists women in file order: era by era (구약, 신약, 몰몬경, 교회 역사), each era together
  const eras = ['ot', 'nt', 'bom', 'history'];
  const seq = women.map(w => eras.indexOf(w.collection));
  assert.ok(seq.every(i => i >= 0), 'every woman in an era');
  assert.ok(seq.every((i, k) => k === 0 || seq[k - 1] <= i), 'grouped in era order');
  // Book of Mormon women (Task 55), named as the Korean Book of Mormon names them
  for (const n of ['새라이아', '에이비시', '라모나이 왕의 왕후', '라모나이 부친의 왕후', '이스마엘의 딸들', '청년 병사들의 어머니들']) {
    assert.equal(women.find(w => w.nameKo === n)?.collection, 'bom', n);
  }
  for (const w of women.filter(x => x.collection === 'bom')) {
    for (const id of w.eventIds) assert.equal(ds.events.find(e => e.id === id).collection, 'bom', `${w.id}: ${id}`);
  }
  // the Relief Society organization is reused, not duplicated
  const rs = ds.events.filter(e => /상호부조회 조직/.test(e.title));
  assert.deepEqual(rs.map(e => e.id), ['dc-relief-society-organized']);
  for (const id of ['emma-smith', 'eliza-r-snow']) {
    assert.ok(women.find(w => w.id === id).eventIds.includes('dc-relief-society-organized'), id);
  }
});

test('on disk: Jane Manning James 1843 — Wilton, canal to Buffalo, then on foot by Peoria to Nauvoo', () => {
  const ds = loadAllFromDisk('.');
  const j = ds.journeys.find(x => x.id === 'jmj-journey-1843');
  assert.deepEqual(j.stops.map(s => s.placeId), ['wilton-ct', 'buffalo-ny', 'peoria-il', 'nauvoo-il']);
  assert.ok(legModes(j.stops[0]).includes('river'), 'the canal leg is by boat');
  assert.deepEqual(legModes(j.stops[1]), ['land']);
  assert.deepEqual(legModes(j.stops[2]), ['land']);
  for (const s of j.stops) assert.ok(ds.events.find(e => e.id === s.eventId), s.eventId);
  // Buffalo carries both Lucy Mack Smith's 1831 ice and the Mannings' 1843 refusal
  assert.deepEqual(ds.events.filter(e => e.placeId === 'buffalo-ny').map(e => e.id).sort(), ['jmj-buffalo-1843', 'lms-buffalo-1831']);
});

test('on disk: Rachel joins Jacob’s journey between Bethel and Hebron', () => {
  const ds = loadAllFromDisk('.');
  const j = ds.journeys.find(x => x.id === 'ot-jacob');
  const i = j.stops.findIndex(s => s.eventId === 'rachel-bethlehem');
  assert.equal(j.stops[i - 1].eventId, 'jacob-bethel-return');
  assert.equal(j.stops[i + 1].placeId, 'hebron');
});

// Every head and chip in 후기의 선지자 and 여성들의 이야기 that sits on `placeId`, as {key, placeId} (keys as browse.js builds them).
function targetsOn(ds, placeId) {
  const index = buildIndex(ds);
  const state = { collections: new Set(ds.collections.map(c => c.id)), yearRange: null };
  const out = [];
  for (const { prophet: p, birthPlace, stops } of prophetRows(ds, index, state)) {
    if (birthPlace) out.push({ key: prophetKey(p.id), placeId: birthPlace.id });
    for (const { event, place } of stops) out.push({ key: prophetKey(p.id, event.id), placeId: place.id });
  }
  for (const { woman: w, stops } of womenRows(ds, index, state)) {
    if (stops[0]) out.push({ key: prophetKey(`woman:${w.id}`), placeId: stops[0].place.id });
    for (const { event, place } of stops) out.push({ key: prophetKey(`woman:${w.id}`, event.id), placeId: place.id });
  }
  return out.filter(t => t.placeId === placeId);
}

test('on disk: a click in 여성들의 이야기 marks only that row — Mary Fielding at Kirtland, Rachel at Bethlehem', () => {
  const ds = loadAllFromDisk('.');
  const women = womenOf(ds);
  for (const [placeId, key] of [
    ['kirtland-oh', prophetKey('woman:mary-fielding-smith', 'mfs-kirtland-marriage')],
    ['bethlehem', prophetKey('woman:rachel', 'rachel-bethlehem')],
    ['haran', prophetKey('woman:rachel')],
  ]) {
    const targets = targetsOn(ds, placeId);
    assert.ok(targets.length > 2, `${placeId} is shared by several rows`);
    const pick = { key, placeId };
    const current = targets.filter(t => isProphetCurrent(pick, t.key, t.placeId, placeId));
    assert.deepEqual(current.map(t => t.key), [key], placeId);
  }
  // no two women share a row key
  const keys = women.flatMap(w => [prophetKey(`woman:${w.id}`), ...w.eventIds.map(e => prophetKey(`woman:${w.id}`, e))]);
  assert.equal(new Set(keys).size, keys.length);
});
