import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../js/core/validate.js';

const src = [{ label: 's', url: 'https://example.com' }];
const place = (o = {}) => ({
  id: 'p1', nameKo: '가', nameEn: 'A', coord: [35, 31], certainty: 'known',
  summary: '', background: '', photos: [], links: [], sources: src, ...o,
});
const event = (o = {}) => ({
  id: 'e1', placeId: 'p1', collection: 'nt', year: [-5, -5], title: 't', text: '', refs: ['Luke 2'], sources: src, ...o,
});
const ds = (o = {}) => ({
  collections: [{ id: 'nt', nameKo: '신약', color: '#1F5FBF' }],
  places: [place()], events: [event()], journeys: [], hymns: [], saints: [], ...o,
});
const has = (errs, s) => errs.some(e => e.includes(s));

test('valid dataset passes', () => assert.deepEqual(validate(ds()), []));

test('duplicate id', () => {
  const errs = validate(ds({ places: [place(), place()] }));
  assert.ok(has(errs, 'duplicate id: p1'));
});

test('event unknown place', () => {
  const errs = validate(ds({ events: [event({ placeId: 'x' })] }));
  assert.ok(has(errs, 'unknown place: x in event e1'));
});

test('coord out of range', () => {
  assert.ok(validate(ds({ places: [place({ coord: [200, 10] })] })).length > 0);
  assert.ok(validate(ds({ places: [place({ coord: [10, 95] })] })).length > 0);
});

test('unknown certainty with coord', () => {
  assert.ok(validate(ds({ places: [place({ certainty: 'unknown' })] })).length > 0);
  assert.deepEqual(validate(ds({ places: [place({ certainty: 'unknown', coord: null })] })), []);
});

test('no sources', () => {
  const errs = validate(ds({ places: [place({ sources: [] })] }));
  assert.ok(has(errs, 'no sources: p1'));
});

test('year zero', () => {
  assert.ok(validate(ds({ events: [event({ year: [0, 1] })] })).length > 0);
});

test('unknown collection', () => {
  assert.ok(validate(ds({ events: [event({ collection: 'zzz' })] })).length > 0);
});

test('journey stop place integrity', () => {
  const j = { id: 'j1', collection: 'nt', title: 't', year: [30, 31], summary: '', certainty: 'known', stops: [{ placeId: 'nope', note: '' }], sources: src };
  assert.ok(has(validate(ds({ journeys: [j] })), 'unknown place: nope in journey j1'));
});

test('hymn place integrity', () => {
  const h = { id: 'h1', titleKo: '', titleEn: '', numbers: {}, author: '', places: [{ placeId: 'nope', kind: 'written', note: '' }], story: '', sources: src };
  assert.ok(has(validate(ds({ hymns: [h] })), 'unknown place: nope in hymn h1'));
});

test('saints place integrity', () => {
  const c = { id: 'saints-1-01', volume: 1, chapter: 1, titleKo: '', year: [1805, 1805], placeIds: ['nope'], summary: '', url: 'https://x', sources: src };
  assert.ok(has(validate(ds({ saints: [c] })), 'unknown place: nope in saints saints-1-01'));
});
