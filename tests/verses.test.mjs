import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verseSpan, verseErrors, keyVerses, sentenceCount, matchesLive, MAX_VERSE_CHARS } from '../js/core/verses.js';
import { verseFromHtml, chapterUrl } from '../scripts/lib/scripture-text.mjs';
import { validate } from '../js/core/validate.js';
import { loadAllFromDisk } from './helpers.mjs';
import { importanceScores, importanceTier } from '../js/core/symbols.js';

const place = (verses) => ({ id: 'p', verses });

test('verseSpan: one verse or two in a row, in one chapter of a known book', () => {
  assert.deepEqual(verseSpan('창 28:16–17'), { chapter: '창 28', verses: [16, 17] });
  assert.deepEqual(verseSpan('교성 57:3'), { chapter: '교성 57', verses: [3] });
  assert.equal(verseSpan('창 28:16–18'), null); // three verses
  assert.equal(verseSpan('창 28'), null);       // a chapter
  assert.equal(verseSpan('창 28:16-17'), null); // hyphen, not en dash
  assert.equal(verseSpan('창 28:17, 19'), null);
  assert.equal(verseSpan('Gen 28:16'), null);   // unknown book
});

test('verseErrors: absent is fine; text, ref, length and count are checked', () => {
  assert.deepEqual(verseErrors({ id: 'p' }), []);
  assert.deepEqual(verseErrors(place([{ ref: '창 21:31', text: '그 곳을 브엘세바라 이름하였더라' }])), []);
  assert.ok(verseErrors(place([])).length);
  assert.ok(verseErrors(place('x')).length);
  const q = { ref: '창 21:31', text: '가' };
  assert.ok(verseErrors(place([q, { ...q, ref: '창 21:32' }, { ...q, ref: '창 21:33' }])).some(e => e.startsWith('invalid verses')));
  assert.ok(verseErrors(place([{ ref: '창 21', text: '가' }])).some(e => e.includes('1–2 verses')));
  assert.ok(verseErrors(place([{ text: '가' }])).some(e => e.includes('1–2 verses')));
  assert.ok(verseErrors(place([{ ref: '창 21:31', text: '' }])).some(e => e.includes('without text')));
  assert.ok(verseErrors(place([{ ref: '창 21:31', text: '가'.repeat(MAX_VERSE_CHARS + 1) }])).some(e => e.includes('over 200')));
  assert.deepEqual(verseErrors(place([{ ref: '창 21:31', text: '가'.repeat(MAX_VERSE_CHARS) }])), []);
  assert.ok(verseErrors(place([{ ref: '창 21:31', text: '“가”' }])).some(e => e.includes('bare quote')));
  assert.ok(verseErrors(place([q, q])).some(e => e.includes('duplicate')));
});

test('validate reports bad verses on a place', () => {
  const src = [{ label: 's', url: 'https://example.com' }];
  const ds = {
    collections: [{ id: 'ot', nameKo: '구약', color: '#C62F2F' }],
    places: [{ id: 'p1', nameKo: '가', nameEn: 'A', kind: 'city', coord: [35, 31], certainty: 'known', sources: src, verses: [{ ref: '창 1', text: '가' }] }],
    events: [], journeys: [], hymns: [], saints: [],
  };
  assert.ok(validate(ds).some(e => e.includes('verse ref must be')));
});

test('keyVerses: quotes with their 복음 자료실 verse link', () => {
  assert.deepEqual(keyVerses({ verses: [{ ref: '창 28:16–17', text: '가' }] }),
    [{ ref: '창 28:16–17', text: '가', url: 'https://www.churchofjesuschrist.org/study/scriptures/ot/gen/28?lang=kor&id=p16#p16', excerpt: false }]);
  assert.deepEqual(keyVerses({}), []);
  assert.deepEqual(keyVerses({ verses: [{ ref: 'x', text: '가' }] }), []);
});

