import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChapters, parseToc, parseSectionIndex, parseVerses } from '../scripts/lib/study-parse.mjs';
import { refQuery } from '../js/core/aliases.js';
import { bookOfSlug } from '../js/core/refs.js';

const at = (text) => { const c = parseChapters(text, refQuery); return c && c.at.map(([b, x, y]) => `${b} ${x}-${y}`); };

test('parseChapters: chapters, a list, a whole book; the date and the summary around them left out', () => {
  assert.deepEqual(at('6월 1일~7일 룻기; 사무엘상 1~7장'), ['룻 0-999999', '삼상 1000-7999']);
  assert.deepEqual(at('사사기 2~4장; 6~8장; 13~16장 사사기 2~4장에 있는 성구를 이해하는 데'), ['삿 2000-4999', '삿 6000-8999', '삿 13000-16999']);
  assert.deepEqual(at('1월 13일~19일 조셉 스미스—역사 1:1~26 “나는 … 빛기둥을 보았으며”'), ['조역 1001-1026']);
  assert.deepEqual(at('교리와 성약 12~17편; 조셉 스미스—역사 1:66~75'), ['교성 12000-17999', '조역 1066-1075']);
  assert.equal(at('성탄절'), null);
  assert.equal(parseChapters('6월 1일~7일 룻기; 사무엘상 1~7장', refQuery).title, '룻기; 사무엘상 1~7장');
});

test('parseChapters: a run across books covers the books between', () => {
  assert.deepEqual(at('모사이야서 29장~앨마서 4장'), ['모사 29000-999999', '앨 0-4999']);
  assert.deepEqual(at('이노스서~몰몬의 말씀'), ['이노 0-999999', '예이 0-999999', '옴 0-999999', '몰말 0-999999']);
  assert.equal(parseChapters('10월 21일~27일 제3니파이 27장~제4니파이', refQuery).title, '제 3 니파이 27장~제 4 니파이');
  assert.deepEqual(at('요한1서~요한3서; 유다서'), ['요일 0-999999', '요이 0-999999', '요삼 0-999999', '유 0-999999']);
});

test('parseToc: each page once, under the base only', () => {
  const html = '<a href="/study/manual/x/01?lang=kor"><span>창세기</span> 1장</a><a href="/study/manual/x/01?lang=kor">또</a><a href="/study/manual/y/02?lang=kor">다른</a>';
  assert.deepEqual(parseToc(html, 'manual/x'), [{ path: 'manual/x/01', text: '창세기 1장' }]);
});

test('parseSectionIndex: an article once with its sections; a row linked to the wrong article goes by its title', () => {
  const row = (s, t, p) => `<tr><td>교리와 성약 ${s}편</td><td><a href="/study/manual/revelations-in-context/${p}?lang=kor">${t}</a></td></tr>`;
  const r = parseSectionIndex(row(42, '율법', 'the-law') + row(75, '선교사들', 'quit') + row(76, '선교사들', 'quit') + row(79, '선교사들', 'the-law'), refQuery);
  assert.deepEqual(r.map(x => [x.title, x.path.split('/').pop(), x.at.length]), [['율법', 'the-law', 1], ['선교사들', 'quit', 3]]);
});

test('parseVerses: verse links by book, ranges filled, chapters without a verse left out', () => {
  const html = '<article><a href="/study/scriptures/nt/matt/3?lang=eng&amp;id=p13-p15#p13">a</a><a href="/study/scriptures/nt/matt/3?lang=eng&amp;id=p13#p13">b</a><a href="/study/scriptures/bofm/1-ne/20?lang=eng">c</a><a href="/study/scriptures/bofm/2-ne/31?lang=eng&amp;id=p5,p7#p5">d</a></article>';
  assert.deepEqual(parseVerses(html, bookOfSlug), { 마: [3013, 3014, 3015], 니후: [31005, 31007] });
});
