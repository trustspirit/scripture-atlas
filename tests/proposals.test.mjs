import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proposalErrors, proposalGroups, proposalSourcePrefix, CHURCH_GEOGRAPHY } from '../js/core/proposals.js';
import { validate } from '../js/core/validate.js';
import { loadAllFromDisk } from './helpers.mjs';

const byu = { label: 'BYU · A', url: 'https://rsc.byu.edu/x' };
const other = { label: '기타 · B', url: 'https://example.org/y' };
const place = (o = {}) => ({
  id: 'z', nameKo: '제이라헤믈라', nameEn: 'Zarahemla', kind: 'city', coord: null, certainty: 'unknown',
  summary: '', background: '', sources: [byu],
  proposals: [
    { model: '하트랜드 모델', locationKo: '가', sources: [other] },
    { model: '메소아메리카 제한 모델', by: '갑', locationKo: '나', sources: [byu] },
  ],
  ...o,
});

test('valid proposals pass', () => assert.deepEqual(proposalErrors(place()), []));
test('no proposals is fine', () => assert.deepEqual(proposalErrors(place({ proposals: undefined })), []));

test('proposals never on a mapped place', () => {
  const errs = proposalErrors(place({ coord: [1, 1], certainty: 'probable' }));
  assert.ok(errs.includes('proposals on a mapped place: z'));
});

test('a proposal may not carry coordinates', () => {
  const p = place();
  p.proposals[0].coord = [1, 1];
  assert.ok(proposalErrors(p).includes('proposal with coordinates: z#0'));
});

test('one model alone is not enough', () => {
  const p = place();
  p.proposals[0].model = p.proposals[1].model;
  assert.ok(proposalErrors(p).includes('proposals need two models: z'));
});

test('sources need the publisher prefix and no Church host', () => {
  const bad = (s) => proposalErrors(place({ proposals: [{ model: 'a', locationKo: 'x', sources: [s] }, { model: 'b', locationKo: 'y', sources: [byu] }] }));
  assert.ok(bad({ label: 'A', url: 'https://rsc.byu.edu/x' }).includes('invalid proposal: z#0'));
  assert.ok(bad({ label: 'BYU · B', url: 'https://example.org/y' }).includes('invalid proposal: z#0'));
  assert.ok(bad({ label: '교회 · C', url: 'https://www.churchofjesuschrist.org/x' }).includes('invalid proposal: z#0'));
  assert.ok(bad({ label: '기타 · D', url: 'http://example.org/y' }).includes('invalid proposal: z#0'));
  assert.equal(proposalSourcePrefix('https://byustudies.byu.edu/a'), 'BYU · ');
  assert.equal(proposalSourcePrefix('https://example.org'), '기타 · ');
});

test('proposalsNote needs proposals', () => {
  assert.ok(proposalErrors(place({ proposals: undefined, proposalsNote: 'n' })).includes('invalid proposalsNote: z'));
  assert.ok(proposalErrors(place({ proposalsNote: '' })).includes('invalid proposalsNote: z'));
});

test('validate() reports proposal errors', () => {
  const ds = { collections: [], places: [place({ proposals: [] })], events: [], journeys: [], hymns: [], saints: [] };
  assert.ok(validate(ds).includes('invalid proposals: z'));
});

test('groups: the place first, then features; models in 가나다 order, data order within a model', () => {
  const g = proposalGroups({ proposals: [
    { model: '하트랜드 모델', feature: '작은 지협', locationKo: '1', sources: [] },
    { model: '하트랜드 모델', locationKo: '2', sources: [] },
    { model: '메소아메리카 제한 모델', locationKo: '3', sources: [] },
    { model: '메소아메리카 제한 모델', locationKo: '4', sources: [] },
    { model: '개별 제안', feature: '작은 지협', locationKo: '5', sources: [] },
  ] });
  assert.deepEqual(g.map(x => x.feature), [null, '작은 지협']);
  assert.deepEqual(g[0].rows.map(r => r.locationKo), ['3', '4', '2']);
  assert.deepEqual(g[1].rows.map(r => r.locationKo), ['5', '1']);
  assert.deepEqual(proposalGroups({}), []);
});

test('the Church statement links the Korean Gospel Topics page', () => {
  assert.match(CHURCH_GEOGRAPHY.url, /gospel-topics\/book-of-mormon-geography\?lang=kor$/);
  assert.match(CHURCH_GEOGRAPHY.quote, /어떠한 입장도 취하지 않는다/);
});

test('data: key BoM places carry proposals from two or more models, text only', () => {
  const ds = loadAllFromDisk(new URL('..', import.meta.url).pathname);
  const byId = new Map(ds.places.map(p => [p.id, p]));
  for (const id of ['zarahemla', 'river-sidon', 'land-of-nephi', 'land-of-bountiful', 'cumorah-bom']) {
    const p = byId.get(id);
    assert.ok(p && Array.isArray(p.proposals), id);
    assert.equal(p.coord, null, id);
    assert.ok(new Set(p.proposals.map(x => x.model)).size >= 2, id);
    assert.deepEqual(proposalErrors(p), [], id);
  }
  // only Book of Mormon places (no coordinates) ever have proposals
  for (const p of ds.places.filter(x => x.proposals)) assert.equal(p.coord, null, p.id);
});
