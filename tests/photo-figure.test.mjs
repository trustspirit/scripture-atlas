// js/ui/photo.js photoFigure for the place photos beyond Commons (owner 2026-12-20): a Flickr photo credited to its
// author and license with a link to its Flickr page, trying smaller sizes before giving up; a Church historic-site
// photo credited to the Church with a link to the site's page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakedom.mjs';

installFakeDom();
window.devicePixelRatio = 1;
const { photoFigure } = await import('../js/ui/photo.js');

const flickr = { source: 'flickr', url: 'https://live.staticflickr.com/918/42658842485_a6cfe25e33_b.jpg',
  page: 'https://www.flickr.com/photos/texasbackroads/42658842485/', author: 'Nicolas Henderson', license: 'CC BY 2.0', caption: '피싱 강' };

test('a Flickr photo: credit with author, license and its Flickr page; smaller sizes, then the figure hidden', () => {
  const fig = photoFigure(flickr, { frameWidth: 440 });
  const credit = fig.querySelector('.ph__credit');
  assert.match(credit.textContent, /^사진 Nicolas Henderson · CC BY 2\.0 · Flickr$/);
  assert.equal(credit.querySelector('a').getAttribute('href'), flickr.page);
  assert.equal(fig.querySelector('.ph__caption').textContent, '피싱 강');
  assert.equal(fig.dataset.file, flickr.url, 'kept across redraws by its URL');
  const img = fig.querySelector('img');
  assert.match(img.src, /_z\.jpg$/);
  img.dispatch('error');
  assert.match(img.src, /_n\.jpg$/);
  assert.equal(fig.hidden, false);
  img.dispatch('error');
  assert.equal(fig.hidden, true);
});

test('a Church historic-site photo: credited to the Church, linking the site page', () => {
  const fig = photoFigure({ source: 'church', url: 'https://www.churchofjesuschrist.org/imgs/9343db612fc2e9e688b55cdb4ee4345c627910b6/full/800%2C/0/default',
    page: 'https://www.churchofjesuschrist.org/learn/historic-sites/wyoming/rock-creek-hollow-mormon-trail-site?lang=eng', caption: '록 크리크 할로' });
  assert.match(fig.querySelector('.ph__credit').textContent, /사진 © Intellectual Reserve, Inc\. · 교회 사적지 안내 페이지/);
});
