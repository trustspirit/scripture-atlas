// Task 62 at the render level: whole place cards drawn by js/ui/detail.js renderDetail (on the small DOM of
// tests/fakedom.mjs) from the data on disk. A section of 3 rows opens them all; one of 4 the first 3, its 4th
// listed but folded — 경전 사건, the 교리와 성약 rows and 학자들의 여러 제안 (its feature groups counted together).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { installFakeDom } from './fakedom.mjs';
import { loadAllFromDisk } from './helpers.mjs';

installFakeDom();
const { buildIndex } = await import('../js/core/query.js');
const { createStore, initialState } = await import('../js/ui/state.js');
const { renderDetail } = await import('../js/ui/detail.js');

const ds = loadAllFromDisk(fileURLToPath(new URL('..', import.meta.url)));
const index = buildIndex(ds);
const sch = ds.schematics[0];

/** The place's card, drawn as main.js draws it (all filters on, detail in, no people file). */
function card(placeId) {
  const store = createStore(initialState(ds));
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  renderDetail(root, placeId, ds, index, store, { sch, detail: { status: 'ready' } });
  return root;
}

/** A section's rows (every list in it, the nested rows of a row left out) as '1' open / '0' folded. */
function rows(root, nav) {
  const sec = root.querySelector(`section[data-nav="${nav}"]`);
  assert.ok(sec, `${nav} section`);
  const lists = sec.querySelectorAll('ol.pc-rows').filter(l => !l.parentElement.closest('.pc-row'));
  return lists.flatMap(l => l.children).map(r => (r.querySelector(':scope > details').open ? '1' : '0')).join('');
}

const CASES = [
  ['경전 사건, 3', 'tyre', '사건', '111'],
  ['경전 사건, 4', 'nazareth', '사건', '1110'],
  ['교리와 성약 rows, 3', 'liberty-mo', '계시', '111'],
  ['교리와 성약 rows, 4', 'manchester-ny', '계시', '1110'],
  ['학자들의 여러 제안, 3', 'river-sidon', '학자 제안', '111'],
  ['학자들의 여러 제안, 4', 'zarahemla', '학자 제안', '1110'],
  ['학자들의 여러 제안, 4 across feature groups', 'land-of-bountiful', '학자 제안', '1110'],
  ['학자들의 여러 제안, 4', 'cumorah-bom', '학자 제안', '1110'],
];

for (const [what, placeId, nav, want] of CASES) {
  test(`card ${placeId}: ${what} → ${want}`, () => {
    assert.equal(rows(card(placeId), nav), want);
  });
}

test('every row is listed with its summary; nothing behind a 「더 보기」 toggle', () => {
  const root = card('kirtland-oh');
  assert.equal(rows(root, '계시').length, Number(root.querySelector('section[data-nav="계시"]').dataset.count));
  assert.match(rows(root, '계시'), /^1110+$/);
  assert.ok(!/더 보기/.test(root.textContent));
  for (const s of root.querySelectorAll('.pc-row > details > summary')) assert.ok(s.querySelector('.pc-row__t').textContent.trim(), 'a title on every row');
});

test('an event row keeps its title a heading (h4) inside the summary', () => {
  const root = card('nazareth');
  const ev = root.querySelector('section[data-nav="사건"] .pc-row');
  assert.ok(ev.querySelector(':scope > details > summary > h4 .pc-row__t'));
});

test('the related events pinned elsewhere have row keys of their own (not their event\'s)', () => {
  for (const id of ['shechem', 'hebron', 'jericho-ot']) {
    const root = card(id);
    const sec = root.querySelector('section[data-nav="관련 사건"]');
    if (!sec) continue;
    const keys = sec.querySelectorAll('.pc-row').map(r => r.dataset.focus);
    assert.ok(keys.every(k => /^related:/.test(k)), id);
    const all = root.querySelectorAll('[data-focus]').map(n => n.dataset.focus);
    assert.equal(new Set(all).size, all.length, `${id}: unique keys`);
    return;
  }
  assert.fail('no card with related events');
});

// An event row opened while the events' text is still on its way (or failed) says so in the row itself — not an
// empty row under a note at the top of the card (owner report 2026-12-20: 나부's events opened empty).
test('an open event row with its text not in yet says it is loading, or failed with 다시 시도', () => {
  const bare = { ...ds, events: ds.events.map(e => (e.placeId === null ? e : { ...e, text: undefined })) };
  const idx = buildIndex(bare);
  for (const [status, want] of [['pending', '불러오는 중'], ['failed', '다시 시도']]) {
    const store = createStore(initialState(bare));
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    renderDetail(root, 'nauvoo-il', bare, idx, store, { sch, detail: { status, retry() {} } });
    const sec = root.querySelector('section[data-nav="사건"]');
    const bodies = sec.querySelectorAll('.pc-row__b');
    assert.ok(bodies.length > 3, 'nauvoo has several events');
    for (const b of bodies.filter(x => !x.parentElement.closest('.pc-row__b'))) assert.ok(b.textContent.includes(want), `${status}: ${b.textContent.slice(0, 40)}`);
  }
});
