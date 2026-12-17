import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saintsSummaryErrors } from '../js/core/validate.js';

const ch = summary => ({ id: 'saints-4-37', summary });

test('saintsSummaryErrors flags the bare one-sentence scene list (Task 52)', () => {
  const list = '비야비센시오 가족이 에콰도르 엘코카에서 교회를 세워 가고, 2010년 아이티 지진이 포르토프랭스를 덮치며, 루푸타에는 송수관이 놓인다.';
  const errs = saintsSummaryErrors([ch(list)]);
  assert.ok(errs.some(e => /0 sentences|1 sentences/.test(e)), errs.join('\n'));
});

test('saintsSummaryErrors flags a clause chain even when the summary has two sentences', () => {
  const two = '가는 A를 했다. B는 C를 했고, D는 E를 했고, F는 G를 했고, H는 I를 했다.';
  const errs = saintsSummaryErrors([ch(two)]);
  assert.equal(errs.length, 1);
  assert.match(errs[0], /chains 4\+ clauses/);
});

test('saintsSummaryErrors accepts two to four sentences that introduce people and say why', () => {
  const ok = '2009년 귀환 선교사 부부 마르코와 클라우디아 비야비센시오는 에콰도르 엘코카로 이사해 흩어진 회원들을 모았다. '
    + '마르코는 새로 조직된 오레야나 지부의 회장으로 경험 없는 지도자들을 훈련했고, 대회 방송을 본 새 회원들은 자신들이 세계적인 조직에 속해 있음을 깨달았다.';
  assert.deepEqual(saintsSummaryErrors([ch(ok)]), []);
});

test('saintsSummaryErrors requires two sentences and caps at four', () => {
  assert.match(saintsSummaryErrors([ch('1820년 봄 열네 살 조셉 스미스는 숲에서 기도하다가 첫번째 시현을 받았다.')])[0], /1 sentences/);
  assert.match(saintsSummaryErrors([ch('가였다. 나였다. 다였다. 라였다. 마였다.')])[0], /5 sentences/);
  assert.match(saintsSummaryErrors([{ id: 'x' }])[0], /missing summary/);
});

test('saintsSummaryErrors does not count sentences inside quotation marks', () => {
  // four sentences of its own; the two "다." inside “…” would make six if they were counted
  const quoted = '그는 “가였다. 나였다.”라고 말했다. 다였다. 라였다. 마였다.';
  assert.deepEqual(saintsSummaryErrors([ch(quoted)]), []);
  // and clause links inside a quote are not a chain either
  const chainInQuote = '그는 “가고, 나며, 다고, 라였다.”라고 썼다. 그 뒤 그는 집으로 돌아갔다.';
  assert.deepEqual(saintsSummaryErrors([ch(chainInQuote)]), []);
  // straight, single and title quotes too
  for (const [o, c] of [['"', '"'], ['‘', '’'], ['「', '」']]) {
    assert.deepEqual(saintsSummaryErrors([ch(`그는 ${o}가였다. 나였다.${c}라고 말했다. 다였다. 라였다. 마였다.`)]), [], o);
  }
});

test('saintsSummaryErrors allows two links (three clauses) in a sentence and flags three links', () => {
  assert.deepEqual(saintsSummaryErrors([ch('가는 A를 했고, B는 C를 했으며, D는 E를 했다. 그 뒤 F는 집으로 돌아갔다.')]), []);
  assert.equal(saintsSummaryErrors([ch('가는 A를 했고, B는 C를 했으며, D는 E를 했고, F는 G를 했다. 그 뒤 H는 집으로 돌아갔다.')]).length, 1);
});
