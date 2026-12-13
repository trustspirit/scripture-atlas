import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commonsThumbUrl, commonsPageUrl, googleMapsUrl, googleSatelliteUrl, formatYear, formatSingleYear } from '../js/core/commons.js';

test('commonsThumbUrl encodes file names with spaces', () => {
  assert.equal(
    commonsThumbUrl('Church of the Nativity (Bethlehem) 01.jpg', 640),
    'https://commons.wikimedia.org/wiki/Special:FilePath/Church%20of%20the%20Nativity%20(Bethlehem)%2001.jpg?width=640',
  );
});

test('commonsPageUrl points at the File: page', () => {
  assert.equal(commonsPageUrl('A b.jpg'), 'https://commons.wikimedia.org/wiki/File:A%20b.jpg');
});

test('googleMapsUrl uses lat,lng order', () => {
  assert.equal(
    googleMapsUrl([35.2025, 31.7054]),
    'https://www.google.com/maps/search/?api=1&query=31.7054,35.2025',
  );
});

test('formatYear', () => {
  assert.equal(formatYear([-1446, -1446], true), 'BC 1446년경');
  assert.equal(formatYear([30, 33]), '30–33년');
  assert.equal(formatYear([-4, 30]), 'BC 4–AD 30년');
  assert.equal(formatYear([-600, -592]), 'BC 600–592년');
  assert.equal(formatYear([46, 46]), 'AD 46년');
  assert.equal(formatYear([1834, 1834]), '1834년');
  assert.equal(formatYear([-4, 1830]), 'BC 4–1830년');
});

test('formatYear for undated events', () => {
  assert.equal(formatYear(null), '연대 미상');
});

test('formatSingleYear', () => {
  assert.equal(formatSingleYear(-2000), 'BC 2000');
  assert.equal(formatSingleYear(46), 'AD 46');
  assert.equal(formatSingleYear(999), 'AD 999');
  assert.equal(formatSingleYear(1000), '1000');
  assert.equal(formatSingleYear(1952), '1952');
  assert.equal(formatSingleYear(null), '');
});

test('googleSatelliteUrl uses lat,lng order, default zoom 16', () => {
  assert.equal(
    googleSatelliteUrl([35.2025, 31.7054]),
    'https://www.google.com/maps/@?api=1&map_action=map&center=31.7054,35.2025&zoom=16&basemap=satellite',
  );
});

test('googleSatelliteUrl honours zoom and clamps/rounds it to 3-20', () => {
  assert.match(googleSatelliteUrl([1, 2], 12), /&zoom=12&/);
  assert.match(googleSatelliteUrl([1, 2], 1.4), /&zoom=3&/);
  assert.match(googleSatelliteUrl([1, 2], 25), /&zoom=20&/);
  assert.match(googleSatelliteUrl([1, 2], 6.6), /&zoom=7&/);
});

import { photoWidth } from '../js/core/commons.js';

test('photoWidth picks the smallest of 400/800/1200 covering panel px x dpr', () => {
  assert.equal(photoWidth(392, 1), 400);
  assert.equal(photoWidth(392, 2), 800);
  assert.equal(photoWidth(440, 2), 1200);
  assert.equal(photoWidth(440, 3), 1200);
  assert.equal(photoWidth(0, 2), 400);
  assert.equal(photoWidth(150, 0), 400);
});
