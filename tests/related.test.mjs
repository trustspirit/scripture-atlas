import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  relatedGroup, groupRelated, videoKind, videoEmbedUrl, videoWatchUrl, videoThumbUrl,
  sectionProgress, cutHeight,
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

test('cutHeight: nudges the visible height off a block boundary so the next block shows partly', () => {
  // no boundary near the cut: unchanged
  assert.equal(cutHeight(400, [100, 250, 600], { gap: 32 }), 400);
  // boundary 10px below the cut: grow until the block below shows by `gap`
  assert.equal(cutHeight(400, [100, 410, 600], { gap: 32 }), 442);
  // boundary 10px above the cut: also grow past it
  assert.equal(cutHeight(400, [100, 390, 600], { gap: 32 }), 422);
  // growing would hit the next boundary or the max: shrink instead to sit inside the block above
  assert.equal(cutHeight(400, [100, 390, 430], { gap: 32, max: 460 }), 358);
  assert.equal(cutHeight(400, [395], { gap: 32, max: 410 }), 363);
});

test('cutHeight never cuts through or right under a control (avoid ranges)', async () => {
  const { cutHeight } = await import('../js/core/related.js');
  // a button 300..352: a cut at 340 would hide it; cut below it (bottom + gap) when allowed
  assert.equal(cutHeight(340, [100, 300, 352, 500], { gap: 36, max: 440, avoid: [[300, 352]] }), 388);
  // a cut just above the button top is fine (button fully below the fold, next block visible above)
  assert.equal(cutHeight(250, [100, 300, 352, 500], { gap: 36, max: 440, avoid: [[300, 352]] }), 250);
  // too little room below: cut above the button
  assert.equal(cutHeight(340, [100, 300, 352, 500], { gap: 36, max: 360, avoid: [[300, 352]] }), 292);
  // a cut a few px below the button bottom still counts as covering it
  assert.equal(cutHeight(356, [100, 300, 352, 500], { gap: 36, max: 440, avoid: [[300, 352]] }), 388);
});

test('relatedCount counts distinct related links', async () => {
  const { relatedCount } = await import('../js/core/related.js');
  const a = { label: '교회 · A', url: 'https://www.churchofjesuschrist.org/a' };
  assert.equal(relatedCount([a, { ...a }, { label: 'BYU · B', url: 'https://rsc.byu.edu/b' }]), 2);
  assert.equal(relatedCount(undefined), 0);
});
