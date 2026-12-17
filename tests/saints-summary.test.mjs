import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saintsSummaryErrors } from '../js/core/validate.js';

const ch = summary => ({ id: 'saints-4-37', summary });

test('saintsSummaryErrors flags the bare one-sentence scene list (Task 52)', () => {
  const list = '비야비센시오 가족이 에콰도르 엘코카에서 교회를 세워 가고, 2010년 아이티 지진이 포르토프랭스를 덮치며, 루푸타에는 송수관이 놓인다.';
  assert.equal(saintsSummaryErrors([ch(list)]).length, 1);
});

test('saintsSummaryErrors accepts one clear scene and 2–4 sentences with context', () => {
  assert.deepEqual(saintsSummaryErrors([ch('1820년 봄, 조셉 스미스는 집 근처 숲에서 기도하다가 첫번째 시현을 받았다.')]), []);
  const ok = '귀환 선교사 부부인 마르코와 클라우디아 비야비센시오는 2009년 엘코카로 이사했고, 교회 회원들을 찾아 모임을 열었다. '
    + '2009년 9월 오레야나 지부가 조직되어 마르코가 지부 회장이 되었다. 콩고 루푸타에서는 성도들이 손으로 송수관을 묻었다.';
  assert.deepEqual(saintsSummaryErrors([ch(ok)]), []);
});

test('saintsSummaryErrors caps a summary at four sentences, not counting quoted ones', () => {
  const five = '가였다. 나였다. 다였다. 라였다. 마였다.';
  assert.match(saintsSummaryErrors([ch(five)])[0], /5 sentences/);
  const quoted = '그는 “주님을 시험하라. 그리고 보라.”라는 속삭임을 느꼈다. 나였다. 다였다. 라였다.';
  assert.deepEqual(saintsSummaryErrors([ch(quoted)]), []);
  assert.match(saintsSummaryErrors([{ id: 'x' }])[0], /missing summary/);
});
