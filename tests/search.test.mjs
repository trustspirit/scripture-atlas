import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex } from '../js/core/query.js';
import { searchResults, stepActive, TYPE_KO } from '../js/core/search.js';

const place = (id, nameKo, extra = {}) => ({ id, nameKo, nameEn: id, coord: [1, 1], ...extra });
const ds = {
  places: [place('jerusalem', '예루살렘', { modern: { nameKo: '예루살렘 구시가', country: '이스라엘' } }), place('rome', '로마'), place('lonely', '예루 외딴 곳')],
  events: [
    { id: 'e1', placeId: 'jerusalem', collection: 'nt', year: [49, 49], title: '예루살렘 회의', refs: ['행 15:1–29'] },
    { id: 'e2', placeId: 'rome', collection: 'nt', year: [60, 62], title: '로마에서 2년', refs: ['행 28:16–31'] },
  ],
  journeys: [
    { id: 'j1', collection: 'nt', year: [33, 33], title: '예루살렘으로의 마지막 여정', stops: [{ placeId: 'jerusalem' }] },
    { id: 'j2', collection: 'ot', year: [-445, -444], title: '느헤미야의 예루살렘 귀환', stops: [{ placeId: 'jerusalem' }, { placeId: 'rome' }] },
  ],
  saints: [{ id: 's1', volume: 4, chapter: 15, titleKo: '영원한 성약', year: [1840, 1841], placeIds: ['jerusalem'] }],
  hymns: [{ id: 'h1', titleKo: '예루살렘 찬가', titleEn: 'Jerusalem', numbers: { ko: 16 }, places: [{ placeId: 'jerusalem', kind: 'setting' }] }],
};
const all = new Set(['ot', 'nt', 'bom', 'dc', 'pgp', 'saints', 'hymns']);
const st = (o = {}) => ({ collections: all, yearRange: null, query: '', ...o });

test('results across types, places first, prefix matches first within a type', () => {
  const r = searchResults(buildIndex(ds), ds, st({ query: '예루' }));
  assert.deepEqual(r.map(x => `${x.type}:${x.id}`), ['place:jerusalem', 'journey:j1', 'journey:j2', 'event:e1', 'hymn:h1']);
  assert.equal(r[0].meta, 'jerusalem · 오늘날 예루살렘 구시가');
  assert.equal(r[1].meta, 'AD 33년 · 1곳');
  assert.equal(r[3].placeId, 'jerusalem');
  assert.equal(r[3].meta, '행 15:1–29 · 예루살렘');
});

test('places without anything to show and filtered collections stay out', () => {
  const idx = buildIndex(ds);
  assert.ok(!searchResults(idx, ds, st({ query: '외딴' })).length); // 'lonely' has no events
  const r = searchResults(idx, ds, st({ query: '예루', collections: new Set(['ot']) }));
  assert.deepEqual(r.map(x => x.id), ['jerusalem', 'j2']);
  assert.deepEqual(searchResults(idx, ds, st({ query: '예루', yearRange: [40, 50] })).map(x => x.id), ['jerusalem', 'e1', 'h1']);
});

test('scripture references, 「성도들」 chapter numbers and hymn numbers', () => {
  const idx = buildIndex(ds);
  assert.deepEqual(searchResults(idx, ds, st({ query: '행 28' })).map(x => x.id), ['e2']);
  assert.deepEqual(searchResults(idx, ds, st({ query: '4권 15장' })).map(x => [x.type, x.placeId]), [['saints', 'jerusalem']]);
  assert.deepEqual(searchResults(idx, ds, st({ query: '16장' })).map(x => x.id), ['h1']);
  assert.deepEqual(searchResults(idx, ds, st({ query: '  ' })), []);
  assert.equal(searchResults(idx, ds, st({ query: '예루' }), { limit: 2 }).length, 2);
});

test('arrow keys wrap through the list', () => {
  assert.equal(stepActive(-1, 1, 3), 0);
  assert.equal(stepActive(-1, -1, 3), 2);
  assert.equal(stepActive(2, 1, 3), 0);
  assert.equal(stepActive(0, -1, 3), 2);
  assert.equal(stepActive(1, 1, 0), -1);
  assert.equal(TYPE_KO.saints, '「성도들」');
});

test('chapters and hymns carry their 복음 자료실 link (for results tied to no place)', async () => {
  const { searchResults } = await import('../js/core/search.js');
  const { loadAllFromDisk } = await import('./helpers.mjs');
  const { buildIndex, withContent } = await import('../js/core/query.js');
  const ds = withContent(loadAllFromDisk('.'));
  const index = buildIndex(ds);
  const state = { query: '성도들아', collections: new Set(ds.collections.map(c => c.id)), yearRange: null };
  const hymn = searchResults(index, ds, state).find(r => r.type === 'hymn');
  assert.ok(hymn && /churchofjesuschrist\.org/.test(hymn.url));
});
