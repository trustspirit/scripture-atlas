// Task 62: one expand/collapse rule for every item list in a card (js/ui/collapse.js): 3 or fewer rows all
// open; 4 or more, the first 3 open and the rest folded but listed; a focus opens its row (and the row holding
// it) and leaves the others as they are; sources show every link, no 「더 보기」 anywhere in a card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// the little of the DOM js/ui/dom.js el() and js/ui/collapse.js touch
class FakeEl {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.parentElement = null; this.attrs = {}; this.dataset = {}; this.className = ''; this._text = ''; this.open = false; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener() {}
  append(...kids) { for (let c of kids) { if (typeof c === 'string') { const t = new FakeEl('#text'); t._text = c; c = t; } c.parentElement = this; this.children.push(c); } }
  set textContent(v) { this._text = v; this.children = []; }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  *walk() { for (const c of this.children) { yield c; yield* c.walk(); } }
  querySelectorAll(sel) { const tag = sel.toUpperCase(); return [...this.walk()].filter(n => n.tagName === tag); }
}
globalThis.document = { createElement: (t) => new FakeEl(t), createTextNode: (t) => { const n = new FakeEl('#text'); n._text = t; return n; } };

const { OPEN_FIRST, openByDefault, collapsibleRow, collapsibleList, openRowTo, rowStates, restoreRows } = await import('../js/ui/collapse.js');
const { sourceGroupsEl } = await import('../js/ui/sources.js');

const rows = (list) => list.children;
const detailsOf = (row) => row.children.find(c => c.tagName === 'DETAILS');
const opens = (list) => rows(list).map(r => detailsOf(r).open);
const make = (x) => ({ title: `제목 ${x}`, date: `${1830 + x}`, meta: `메타 ${x}`, focus: `event:e${x}`, body: [] });
const items = (n) => Array.from({ length: n }, (_, i) => i);

test('the rule: 3 or fewer all open; 4 or more the first 3 open (the boundary)', () => {
  assert.equal(OPEN_FIRST, 3);
  assert.deepEqual(items(3).map(i => openByDefault(i, 3)), [true, true, true]);
  assert.deepEqual(items(4).map(i => openByDefault(i, 4)), [true, true, true, false]);
  assert.deepEqual(items(1).map(i => openByDefault(i, 1)), [true]);
  assert.deepEqual(items(12).map(i => openByDefault(i, 12)).filter(Boolean).length, 3);
});

test('a list of 3: every row listed and open', () => {
  const list = collapsibleList(items(3), make);
  assert.equal(list.tagName, 'OL');
  assert.equal(rows(list).length, 3);
  assert.deepEqual(opens(list), [true, true, true]);
});

test('a list of 4 and of 54: every row listed, the first 3 open, the rest folded with their summary shown', () => {
  for (const n of [4, 54]) {
    const list = collapsibleList(items(n), make);
    assert.equal(rows(list).length, n, 'no row hidden behind a toggle');
    assert.deepEqual(opens(list), items(n).map(i => i < 3));
    const last = detailsOf(rows(list)[n - 1]);
    const summary = last.children[0];
    assert.equal(summary.tagName, 'SUMMARY');
    assert.match(summary.textContent, new RegExp(`제목 ${n - 1}.*${1830 + n - 1}.*메타 ${n - 1}`));
    assert.equal(rows(list)[n - 1].dataset.focus, `event:e${n - 1}`);
  }
});

test('a section split under a sub-heading counts its rows on (offset / total)', () => {
  const a = collapsibleList(items(2), make, { total: 5 });
  const b = collapsibleList(items(3), make, { offset: 2, total: 5 });
  assert.deepEqual([...opens(a), ...opens(b)], [true, true, true, false, false]);
});

test('a focus opens its folded row and the row holding it; the other rows keep their state', () => {
  // an event row (folded, 5th of 5) holding a hymn row (folded by hand)
  const hymn = collapsibleRow({ title: '찬송가', focus: 'hymn:h', open: false });
  const evs = collapsibleList(items(5), (i) => ({ ...make(i), body: i === 4 ? [hymn] : [] }));
  detailsOf(rows(evs)[1]).open = false; // the reader folded the second
  openRowTo(hymn);
  assert.equal(detailsOf(hymn).open, true);
  assert.deepEqual(opens(evs), [true, false, true, false, true]);
});

test('a card drawn again (its detail arriving) keeps the rows as the reader left them, folded ones too', () => {
  const before = collapsibleList(items(5), make);
  detailsOf(rows(before)[0]).open = false;
  detailsOf(rows(before)[4]).open = true;
  const after = collapsibleList(items(5), make);
  restoreRows(after, rowStates(before));
  assert.deepEqual(opens(after), [false, true, true, false, true]);
});

test('sources: every link of every group, no 「출처 더 보기」', () => {
  const src = items(14).map(i => ({ label: `${i % 2 ? 'BYU' : '교회'} · 자료 ${i}`, url: `https://${i % 2 ? 'rsc.byu.edu' : 'www.churchofjesuschrist.org'}/${i}` }));
  const box = sourceGroupsEl(src);
  assert.equal(box.querySelectorAll('a').length, 14);
  assert.equal(box.querySelectorAll('details').length, 0);
  assert.ok(!/더 보기/.test(box.textContent));
});

test('no card section folds its rows behind a 「더 보기」 toggle any more', () => {
  for (const f of ['js/ui/detail.js', 'js/ui/sources.js', 'js/ui/temple.js', 'js/ui/browse/person.js']) {
    const code = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.ok(!/더 보기|src-more|COLLAPSE_AFTER/.test(code), f);
  }
  // the place card's item lists all go through the one helper
  const detail = readFileSync(new URL('../js/ui/detail.js', import.meta.url), 'utf8');
  assert.ok(!/el\('details'/.test(detail), 'detail.js builds no <details> of its own');
  assert.ok((detail.match(/collapsibleList\(/g) || []).length >= 6);
});
