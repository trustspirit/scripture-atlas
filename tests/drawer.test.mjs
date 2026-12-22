import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swipeOwner, swipeShift, swipeCloses, trapStep } from '../js/core/drawer.js';
import { MOBILE_MQ, TABLET_MQ } from '../js/core/sheet.js';
import { readFileSync, readdirSync } from 'node:fs';

test('drawer swipe: left is the drawer, vertical stays the list scroll', () => {
  assert.equal(swipeOwner({ dx: -4, dy: 2 }), null);
  assert.equal(swipeOwner({ dx: -30, dy: 6 }), 'drawer');
  assert.equal(swipeOwner({ dx: 4, dy: -40 }), 'scroll');
  assert.equal(swipeOwner({ dx: -20, dy: 20 }), 'scroll'); // diagonal: the list scrolls
  assert.equal(swipeOwner({ dx: 30, dy: 2 }), 'scroll'); // rightward: nothing to open further
});

test('drawer swipe: follows the finger left only, closes past a third or on a fling', () => {
  assert.equal(swipeShift(-50, 330), -50);
  assert.equal(swipeShift(40, 330), 0);
  assert.equal(swipeShift(-900, 330), -330);
  assert.equal(swipeCloses({ dx: -40, width: 330 }), false);
  assert.equal(swipeCloses({ dx: -100, width: 330 }), true);
  assert.equal(swipeCloses({ dx: -40, width: 330, velocity: -0.8 }), true);
  assert.equal(swipeCloses({ dx: -60, width: 150 }), true); // a third of a narrow drawer
});

test('focus trap wraps at the ends only', () => {
  assert.equal(trapStep(4, 5), 0);
  assert.equal(trapStep(0, 5, true), 4);
  assert.equal(trapStep(2, 5), null);
  assert.equal(trapStep(2, 5, true), null);
  assert.equal(trapStep(-1, 5), 0);
  assert.equal(trapStep(-1, 5, true), 4);
  assert.equal(trapStep(0, 0), null);
});

test('phone layout: one breakpoint in JS and CSS, narrow screens and short touch screens (landscape)', () => {
  assert.equal(MOBILE_MQ, '(max-width: 600px), (max-height: 500px) and (pointer: coarse)');
  const dir = new URL('../css/', import.meta.url);
  const css = readdirSync(dir).filter(f => f.endsWith('.css')).map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  assert.ok(!/@media \(max-width: 600px\)\s*\{/.test(css), 'a phone block without the short-screen rule');
  assert.ok(css.split(`@media ${MOBILE_MQ} {`).length - 1 >= 2);
  for (const f of ['js/env.js', 'js/ui/sheet.js', 'js/map/map.js', 'js/map/credits.js']) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.ok(!src.includes("'(max-width: 600px)'"), `${f} keeps its own breakpoint`);
  }
});

test('tablets: the query that folds the index beside a card is the one JS asks', () => {
  const css = readFileSync(new URL('../css/list.css', import.meta.url), 'utf8');
  const at = css.indexOf(`@media ${TABLET_MQ} {`);
  assert.ok(at > 0, 'css/list.css has another query');
  assert.ok(css.slice(at).includes('html[data-place] #index { width: var(--rail-w)'));
});
