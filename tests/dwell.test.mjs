// How long autoplay stays on a stop (core/journey.js): a moment, or, when the reader asks, long enough to read what it says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dwellMs, stayMs, DWELL_MIN, DWELL_MAX } from '../js/core/journey.js';

test('a longer text holds the stop longer; the time the leg took counts, as the text is up meanwhile', () => {
  const words = (n) => '가'.repeat(n);
  assert.equal(dwellMs(''), DWELL_MIN);
  assert.equal(dwellMs(words(8), 2000), DWELL_MIN);
  assert.ok(dwellMs(words(60)) > dwellMs(words(30)));
  assert.equal(dwellMs(words(60), 1500), dwellMs(words(60)) - 1500);
  assert.equal(dwellMs(words(900)), DWELL_MAX, 'the player does not seem to have stopped');
  // read at ten characters a second, no text is cut off
  for (const n of [20, 33, 55, 80]) for (const ms of [0, 1500, 3200]) assert.ok(ms + dwellMs(words(n), ms) >= n * 100, `${n} characters after ${ms} ms`);
});

test('every stop is held the same moment, however long its text (owner 2026-12-23: playing is to see the whole way)', () => {
  assert.equal(DWELL_MIN, 1800);
  for (const n of [0, 30, 900]) for (const ms of [0, 4000]) assert.equal(stayMs('가'.repeat(n), ms, false), 1800);
});

test('with 「글이 길수록 오래 머무르기」 on, as long as the text takes to read', () => {
  const text = '가'.repeat(60);
  assert.equal(stayMs(text, 1500, true), dwellMs(text, 1500));
  assert.ok(stayMs(text, 1500, true) > 1800);
});
