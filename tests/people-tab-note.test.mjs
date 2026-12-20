// The 인물 tab when data/people.json (the people's summaries and stories) did not load: the list of names stays
// (they are in the core), and above it a note says the text is missing, with 다시 시도. While the file is on its
// way, or once it is in, no note: the names are already there and the summaries fill in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakedom.mjs';

installFakeDom();
const { peopleTextNote, PEOPLE_TEXT_FAILED } = await import('../js/ui/browse/common.js');

test('people tab: a note with 다시 시도 only when the people text failed', () => {
  assert.equal(peopleTextNote({ status: 'ready' }, () => {}), null);
  assert.equal(peopleTextNote({ status: 'pending' }, () => {}), null);
  let tried = 0;
  const note = peopleTextNote({ status: 'failed' }, () => { tried++; });
  assert.ok(note.classList.contains('pend--failed'));
  assert.ok(note.textContent.startsWith(PEOPLE_TEXT_FAILED), note.textContent);
  const retry = note.querySelector('.pend__retry');
  assert.equal(retry.textContent, '다시 시도');
  retry.dispatch('click');
  assert.equal(tried, 1);
});