test('data: key verses only on major places (tier ≥ 2), each quote ≤ 200 chars', () => {
  const ds = loadAllFromDisk(new URL('..', import.meta.url).pathname);
  const scores = importanceScores(ds);
  const withVerses = ds.places.filter(p => p.verses);
  assert.ok(withVerses.length >= 50, `only ${withVerses.length} places have key verses`);
  for (const p of withVerses) {
    assert.deepEqual(verseErrors(p), [], p.id);
    assert.ok(importanceTier(scores.get(p.id) || 0) >= 2, `${p.id} is not a major place`);
  }
});

test('sentenceCount and the mid-sentence check', () => {
  assert.equal(sentenceCount('그 곳 이름을 벧엘이라 하였더라 이 성의 옛 이름은 루스더라'), 1); // Bible: no punctuation
  assert.equal(sentenceCount('가라. 나는 왔다! 무엇이냐?'), 3);
  assert.equal(sentenceCount('“가라.” 하니라.'), 2);
  assert.ok(verseErrors(place([{ ref: '교성 57:3', text: '가라. 나는 왔다. 보라.' }])).some(e => e.includes('over 2 sentences')));
  assert.deepEqual(verseErrors(place([{ ref: '교성 57:3', text: '가라. 나는 왔다.' }])), []);
  assert.ok(verseErrors(place([{ ref: '교성 124:60', text: '되게 하라. 그리하여 생각하게 하고,' }])).some(e => e.includes('mid-sentence')));
  assert.ok(verseErrors(place([{ ref: '조역 1:3', text: '이사하였다. 맨체스터로 이사하였다－' }])).some(e => e.includes('mid-sentence')));
  assert.ok(verseErrors(place([{ ref: '조역 1:3', text: '가.', excerpt: 'yes' }])).some(e => e.includes('excerpt')));
});

test('matchesLive: whole verse, or whole sentences of it for an excerpt', () => {
  const live = '그리고 이같이 이르노라. 만일 하면, 여기 있느니라. 보라, 중심지이니라.';
  assert.ok(matchesLive({ text: live }, live));
  assert.ok(!matchesLive({ text: '보라, 중심지이니라.' }, live));                 // a part, not flagged
  assert.ok(matchesLive({ text: '보라, 중심지이니라.', excerpt: true }, live));
  assert.ok(matchesLive({ text: '그리고 이같이 이르노라.', excerpt: true }, live));
  assert.ok(!matchesLive({ text: '중심지이니라.', excerpt: true }, live));         // starts mid-sentence
  assert.ok(!matchesLive({ text: '만일 하면,', excerpt: true }, live));            // ends mid-sentence
  assert.ok(!matchesLive({ text: '보라, 중심지이니라', excerpt: true }, live));     // cut short
  assert.ok(!matchesLive({ text: live, excerpt: true }, live));                    // whole verse is not an excerpt
  assert.ok(matchesLive({ text: '내 나이 이사하였다.', excerpt: true }, '태어났다. … 내 나이 이사하였다. 그 후'));
});

test('verseFromHtml (offline fixture): verse number and empty markers dropped, text kept, entities decoded', () => {
  const html = readFileSync(new URL('./fixtures/verse-page.html', import.meta.url), 'utf8');
  assert.equal(verseFromHtml(html, 1), '들으라, 오 너희, 이 땅 곧 미주리 땅에 함께 모인 장로들아.');
  assert.equal(verseFromHtml(html, 2), '그 곳을 벧엘이라 하였더라 & 끝');
  assert.equal(verseFromHtml(html, 10), '열째 절.');
  assert.equal(verseFromHtml(html, 1 + 3), null); // no verse 4
  assert.throws(() => verseFromHtml(html, 3), /marker with text/);
});

test('chapterUrl: the Korean chapter page of a verse reference', () => {
  assert.equal(chapterUrl('조역 1:3'), 'https://www.churchofjesuschrist.org/study/scriptures/pgp/js-h/1?lang=kor');
  assert.equal(chapterUrl('교성 57:3'), 'https://www.churchofjesuschrist.org/study/scriptures/dc-testament/dc/57?lang=kor');
  assert.throws(() => chapterUrl('교성 57'));
});
