// The browser tab's title: what is open (core/title.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { titleFor, SITE } from '../js/core/title.js';

const names = {
  place: (id) => ({ rome: '로마' })[id], journey: (id) => ({ j: '바울의 2차 선교 여행' })[id],
  person: (id) => ({ paul: '바울' })[id], temple: (id) => ({ seoul: '한국 서울 성전' })[id],
};
const t = (s) => titleFor({ surface: 'map', ...s }, names);

test('the innermost thing open, then the site', () => {
  assert.equal(t({}), SITE);
  assert.equal(t({ selectedPlaceId: 'rome' }), '로마 — 경전 지도');
  assert.equal(t({ selectedJourneyId: 'j' }), '바울의 2차 선교 여행 — 경전 지도');
  assert.equal(t({ selectedJourneyId: 'j', selectedPlaceId: 'rome' }), '로마 — 경전 지도');
  assert.equal(t({ selectedJourneyId: 'j', selectedPlaceId: 'rome', player: true }), '바울의 2차 선교 여행 — 경전 지도', 'the player’s stop is not a card');
  assert.equal(t({ selectedPersonId: 'paul' }), '바울 — 경전 지도');
  assert.equal(t({ selectedTempleId: 'seoul' }), '한국 서울 성전 — 경전 지도');
  assert.equal(t({ surface: 'schematic' }), '몰몬경 개략도 — 경전 지도');
  assert.equal(t({ selectedTempleId: 'later' }), SITE, 'its file is not in yet');
});
