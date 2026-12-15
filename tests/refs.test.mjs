import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseScriptureRef, scriptureUrl } from '../js/core/refs.js';
import { refUrl } from '../js/core/schematic.js';
import { loadAllFromDisk } from './helpers.mjs';

const GL = 'https://www.churchofjesuschrist.org/study/scriptures';

test('bible, Book of Mormon, D&C and Pearl of Great Price references link to the Korean Gospel Library', () => {
  assert.equal(scriptureUrl('행 17:10–14'), `${GL}/nt/acts/17?lang=kor&id=p10#p10`);
  assert.equal(scriptureUrl('창 11:27–31'), `${GL}/ot/gen/11?lang=kor&id=p27#p27`);
  assert.equal(scriptureUrl('대하 36:17–21'), `${GL}/ot/2-chr/36?lang=kor&id=p17#p17`);
  assert.equal(scriptureUrl('3니 8:5–8'), `${GL}/bofm/3-ne/8?lang=kor&id=p5#p5`);
  assert.equal(scriptureUrl('교성 124'), `${GL}/dc-testament/dc/124?lang=kor`);
  assert.equal(scriptureUrl('교성 109:1'), `${GL}/dc-testament/dc/109?lang=kor&id=p1#p1`);
  assert.equal(scriptureUrl('조역 1:3'), `${GL}/pgp/js-h/1?lang=kor&id=p3#p3`);
  assert.equal(scriptureUrl('공식 선언 1'), `${GL}/dc-testament/od/1?lang=kor`);
  assert.equal(scriptureUrl('공식 선언 2'), `${GL}/dc-testament/od/2?lang=kor`);
  assert.equal(scriptureUrl('행 13:51–14:6'), `${GL}/nt/acts/13?lang=kor&id=p51#p51`);
  assert.equal(scriptureUrl('앨 43:31, 35'), `${GL}/bofm/alma/43?lang=kor&id=p31#p31`);
});

test('unknown books and malformed references give no link', () => {
  for (const r of ['JST 요 1:34', '공식 선언 3', '공식선언 1', 'Luke 2', '행', '', null, '행 17:', '행17:1']) assert.equal(scriptureUrl(r), null, String(r));
  assert.deepEqual(parseScriptureRef('요 1:28–34'), { book: '요', vol: 'nt', slug: 'john', chapter: 1, verse: 28 });
});

test('agrees with the schematic links for Book of Mormon references', () => {
  for (const r of ['니전 1:4', '모사 18:4–5', '앨 22:27', '몰 6:2–6']) assert.equal(scriptureUrl(r), refUrl(r));
});

test('every reference in the data links, except the JST note', () => {
  const ds = loadAllFromDisk('.');
  const refs = [...ds.events.flatMap(e => e.refs || []), ...ds.journeys.flatMap(j => j.stops.flatMap(s => [...(s.refs || []), ...(s.legRef ? [s.legRef] : [])]))];
  const bad = [...new Set(refs.filter(r => !scriptureUrl(r)))];
  assert.deepEqual(bad, ['JST 요 1:34']);
});
