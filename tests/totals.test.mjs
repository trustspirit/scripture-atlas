import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJourneyDate, roundKm, routeKm, journeyDuration, journeyTotals } from '../js/core/totals.js';
import { journeySegments } from '../js/core/journey.js';
import { loadAllFromDisk } from './helpers.mjs';

const P = (id, coord, certainty = 'known') => ({ id, coord, certainty });
const placeById = new Map([P('a', [0, 0]), P('b', [1, 0]), P('c', [2, 0]), P('u', null, 'unknown')].map(p => [p.id, p]));
const J = (stops, extra = {}) => ({ id: 'j', stops, ...extra });
const km = (j) => routeKm(j, journeySegments(j, placeById));

test('parseJourneyDate takes whole dates and month-only dates', () => {
  assert.deepEqual(parseJourneyDate('1847-07-24'), { y: 1847, m: 7, d: 24 });
  assert.deepEqual(parseJourneyDate('1846-02'), { y: 1846, m: 2, d: null });
  for (const bad of ['1847-7-24', '1847-13', '1847-02-30', '', null, 1847]) assert.equal(parseJourneyDate(bad), null);
});

test('roundKm steps by size', () => {
  assert.equal(roundKm(0), 0);
  assert.equal(roundKm(3.4), 3);
  assert.equal(roundKm(0.2), 1);
  assert.equal(roundKm(47), 45);
  assert.equal(roundKm(123), 120);
  assert.equal(roundKm(3249), 3200);
});

test('routeKm sums the drawn legs (one degree of longitude at the equator ≈ 111 km)', () => {
  const d = km(J([{ placeId: 'a' }, { placeId: 'b' }, { placeId: 'c' }]));
  assert.ok(Math.abs(d - 222.4) < 1, String(d));
});

test('routeKm is null when part of the route is not drawn', () => {
  assert.equal(km(J([{ placeId: 'a' }, { placeId: 'u' }, { placeId: 'c' }])), null);
  assert.equal(km(J([{ placeId: 'a' }])), null);
  assert.equal(km(J([{ placeId: 'a' }, { placeId: 'b' }], { view: 'schematic' })), null);
});

test('routeKm ignores a stay at the same place', () => {
  const d = km(J([{ placeId: 'a' }, { placeId: 'a' }, { placeId: 'b' }]));
  assert.ok(Math.abs(d - 111.2) < 1, String(d));
});

test('journeyDuration: days, weeks, months, years', () => {
  assert.equal(journeyDuration({ dates: ['1837-06-13', '1837-07-30'] }), '47일');
  assert.equal(journeyDuration({ dates: ['1851-09-05', '1852-03-02'] }), '약 6개월');
  assert.equal(journeyDuration({ dates: ['1834-05', '1834-07-03'] }), '약 2개월');
  assert.equal(journeyDuration({ dates: ['1846-02', '1847-07-24'] }), '약 1년 5개월');
  assert.equal(journeyDuration({ dates: ['1900-01-01', '1902-01-01'] }), '약 2년');
  assert.equal(journeyDuration({ dates: ['1900-01', '1900-01-28'] }), '약 2주');
});

test('journeyDuration: a stated duration wins; nothing when unknown or reversed', () => {
  assert.equal(journeyDuration({ duration: '약 6개월', dates: ['1900-01-01', '1900-01-02'] }), '약 6개월');
  assert.equal(journeyDuration({}), null);
  assert.equal(journeyDuration({ dates: ['1900-02-01', '1900-01-01'] }), null);
  assert.equal(journeyDuration({ dates: ['1900-02-01'] }), null);
});

test('journeyTotals formats the header facts', () => {
  const j = J([{ placeId: 'a' }, { placeId: 'c' }], { dates: ['1837-06-13', '1837-07-30'] });
  assert.deepEqual(journeyTotals(j, journeySegments(j, placeById)), ['경로선 약 220km', '47일']);
  assert.deepEqual(journeyTotals(J([{ placeId: 'a' }, { placeId: 'u' }]), []), []);
  // a stated distance wins over the drawn length, even when part of the route is not drawn
  assert.deepEqual(journeyTotals({ ...j, distance: '약 3,200km' }, journeySegments(j, placeById)), ['약 3,200km', '47일']);
  assert.deepEqual(journeyTotals(J([{ placeId: 'a' }, { placeId: 'u' }], { distance: '110km 넘게' }), []), ['110km 넘게']);
  // null: the sources state only part of the way, so neither a stated nor a drawn length
  assert.deepEqual(journeyTotals({ ...j, distance: null }, journeySegments(j, placeById)), ['47일']);
});

test('real data: every dated journey gives a duration, and 몰몬 대대 is near its stated 3,200 km', () => {
  const ds = loadAllFromDisk(new URL('..', import.meta.url).pathname);
  const byId = new Map(ds.places.map(p => [p.id, p]));
  for (const j of ds.journeys) if (j.dates || j.duration) assert.ok(journeyDuration(j), j.id);
  const mb = ds.journeys.find(j => j.id === 'dc-mormon-battalion');
  const d = routeKm(mb, journeySegments(mb, byId));
  assert.ok(d > 2500 && d < 3900, String(d));
});
