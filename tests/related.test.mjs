import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  relatedGroup, groupRelated, videoKind, videoEmbedUrl, videoWatchUrl, videoThumbUrl,
  sectionProgress,
  uniqueVideos, videoKey,
} from '../js/core/related.js';

test('relatedGroup: church, BYU, everything else is independent', () => {
  assert.equal(relatedGroup('https://www.churchofjesuschrist.org/study/manual/x?lang=kor'), 'church');
  assert.equal(relatedGroup('https://rsc.byu.edu/x'), 'byu');
  assert.equal(relatedGroup('https://byustudies.byu.edu/article/x'), 'byu');
  assert.equal(relatedGroup('https://scripturecentral.org/knowhy/x'), 'independent');
  assert.equal(relatedGroup('https://churchofjesuschrist.org.evil.example/x'), 'independent');
  assert.equal(relatedGroup('not a url'), 'independent');
});

test('groupRelated: fixed group order, dedupe by url, Korean church pages first, independent last', () => {
  const links = [
    { label: 'Scripture Central · KnoWhy', url: 'https://scripturecentral.org/a' },
    { label: 'BYU · RSC', url: 'https://rsc.byu.edu/a' },
    { label: '교회 · Ensign', url: 'https://www.churchofjesuschrist.org/study/ensign/a?lang=eng' },
    { label: '교회 · 리아호나', url: 'https://www.churchofjesuschrist.org/study/liahona/a?lang=kor' },
    { label: 'dup', url: 'https://rsc.byu.edu/a' },
  ];
  const g = groupRelated(links);
  assert.deepEqual(g.map(x => x.id), ['church', 'byu', 'independent']);
  assert.deepEqual(g.map(x => x.title), ['교회', 'BYU', '독립 연구 단체']);
  assert.deepEqual(g[0].items.map(x => x.label), ['교회 · 리아호나', '교회 · Ensign']);
  assert.equal(g[1].items.length, 1);
  assert.deepEqual(groupRelated([]), []);
  assert.deepEqual(groupRelated(undefined), []);
});

test('videoKind: official Church/BYU channels vs listed independent research groups', () => {
  assert.equal(videoKind('The Church of Jesus Christ of Latter-day Saints'), 'church');
  assert.equal(videoKind('Book of Mormon Videos'), 'church');
  assert.equal(videoKind('Church Newsroom'), 'church');
  assert.equal(videoKind('General Conference of The Church of Jesus Christ'), 'church');
  assert.equal(videoKind('BYU Jerusalem Center'), 'byu');
  assert.equal(videoKind('Beit Lehi Foundation'), 'independent');
  assert.equal(videoKind('Some Re-uploader'), null);
});

test('video urls: privacy-enhanced embed with start, watch link with t, hq thumbnail', () => {
  assert.equal(videoEmbedUrl({ youtubeId: 'YijgnaGk2Us' }), 'https://www.youtube-nocookie.com/embed/YijgnaGk2Us?rel=0');
  assert.equal(videoEmbedUrl({ youtubeId: 'YijgnaGk2Us', start: 75 }), 'https://www.youtube-nocookie.com/embed/YijgnaGk2Us?rel=0&start=75');
  assert.equal(videoWatchUrl({ youtubeId: 'YijgnaGk2Us' }), 'https://www.youtube.com/watch?v=YijgnaGk2Us');
  assert.equal(videoWatchUrl({ youtubeId: 'YijgnaGk2Us', start: 75 }), 'https://www.youtube.com/watch?v=YijgnaGk2Us&t=75s');
  assert.equal(videoThumbUrl({ youtubeId: 'YijgnaGk2Us' }), 'https://i.ytimg.com/vi/YijgnaGk2Us/hqdefault.jpg');
});

test('sectionProgress: active section, next section and end of scroll', () => {
  const tops = [0, 300, 700, 1200];
  // top of the card: first section active, next is #1
  assert.deepEqual(sectionProgress(tops, { scrollTop: 0, clientHeight: 400, scrollHeight: 1500 }), { active: 0, next: 1, atEnd: false });
  // a heading within `offset` of the top counts as reached
  assert.deepEqual(sectionProgress(tops, { scrollTop: 290, clientHeight: 400, scrollHeight: 1500, offset: 16 }), { active: 1, next: 2, atEnd: false });
  assert.deepEqual(sectionProgress(tops, { scrollTop: 800, clientHeight: 400, scrollHeight: 1500 }), { active: 2, next: 3, atEnd: false });
  // at the end: no next, and the last section is active even if its heading never reaches the top
  assert.deepEqual(sectionProgress(tops, { scrollTop: 1100, clientHeight: 400, scrollHeight: 1500 }), { active: 3, next: -1, atEnd: true });
  // short content that fits: at end from the start
  assert.deepEqual(sectionProgress([0, 100], { scrollTop: 0, clientHeight: 400, scrollHeight: 300 }), { active: 1, next: -1, atEnd: true });
  assert.deepEqual(sectionProgress([], { scrollTop: 0, clientHeight: 400, scrollHeight: 1000 }), { active: -1, next: -1, atEnd: false });
});


test('relatedCount counts distinct related links', async () => {
  const { relatedCount } = await import('../js/core/related.js');
  const a = { label: '교회 · A', url: 'https://www.churchofjesuschrist.org/a' };
  assert.equal(relatedCount([a, { ...a }, { label: 'BYU · B', url: 'https://rsc.byu.edu/b' }]), 2);
  assert.equal(relatedCount(undefined), 0);
});

test('uniqueVideos keeps the first of each clip + start across one shared set', () => {
  const a = { youtubeId: 'GqNWvQQDK4w', title: 'a' };
  const a0 = { youtubeId: 'GqNWvQQDK4w', start: 0, title: 'a again' };
  const a90 = { youtubeId: 'GqNWvQQDK4w', start: 90, title: 'a from 1:30' };
  const b = { youtubeId: 'bbbbbbbbbbb', title: 'b' };
  const seen = new Set();
  assert.deepEqual(uniqueVideos([a, a0, a90], seen), [a, a90], 'no start = start 0');
  assert.deepEqual(uniqueVideos([b, a], seen), [b], 'a later list drops what an earlier one showed');
  assert.deepEqual(uniqueVideos([a90, null, {}], seen), []);
  assert.deepEqual(uniqueVideos([a, a]), [a], 'a fresh set per call by default');
  assert.equal(videoKey(a), videoKey(a0));
});

test('notCited drops further-study links the card already cites as sources', async () => {
  const { notCited } = await import('../js/core/related.js');
  const links = [{ url: 'https://a' }, { url: 'https://b' }, null];
  assert.deepEqual(notCited(links, [{ url: 'https://b' }]), [{ url: 'https://a' }]);
  assert.deepEqual(notCited(undefined, []), []);
});
