import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verseSpan, verseErrors, keyVerses, MAX_VERSE_CHARS } from '../js/core/verses.js';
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
    [{ ref: '창 28:16–17', text: '가', url: 'https://www.churchofjesuschrist.org/study/scriptures/ot/gen/28?lang=kor&id=p16#p16' }]);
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
