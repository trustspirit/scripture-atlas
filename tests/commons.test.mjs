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

test('photoWidth picks the smallest Commons standard width covering panel px x dpr (dpr capped at 2)', () => {
  assert.equal(photoWidth(392, 1), 500);
  assert.equal(photoWidth(480, 1), 500);
  assert.equal(photoWidth(392, 2), 960);
  assert.equal(photoWidth(440, 2), 960);
  assert.equal(photoWidth(390, 3), 960, '3x phones get the 2x width');
  assert.equal(photoWidth(700, 2), 1280);
  assert.equal(photoWidth(0, 2), 330);
  assert.equal(photoWidth(150, 0), 330);
  assert.equal(photoWidth(160, 2), 330);
});

test('commonsInfoUrl asks the imageinfo API for a CORS thumbnail of the file', async () => {
  const { commonsInfoUrl } = await import('../js/core/commons.js');
  const u = new URL(commonsInfoUrl('Church of the Nativity (Bethlehem) 01.jpg', 800));
  assert.equal(u.origin + u.pathname, 'https://commons.wikimedia.org/w/api.php');
  const q = Object.fromEntries(u.searchParams);
  assert.equal(q.titles, 'File:Church of the Nativity (Bethlehem) 01.jpg');
  assert.equal(q.iiurlwidth, '800');
  assert.equal(q.prop, 'imageinfo');
  assert.equal(q.origin, '*');
});

test('thumbFromInfo reads the thumbnail URL and rejects anything not on Wikimedia upload hosts', async () => {
  const { thumbFromInfo } = await import('../js/core/commons.js');
  const answer = (info) => ({ query: { pages: [{ title: 'File:X.jpg', imageinfo: [info] }] } });
  const t = 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/99/X.jpg/800px-X.jpg';
  assert.equal(thumbFromInfo(answer({ thumburl: t, url: 'https://upload.wikimedia.org/wikipedia/commons/9/99/X.jpg' })), t);
  assert.equal(thumbFromInfo(answer({ url: 'https://upload.wikimedia.org/wikipedia/commons/9/99/X.jpg' })), 'https://upload.wikimedia.org/wikipedia/commons/9/99/X.jpg');
  assert.equal(thumbFromInfo(answer({ thumburl: 'https://evil.example/x.jpg' })), null);
  assert.equal(thumbFromInfo({ query: { pages: [{ title: 'File:Missing.jpg', missing: true }] } }), null);
  assert.equal(thumbFromInfo(null), null);
});

import { commonsDirectThumb, thumbBucket } from '../js/core/commons.js';

test('commonsDirectThumb builds the Commons thumbnail URL from the storage hash (JPEG/PNG only)', () => {
  assert.equal(thumbBucket(400), 500);
  assert.equal(thumbBucket(800), 960);
  assert.equal(thumbBucket(1200), 1280);
  assert.equal(commonsDirectThumb('Temple Mount (Aerial view, 2007) 07.jpg', '9/91', 800),
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/91/Temple_Mount_(Aerial_view%2C_2007)_07.jpg/960px-Temple_Mount_(Aerial_view%2C_2007)_07.jpg');
  assert.equal(commonsDirectThumb('a.tif', '9/91', 800), null);
  assert.equal(commonsDirectThumb('a.jpg', undefined, 800), null);
  assert.equal(commonsDirectThumb('a.jpg', '../x', 800), null);
});

test('churchPhotoUrl: the Church IIIF image at a width; anything else null', async () => {
  const { churchPhotoUrl } = await import('../js/core/commons.js');
  assert.equal(churchPhotoUrl('https://www.churchofjesuschrist.org/imgs/abc123/full/800%2C/0/default', 500), 'https://www.churchofjesuschrist.org/imgs/abc123/full/500%2C/0/default');
  assert.equal(churchPhotoUrl('https://example.com/imgs/abc/full/800%2C/0/default', 500), null);
  assert.equal(churchPhotoUrl(undefined, 500), null);
});

test('churchPhotoWidths: never past 960 (the host refuses to upscale), then smaller ones to fall back to (review M1)', async () => {
  const { churchPhotoWidths } = await import('../js/core/commons.js');
  assert.deepEqual(churchPhotoWidths(1280), [960, 500, 330]);
  assert.deepEqual(churchPhotoWidths(960), [960, 500, 330]);
  assert.deepEqual(churchPhotoWidths(500), [500, 330]);
  assert.deepEqual(churchPhotoWidths(330), [330]);
});

test('flickrPhotoSrcs: the smallest Flickr size that fills the frame, then the smaller ones to fall back to', async () => {
  const { flickrPhotoSrcs } = await import('../js/core/commons.js');
  const u = 'https://live.staticflickr.com/918/42658842485_a6cfe25e33_b.jpg';
  const at = (s) => `https://live.staticflickr.com/918/42658842485_a6cfe25e33_${s}.jpg`;
  assert.deepEqual(flickrPhotoSrcs(u, 880), [at('b'), at('z'), at('n')]);
  assert.deepEqual(flickrPhotoSrcs(u, 2000), [at('b'), at('z'), at('n')]);
  assert.deepEqual(flickrPhotoSrcs(u, 600), [at('z'), at('n')]);
  assert.deepEqual(flickrPhotoSrcs(u, 192), [at('n')]);
  assert.deepEqual(flickrPhotoSrcs('https://example.org/a.jpg', 600), []);
});
