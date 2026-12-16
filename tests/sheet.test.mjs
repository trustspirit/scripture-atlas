import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapHeights, dragHeight, resolveSnap, nextSnap, dragOwner, snapFor } from '../js/core/sheet.js';
import { padFromRects } from '../js/core/padding.js';

const H = snapHeights({ viewport: 844, top: 50, peek: 100 });

test('snap heights: peek = head, half = half the screen, full = under the top bar', () => {
  assert.deepEqual(H, { peek: 100, half: 422, full: 794 });
  const small = snapHeights({ viewport: 568, top: 50, peek: 150 });
  assert.ok(small.peek < small.half && small.half < small.full);
  assert.equal(small.full, 518);
  // a tall head never swallows half
  const tall = snapHeights({ viewport: 568, top: 50, peek: 400 });
  assert.ok(tall.peek <= tall.half - 48);
});

test('drag height resists past the ends', () => {
  assert.equal(dragHeight(300, H), 300);
  assert.equal(dragHeight(894, H), 794 + 33);
  assert.equal(dragHeight(40, H), 100 - 20);
});

test('release: nearest snap when slow, next snap in the fling direction when fast', () => {
  assert.equal(resolveSnap(380, 0, H), 'half');
  assert.equal(resolveSnap(150, 0.1, H), 'peek');
  assert.equal(resolveSnap(700, 0, H), 'full');
  assert.equal(resolveSnap(430, 0.8, H), 'full');
  assert.equal(resolveSnap(430, -0.8, H), 'half'); // just above half, flung down: half is next below
  assert.equal(resolveSnap(400, -0.8, H), 'peek');
  assert.equal(resolveSnap(150, 0.8, H), 'half');
  assert.equal(resolveSnap(820, 2, H), 'full');
  assert.equal(resolveSnap(60, -2, H), 'peek');
});

test('the handle cycles the snaps', () => {
  assert.deepEqual(['peek', 'half', 'full'].map(nextSnap), ['half', 'full', 'peek']);
});

test('nested scroll hand-off', () => {
  assert.equal(dragOwner({ dy: 3, scrollTop: 0, snap: 'half' }), null);
  assert.equal(dragOwner({ dy: 12, dx: 30, scrollTop: 0, snap: 'half' }), null); // sideways: not ours
  assert.equal(dragOwner({ dy: 12, scrollTop: 0, snap: 'half' }), 'sheet');
  assert.equal(dragOwner({ dy: 12, scrollTop: 40, snap: 'full' }), 'scroll');
  assert.equal(dragOwner({ dy: -12, scrollTop: 0, snap: 'half' }), 'scroll');
  assert.equal(dragOwner({ dy: -12, scrollTop: 0, snap: 'peek' }), 'sheet');
  assert.equal(dragOwner({ dy: 12, scrollTop: 0, snap: 'full' }), 'sheet');
  // opt-in bottom hand-over (the ruler's lane box): at its end an upward drag grows the sheet
  assert.equal(dragOwner({ dy: -12, scrollTop: 30, snap: 'half', atEnd: true }), 'sheet');
  assert.equal(dragOwner({ dy: -12, scrollTop: 10, snap: 'half', atEnd: false }), 'scroll');
  assert.equal(dragOwner({ dy: 12, scrollTop: 30, snap: 'half', atEnd: true }), 'scroll');
});

test('each context remembers its snap', () => {
  assert.equal(snapFor('place', {}), 'half');
  assert.equal(snapFor('player', {}), 'peek');
  assert.equal(snapFor('place', { place: 'full', journey: 'peek' }), 'full');
  assert.equal(snapFor('journey', { journey: 'bogus' }), 'half');
  // a phone held sideways: a journey opens at peek, a remembered snap still wins
  assert.equal(snapFor('journey', {}, true), 'peek');
  assert.equal(snapFor('place', {}, true), 'half');
  assert.equal(snapFor('journey', { journey: 'half' }, true), 'half');
});

test('snap heights on a phone held sideways: half is half the screen', () => {
  const L = snapHeights({ viewport: 390, top: 50, peek: 150 });
  assert.deepEqual(L, { peek: 147, half: 195, full: 340 });
  assert.ok(snapHeights({ viewport: 390, top: 50, peek: 90 }).half === 195);
});

test('map padding from the panels over the map', () => {
  const map = { left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844 };
  const sheet = { left: 0, top: 422, right: 390, bottom: 844, width: 390, height: 422 };
  assert.deepEqual(padFromRects(map, [sheet], { extra: 10 }), { top: 10, right: 10, bottom: 432, left: 10 });
  const desk = { left: 0, top: 0, right: 1440, bottom: 840, width: 1440, height: 840 };
  const index = { left: 0, top: 0, right: 352, bottom: 720, width: 352, height: 720 };
  const drawer = { left: 984, top: 0, right: 1440, bottom: 840, width: 456, height: 840 };
  const ruler = { left: 0, top: 720, right: 984, bottom: 840, width: 984, height: 120 };
  assert.deepEqual(padFromRects(desk, [index, drawer, ruler, null], { extra: 0 }), { top: 0, right: 456, bottom: 120, left: 352 });
  // never less than `min` px of map: a nearly full sheet is scaled back
  const full = padFromRects(map, [{ ...sheet, top: 60, height: 784 }], { extra: 0, min: 120 });
  assert.equal(full.bottom, 844 - 120);
});

test('map padding: the phone route legend under the top bar counts at the top', () => {
  const map = { left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844 };
  const topbar = { left: 0, top: 0, right: 390, bottom: 50, width: 390, height: 50 };
  const legend = { left: 77, top: 114, right: 380, bottom: 146, width: 303, height: 32 };
  const sheet = { left: 0, top: 422, right: 390, bottom: 844, width: 390, height: 422 };
  assert.deepEqual(padFromRects(map, [topbar, legend, sheet], { extra: 0 }), { top: 146, right: 0, bottom: 422, left: 0 });
});
