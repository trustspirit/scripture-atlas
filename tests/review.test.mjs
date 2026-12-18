import test from 'node:test';
import assert from 'node:assert/strict';
import { fmtYears, fmtCoord, extractQuotes, fmtMd, buildReview } from '../scripts/lib/review-format.mjs';
import { loadAllFromDisk } from './helpers.mjs';

test('formats years, coords and quotes', () => {
  assert.equal(fmtYears([-5, -5], true), '약 기원전 5년');
  assert.equal(fmtYears([30, 33]), '30년 – 33년');
  assert.equal(fmtCoord([35.2, 31.7]), '31.7, 35.2 (위도, 경도)');
  assert.equal(fmtCoord(null), '좌표 없음');
  assert.deepEqual(extractQuotes('가 “나” 다 “라”'), ['“나”', '“라”']);
  assert.match(fmtMd([['a'], ['x|y']]), /x\\\|y/);
});

test('buildReview covers real data and tolerates empty collections', () => {
  const ds = loadAllFromDisk(new URL('..', import.meta.url).pathname);
  const md = buildReview(ds, ds.collections);
  assert.match(md, /## 검증 체크리스트/);
  assert.match(md, /## 직접 인용/);
  assert.ok(!md.includes('undefined'));
  // Every collection has data now; an emptied one must still render a placeholder.
  assert.match(buildReview(ds, [...ds.collections, { id: 'empty', nameKo: '빈 컬렉션' }]), /v1에 데이터 없음/);
  // Task 54: hymns and 「성도들」 are listed under their era, not as collections
  assert.match(md, /## 교회 역사 \(history\)[\s\S]*### 성도들/);
  assert.match(md, /### 찬송가/);
});
