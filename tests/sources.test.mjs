import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceGroup, groupSources, collectSources } from '../js/core/sources.js';

test('sourceGroup classifies by URL host', () => {
  assert.equal(sourceGroup('https://www.churchofjesuschrist.org/study/scriptures/gs/jerusalem?lang=kor'), 'church');
  assert.equal(sourceGroup('https://history.churchofjesuschrist.org/chapter/x'), 'church');
  assert.equal(sourceGroup('https://www.churchhistorianspress.org/the-first-fifty-years-of-relief-society/part-1/1-14?lang=eng'), 'church');
  assert.equal(sourceGroup('https://www.thechurchnews.com/living-faith/2023/3/18/x/'), 'other');
  assert.equal(sourceGroup('https://rsc.byu.edu/vol-4-no-1-2003/revisiting-golgotha-garden-tomb'), 'byu');
  assert.equal(sourceGroup('https://byustudies.byu.edu/article/a-history-of-nahom'), 'byu');
  assert.equal(sourceGroup('https://scholarsarchive.byu.edu/jbms/vol15/iss2/4'), 'byu');
  assert.equal(sourceGroup('https://www.openbible.info/geo/'), 'coord-photo');
  assert.equal(sourceGroup('https://commons.wikimedia.org/wiki/File:X.jpg'), 'coord-photo');
  assert.equal(sourceGroup('https://en.wikipedia.org/wiki/Lod'), 'other');
  assert.equal(sourceGroup('https://scripturecentral.org/x'), 'other');
});

test('sourceGroup is not fooled by lookalike hosts and tolerates bad input', () => {
  assert.equal(sourceGroup('https://notbyu.edu.example.com/a'), 'other');
  assert.equal(sourceGroup('https://churchofjesuschrist.org.evil.example/a'), 'other');
  assert.equal(sourceGroup('https://evilbyu.edu/a'), 'other');
  assert.equal(sourceGroup('not a url'), 'other');
  assert.equal(sourceGroup(undefined), 'other');
});

test('a 좌표/사진 label keeps Wikipedia/OSM coordinate sources in the coordinate group', () => {
  assert.equal(sourceGroup('https://en.wikipedia.org/wiki/Lod', '좌표 · Wikipedia: Lod (영문)'), 'coord-photo');
  assert.equal(sourceGroup('https://www.openstreetmap.org/node/1', '좌표 · OpenStreetMap'), 'coord-photo');
  assert.equal(sourceGroup('https://en.wikipedia.org/wiki/Lod', '기타 · Wikipedia: Lod (영문)'), 'other');
});

test('groupSources dedupes by url, orders groups, and lists Korean church pages first', () => {
  const groups = groupSources([
    { label: '기타 · Wikipedia', url: 'https://en.wikipedia.org/wiki/A' },
    { label: '교회 · 성경 사전(영문): A', url: 'https://www.churchofjesuschrist.org/study/scriptures/bd/a?lang=eng' },
    { label: '좌표 · OpenBible', url: 'https://www.openbible.info/geo/' },
    { label: 'BYU · X', url: 'https://rsc.byu.edu/x' },
    { label: '교회 · 경전 안내서: A', url: 'https://www.churchofjesuschrist.org/study/scriptures/gs/a?lang=kor' },
    { label: '교회 · dup', url: 'https://www.churchofjesuschrist.org/study/scriptures/gs/a?lang=kor' },
  ]);
  assert.deepEqual(groups.map(g => g.id), ['church', 'byu', 'coord-photo', 'other']);
  assert.deepEqual(groups.map(g => g.title), ['교회 자료', 'BYU 자료', '좌표·사진', '기타']);
  assert.deepEqual(groups[0].items.map(s => s.label), ['교회 · 경전 안내서: A', '교회 · 성경 사전(영문): A']);
});

test('groupSources omits empty groups and handles empty input', () => {
  assert.deepEqual(groupSources([]), []);
  assert.deepEqual(groupSources(undefined), []);
  assert.deepEqual(groupSources([{ label: 'x', url: 'https://rsc.byu.edu/x' }]).map(g => g.id), ['byu']);
});

test('collectSources merges place, shown event and journey sources', () => {
  const place = { sources: [{ label: 'p', url: 'u1' }] };
  const events = [{ sources: [{ label: 'e', url: 'u2' }] }, { sources: [{ label: 'e2', url: 'u1' }] }, {}];
  const journey = { sources: [{ label: 'j', url: 'u3' }] };
  assert.deepEqual(collectSources(place, events, journey).map(s => s.url), ['u1', 'u2', 'u3']);
  assert.deepEqual(collectSources(place, [], null).map(s => s.url), ['u1']);
});
