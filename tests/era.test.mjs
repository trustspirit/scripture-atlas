import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  yearToFraction, fractionToYear, rangeFromFractions, fractionsFromRange, collectionSpans,
  MIN_YEAR, MAX_YEAR, ERAS, TICKS, stepYear, eraRange, isEraRange } from '../js/core/era.js';

test('scale is monotonic and spans 0..1', () => {
  assert.equal(yearToFraction(MIN_YEAR), 0);
  assert.equal(yearToFraction(MAX_YEAR), 1);
  assert.equal(yearToFraction(-5000), 0);
  assert.equal(yearToFraction(3000), 1);
  let prev = -1;
  for (let y = MIN_YEAR; y <= MAX_YEAR; y += 7) {
    const f = yearToFraction(y);
    assert.ok(f >= prev, `not monotonic at ${y}`);
    prev = f;
  }
});

test('apostolic era gets more room than the patriarchs per year', () => {
  const perYear = (a, b) => (yearToFraction(b) - yearToFraction(a)) / (b - a);
  assert.ok(perYear(30, 60) > 10 * perYear(-2000, -1500));
});

test('fractionToYear inverts yearToFraction and never yields year 0', () => {
  for (const y of [-2000, -1446, -586, -4, 1, 33, 57, 1830, 2000]) {
    assert.ok(Math.abs(fractionToYear(yearToFraction(y)) - y) <= 1, `round trip ${y}`);
  }
  for (let f = 0; f <= 1; f += 0.001) assert.notEqual(fractionToYear(f), 0);
  assert.equal(fractionToYear(-1), MIN_YEAR);
  assert.equal(fractionToYear(2), MAX_YEAR);
});

test('rangeFromFractions: full ruler is no filter, open ends are infinite', () => {
  assert.equal(rangeFromFractions(0, 1), null);
  const r = rangeFromFractions(0, yearToFraction(-1000));
  assert.equal(r[0], -Infinity);
  assert.ok(Math.abs(r[1] + 1000) <= 1);
  const s = rangeFromFractions(1, yearToFraction(30)); // handles may cross
  assert.ok(Math.abs(s[0] - 30) <= 1);
  assert.equal(s[1], Infinity);
});

test('fractionsFromRange maps store ranges back to handles', () => {
  assert.deepEqual(fractionsFromRange(null), [0, 1]);
  assert.deepEqual(fractionsFromRange([-Infinity, Infinity]), [0, 1]);
  const [a, b] = fractionsFromRange([-1000, 50]);
  assert.equal(a, yearToFraction(-1000));
  assert.equal(b, yearToFraction(50));
});

test('collectionSpans covers dated events, journeys and 「성도들」 chapters (in 교회 역사, Task 54)', () => {
  const spans = collectionSpans({
    events: [{ collection: 'ot', year: [-1000, -970] }, { collection: 'ot', year: null }, { collection: 'nt', year: [30, 33] }],
    journeys: [{ collection: 'ot', year: [-1992, -1855] }],
    saints: [{ year: [1830, 1846] }],
  });
  assert.deepEqual(spans, { ot: [-1992, -970], nt: [30, 33], history: [1830, 1846] });
  assert.deepEqual(collectionSpans({ events: [{ collection: 'history', year: [1820, 1820] }], journeys: [], saints: [{ year: [1815, 1819] }] }), { history: [1815, 1820] });
});

test('eras and ticks lie on the ruler in order', () => {
  for (let i = 1; i < ERAS.length; i++) assert.equal(ERAS[i].a, ERAS[i - 1].b);
  for (const t of TICKS) assert.ok(t >= MIN_YEAR && t <= MAX_YEAR && t !== 0);
});

test('axis years thin out on a narrow ruler, keeping the main ones (finding 7)', async () => {
  const { fitTicks, TICKS, yearToFraction } = await import('../js/core/era.js');
  const at = (w) => fitTicks(TICKS.map(year => ({ year, x: yearToFraction(year) * w, w: year < 0 ? 46 : 30 })));
  const wide = at(2000);
  assert.equal(wide.size, TICKS.length);
  const narrow = at(380);
  assert.ok(narrow.size < TICKS.length);
  for (const y of [-2000, -1000, 1]) assert.ok(narrow.has(y), `keeps ${y}`);
  // nothing shown overlaps
  const boxes = TICKS.filter(y => narrow.has(y)).map(y => { const x = yearToFraction(y) * 380; const w = y < 0 ? 46 : 30; return [x - w / 2, x + w / 2]; });
  for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i][0] >= boxes[i - 1][1], JSON.stringify(boxes));
});

test('the Restoration has room: 1820–1850 holds a quarter of the dated events', () => {
  const share = (a, b) => yearToFraction(b) - yearToFraction(a);
  assert.ok(share(1820, 1850) > 0.12, `1820–1850 gets ${share(1820, 1850)}`);
  assert.ok(share(1800, 2026) > 0.3 && share(1800, 2026) < 0.4);
  assert.ok(share(-10, 70) > 0.2, 'the New Testament keeps its own');
  assert.ok(share(1820, 1830) * 900 > 40, 'ten years of it are wide enough to aim at');
  for (const y of [1830, 1900]) assert.ok(TICKS.includes(y));
});

test('stepYear: an arrow key moves by years the period can be told in, and never into the gap', () => {
  assert.equal(stepYear(1830, 1), 1831);
  assert.equal(stepYear(1830, -5), 1825);
  assert.equal(stepYear(33, 1), 34);
  assert.equal(stepYear(-1000, -1), -1010);
  assert.equal(stepYear(-1000, 1), -990);
  assert.equal(stepYear(-1, 1), 1, 'there is no year 0');
  assert.equal(stepYear(1, -1), -1);
  assert.equal(stepYear(430, 1), 1800, 'over the empty centuries in one step');
  assert.equal(stepYear(1800, -1), 430);
  assert.equal(stepYear(-15, 1), -10, 'stops where the scale changes');
  assert.equal(stepYear(MIN_YEAR, -1), MIN_YEAR);
  assert.equal(stepYear(MAX_YEAR, 1), MAX_YEAR);
  // every step lands on a year the ruler gives back
  for (const y of [-2000, -410, -9, 60, 71, 1801, 1849, 1999]) assert.equal(fractionToYear(yearToFraction(stepYear(y, 1))), stepYear(y, 1));
});

test('eraRange: an era pressed on the ruler is its years; the first and last stay open at their end', () => {
  const era = (name) => ERAS.find(e => e.name === name);
  assert.deepEqual(eraRange(era('왕국')), [-1050, -586]);
  assert.deepEqual(eraRange(era('족장')), [-Infinity, -1490]);
  assert.deepEqual(eraRange(era('회복')), [1800, Infinity]);
  assert.ok(isEraRange(era('왕국'), [-1050, -586]));
  assert.ok(!isEraRange(era('왕국'), [-1050, -400]));
  assert.ok(!isEraRange(era('왕국'), null));
});
