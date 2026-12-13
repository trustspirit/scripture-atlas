import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commonsThumbUrl, commonsPageUrl, googleMapsUrl, formatYear, formatSingleYear } from '../js/core/commons.js';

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
});

test('formatSingleYear', () => {
  assert.equal(formatSingleYear(-2000), 'BC 2000');
  assert.equal(formatSingleYear(46), 'AD 46');
  assert.equal(formatSingleYear(null), '');
});
