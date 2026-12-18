// Task 62's row rule on the journey card's 「다른 학설 경로」 (Task 61 merge): 3 or fewer all open, 4 or more the
// first 3 open and the rest folded rows. Drawn by js/ui/browse/journey.js on tests/fakedom.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { installFakeDom } from './fakedom.mjs';
import { loadAllFromDisk } from './helpers.mjs';

installFakeDom();
const { buildIndex } = await import('../js/core/query.js');
const { createJourneyDetail } = await import('../js/ui/browse/journey.js');

const base = loadAllFromDisk(fileURLToPath(new URL('..', import.meta.url)));

function altRows(n) {
  const exodus = base.journeys.find(j => j.id === 'ot-exodus');
  const alt = exodus.alternates[0];
  const j = { ...exodus, id: 'test-alts', alternates: Array.from({ length: n }, (_, k) => ({ ...alt, nameKo: `제안 ${k + 1}` })) };
  const ds = { ...base, journeys: [...base.journeys, j] };
  const index = buildIndex(ds);
  const jd = document.createElement('div');
  document.body.replaceChildren(jd);
  const colById = new Map(ds.collections.map(c => [c.id, c]));
  const view = createJourneyDetail({ ds, index, act: {}, sch: ds.schematics[0], colById }, { jd, inDrawer: () => false });
  view.render({ selectedJourneyId: 'test-alts', step: 0, player: false });
  const sec = jd.querySelector('section[data-nav="다른 학설"]');
  assert.ok(sec);
  return sec.querySelector('ol.pc-rows').children.map(r => (r.querySelector(':scope > details').open ? '1' : '0')).join('');
}

test('다른 학설 경로: rows under the card rule', () => {
  assert.equal(altRows(1), '1');
  assert.equal(altRows(3), '111');
  assert.equal(altRows(4), '1110');
  assert.equal(altRows(5), '11100');
});
