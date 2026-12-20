// Task 65 review M2/M4 at the render level: the temple card drawn by js/ui/temple.js renderTempleCard (on the
// small DOM of tests/fakedom.mjs) from data/temples.json — where its photo sits (desktop: under the name;
// phones: after the table), its own caption when the drawer held a place card's figure of the same file, and a
// Church photo that will not load: the next smaller width, then the whole figure gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { installFakeDom } from './fakedom.mjs';
import { loadAllFromDisk } from './helpers.mjs';

installFakeDom();
const { buildIndex } = await import('../js/core/query.js');
const { createStore, initialState } = await import('../js/ui/state.js');
const { renderTempleCard } = await import('../js/ui/temple.js');
const { renderDetail } = await import('../js/ui/detail.js');

const doc = JSON.parse(readFileSync(new URL('../data/temples.json', import.meta.url), 'utf8'));
const ds = loadAllFromDisk(fileURLToPath(new URL('..', import.meta.url)));
const index = buildIndex(ds);
const temple = (id) => doc.temples.find(t => t.id === id);
const setMobile = (on) => { window.matchMedia = () => ({ matches: on, addEventListener() {}, removeEventListener() {} }); };

function draw(id, root = document.createElement('div')) {
  renderTempleCard(root, { temple: temple(id), doc: { status: 'ready', data: doc }, store: createStore(initialState(ds)), retry() {} });
  return root;
}
/** The card's parts in order, as class names (the figure as 'photo'). */
const order = (root) => root.querySelector('.tc').children.map(c => (c.classList.contains('pc-photo') ? 'photo' : c.className.split(' ')[0]));

test('temple card: the photo under the name on a desktop, after the table on a phone', () => {
  setMobile(false);
  const d = order(draw('st-george-utah'));
  assert.ok(d.indexOf('photo') === d.indexOf('pc-head') + 1 && d.indexOf('photo') < d.indexOf('pc-facts'), d.join(' '));
  setMobile(true);
  const m = order(draw('st-george-utah'));
  assert.equal(m.indexOf('photo'), m.indexOf('pc-facts') + 1, m.join(' '));
  setMobile(false);
});

test('temple card: its own caption and credit, not the place card figure of the same file (review M2)', () => {
  const root = document.createElement('div');
  renderDetail(root, 'idaho-falls-temple', ds, index, createStore(initialState(ds)), { detail: { status: 'ready' } });
  const placeFig = root.querySelector('.pc-photo');
  assert.ok(placeFig, 'the place card has its photo');
  draw('idaho-falls-idaho', root);
  const fig = root.querySelector('.pc-photo');
  assert.notEqual(fig, placeFig);
  assert.equal(fig.querySelector('.ph__caption').textContent, temple('idaho-falls-idaho').nameKo);
  // the same temple drawn again keeps its figure (no second fade)
  draw('idaho-falls-idaho', root);
  assert.equal(root.querySelector('.pc-photo'), fig);
});

test('temple card: a Church photo tries a smaller width, then hides the figure whole (review M1)', () => {
  window.devicePixelRatio = 2; // a 2x screen: the 1280 bucket, which the host refuses for Seoul (1033 px wide)
  const root = draw('seoul-korea');
  window.devicePixelRatio = 1;
  const fig = root.querySelector('.pc-photo');
  const img = fig.querySelector('img');
  assert.equal(img.getAttribute('crossorigin'), null, 'no CORS on the Church host');
  assert.match(fig.querySelector('.ph__credit').textContent, /사진 © Intellectual Reserve, Inc\. · 교회 성전 안내 페이지/);
  assert.match(img.src, /\/full\/960%2C\/0\/default$/);
  img.dispatch('error');
  assert.match(img.src, /\/full\/500%2C\/0\/default$/);
  img.dispatch('error');
  assert.match(img.src, /\/full\/330%2C\/0\/default$/);
  assert.equal(fig.hidden, false);
  img.dispatch('error');
  assert.equal(fig.hidden, true);
});

test('temple card: a dedicator in the people data is a button that opens the person; another stays text', async () => {
  const { peopleIndex } = await import('../js/core/people.js');
  const people = peopleIndex(ds.people);
  const store = createStore(initialState(ds));
  const byName = (en) => doc.temples.find(t => t.dedicatedBy && t.dedicatedBy.nameEn === en);
  const root = document.createElement('div');
  renderTempleCard(root, { temple: byName('Gordon B. Hinckley'), doc: { status: 'ready', data: doc }, store, people, retry() {} });
  const b = root.querySelector('.pname');
  assert.ok(b, 'a name button');
  assert.equal(b.getAttribute('data-person'), 'gordon-b-hinckley');
  assert.equal(b.textContent, '고든 비 힝클리');
  b.dispatch('click');
  assert.equal(store.get().selectedPersonId, 'gordon-b-hinckley');
  // not in the people data, or the people not loaded: the name as text
  const other = document.createElement('div');
  renderTempleCard(other, { temple: byName('Dieter F. Uchtdorf'), doc: { status: 'ready', data: doc }, store, people, retry() {} });
  assert.equal(other.querySelector('.pname'), null);
  const early = document.createElement('div');
  renderTempleCard(early, { temple: byName('Gordon B. Hinckley'), doc: { status: 'ready', data: doc }, store, retry() {} });
  assert.equal(early.querySelector('.pname'), null);
});
