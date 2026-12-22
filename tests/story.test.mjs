// What the player says at a stop (core/journey.js stopStory): the stop's own note, then the event as its card tells it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stopStory, firstSentence } from '../js/core/journey.js';
import { loadAllFromDisk } from './helpers.mjs';

const ev = { title: '빌립보의 루디아와 감옥', text: '바울이 루디아에게 침례를 주었다. 그 뒤 감옥에 갇혔다.' };

test('a note that only repeats the event’s title gives way to the event', () => {
  assert.deepEqual(stopStory({ note: '루디아와 감옥 (행 16:11–40)' }, ev), { note: '', text: ev.text });
  assert.deepEqual(stopStory({ note: '빌립보의 루디아와 감옥' }, ev), { note: '', text: ev.text });
});

test('a note with something of its own stays, before the event', () => {
  assert.deepEqual(stopStory({ note: '배로 네압볼리를 거쳐 옴' }, ev), { note: '배로 네압볼리를 거쳐 옴', text: ev.text });
});

test('only a note, only an event, neither; a text not in yet leaves the note as it is', () => {
  assert.deepEqual(stopStory({ note: '지나감' }, null), { note: '지나감', text: '' });
  assert.deepEqual(stopStory({}, ev), { note: '', text: ev.text });
  assert.deepEqual(stopStory({}, null), { note: '', text: '' });
  assert.deepEqual(stopStory({ note: '루디아와 감옥' }, { title: ev.title }), { note: '루디아와 감옥', text: '' });
});

test('firstSentence: up to its end, a quotation closed with it', () => {
  assert.equal(firstSentence(ev.text), '바울이 루디아에게 침례를 주었다.');
  assert.equal(firstSentence('그는 “나는 간다.”라고 말했다. 그리고 떠났다.'), '그는 “나는 간다.”라고 말했다.');
  assert.equal(firstSentence('약 3.5 km를 걸었다. 쉬었다.'), '약 3.5 km를 걸었다.');
  assert.equal(firstSentence('마침표 없는 글'), '마침표 없는 글');
  assert.equal(firstSentence(''), '');
});

test('on disk: every stop with an event tells it, and none says the same thing twice', () => {
  const ds = loadAllFromDisk('.');
  const events = new Map(ds.events.map(e => [e.id, e]));
  let told = 0;
  for (const j of ds.journeys) for (const s of j.stops) {
    const e = events.get(s.eventId);
    if (!e) continue;
    const { note, text } = stopStory(s, e);
    assert.equal(text, e.text, `${j.id}: ${e.id}`);
    assert.ok(!note || !e.title.includes(note.replace(/\s*\([^)]*\)/g, '')), `${j.id}: ${note} | ${e.title}`);
    assert.ok(firstSentence(text).length >= 8 && firstSentence(text).length <= text.length, firstSentence(text));
    told++;
  }
  assert.ok(told > 350, `${told} stops`);
});
