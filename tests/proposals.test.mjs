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

test('a proposal may carry no coordinates or geometry (key whitelist)', () => {
  for (const k of ['coord', 'coords', 'lat', 'lng', 'lon', 'geometry', 'geo']) {
    const p = place();
    p.proposals[0][k] = [1, 1];
    assert.ok(proposalErrors(p).includes('proposal with extra keys: z#0'), k);
  }
});

test('every block (the place, each feature) needs two models of its own', () => {
  const p = place({ proposals: [
    { model: '가 모델', locationKo: '1', sources: [byu] },
    { model: '나 모델', feature: '작은 지협', locationKo: '2', sources: [byu] },
    { model: '다 모델', feature: '작은 지협', locationKo: '3', sources: [other] },
  ] });
  assert.deepEqual(proposalErrors(p), ['proposals need two models: z']);
  p.proposals.shift();
  assert.deepEqual(proposalErrors(p), []);
  p.proposals[1].model = '나 모델';
  assert.deepEqual(proposalErrors(p), ['proposals need two models: z (작은 지협)']);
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

// A minimal DOM, enough for js/ui/dom.js el() (textContent only), to render the card section in node.
function fakeDocument() {
  class Node {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.className = ''; this._text = ''; this.style = { setProperty() {} }; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener() {}
    append(...c) { this.children.push(...c.filter(Boolean)); }
    set textContent(v) { this._text = String(v); this.children = []; }
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
    get dataset() { return Object.fromEntries(Object.entries(this.attrs).filter(([k]) => k.startsWith('data-')).map(([k, v]) => [k.slice(5), v])); }
    all(pred, out = []) { for (const c of this.children) { if (pred(c)) out.push(c); c.all(pred, out); } return out; }
    byClass(cls) { return this.all(n => n.className.split(' ').includes(cls)); }
  }
  return { createElement: tag => new Node(tag) };
}

test('render: the section opens with the Church statement and frame, then text rows; null without proposals', async () => {
  globalThis.document = fakeDocument();
  globalThis.window = globalThis.window || { matchMedia: () => ({ matches: false }), innerWidth: 1440, addEventListener() {} };
  const { proposalsSection } = await import('../js/ui/detail.js');
  assert.equal(proposalsSection({ id: 'x' }), null);
  const sec = proposalsSection(place({ proposalsNote: '메모' }));
  assert.equal(sec.attrs['data-nav'], '학자 제안');
  assert.equal(sec.attrs['data-count'], '2');
  const order = sec.children.map(c => c.className || c.tagName);
  assert.deepEqual(order.slice(0, 4), ['sec-label', 'pc-props__church', 'pc-props__frame', 'pc-props__frame']);
  assert.ok(sec.children[1].textContent.includes(CHURCH_GEOGRAPHY.quote));
  assert.equal(sec.children[1].byClass('pc-props__cite')[0].attrs.href, CHURCH_GEOGRAPHY.url);
  assert.equal(sec.children[3].textContent, '메모');
  // rows: 가나다 order, model → location → source link
  assert.deepEqual(sec.byClass('pc-prop__model').map(n => n.textContent), ['메소아메리카 제한 모델', '하트랜드 모델']);
  assert.deepEqual(sec.byClass('pc-prop__loc').map(n => n.textContent), ['→ 나', '→ 가']);
  assert.deepEqual(sec.all(n => n.tagName === 'A' && n.className === 'link' && n.attrs.href !== CHURCH_GEOGRAPHY.url).map(a => a.attrs.href), [byu.url, other.url]);
  delete globalThis.document;
});
