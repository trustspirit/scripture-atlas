// How long autoplay stays on a stop (core/journey.js dwellMs): long enough to read what it says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dwellMs, DWELL_MIN, DWELL_MAX } from '../js/core/journey.js';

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
