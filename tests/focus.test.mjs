// Where the keyboard goes when the control that had it was drawn again, hidden or taken away (core/focus.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { openOf, focusPlan } from '../js/core/focus.js';

const none = { card: null, detail: null, player: false, search: false };
const plan = (o) => focusPlan({ key: null, was: none, now: none, keyboard: true, lost: true, openers: {}, ...o });

test('openOf: what is open, named as the list rows are', () => {
  assert.deepEqual(openOf({ selectedPlaceId: 'jerusalem' }), { card: 'place:jerusalem', detail: null, player: false, search: false });
  assert.deepEqual(openOf({ selectedTempleId: 't', selectedPersonId: 'paul' }), { card: 'temple:t', detail: 'person:paul', player: false, search: false });
  assert.deepEqual(openOf({ selectedJourneyId: 'j', player: true, selectedPlaceId: 'p' }), { card: null, detail: 'journey:j', player: true, search: false });
});

test('drawn again: the same control, by its key', () => {
  assert.equal(plan({ key: 'strip:3', now: { ...none, detail: 'journey:j', player: true }, was: { ...none, detail: 'journey:j', player: true } })[0], 'strip:3');
  assert.deepEqual(plan({ key: 'item:place:rome', keyboard: false }), ['item:place:rome'], 'a mouse needs no more than that');
  assert.deepEqual(plan({ key: 'strip:3', keyboard: false }), [], 'a stop clicked in the player: Space stays 재생 / 일시정지');
});

test('a row opened by key: the card’s title; stepping rows and the search box keep the keyboard', () => {
  const card = { ...none, card: 'place:rome' };
  assert.equal(plan({ key: 'item:place:rome', lost: false, now: card })[0], 'card');
  assert.deepEqual(plan({ key: 'item:place:rome', lost: false, now: card, keyboard: false }), []);
  assert.deepEqual(plan({ key: 'stop:4', lost: false, now: card }), []);
  assert.deepEqual(plan({ key: null, lost: false, now: card }), [], 'the search box');
});

test('a card closed: back to what opened it, else its row, else what is behind it', () => {
  const was = { ...none, card: 'place:rome' };
  assert.deepEqual(plan({ was, openers: { card: 'stop:4' } }).slice(0, 2), ['stop:4', 'item:place:rome']);
  assert.equal(plan({ was }).at(-1), 'map');
  assert.ok(plan({ was: { ...was, detail: 'journey:j' }, now: { ...none, detail: 'journey:j' } }).includes('detail'));
});

test('a journey or person opened: its title; closed: its row', () => {
  assert.equal(plan({ key: 'item:journey:j', now: { ...none, detail: 'journey:j' } }).find(k => !k.includes(':')), 'detail');
  assert.equal(plan({ was: { ...none, detail: 'person:paul' } })[0], 'item:person:paul');
});

test('the player opened: its play button; closed: the journey', () => {
  const j = { ...none, detail: 'journey:j' };
  assert.equal(plan({ was: j, now: { ...j, player: true } })[0], 'player');
  assert.equal(plan({ was: { ...j, player: true }, now: j })[0], 'detail');
});

test('a button in the results that is gone (더 보기, 모두 보기): the search box, whose arrows drive the list', () => {
  const on = { ...none, search: true };
  assert.equal(plan({ was: on, now: on })[0], 'search');
});
