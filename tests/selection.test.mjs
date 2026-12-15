import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectionPatch, fallbackFor, badgeSelection, UNSELECTED } from '../js/core/selection.js';

test('selectionPatch clears the old place and marks the new one', () => {
  assert.deepEqual(selectionPatch('ai', 'bethel'), [['ai', UNSELECTED], ['bethel', { selected: true, fallback: false }]]);
});

test('selectionPatch from or to nothing touches one place', () => {
  assert.deepEqual(selectionPatch(null, 'ai'), [['ai', { selected: true, fallback: false }]]);
  assert.deepEqual(selectionPatch('ai', null), [['ai', UNSELECTED]]);
});

test('selectionPatch is empty when the selection does not change', () => {
  assert.deepEqual(selectionPatch('ai', 'ai'), []);
  assert.deepEqual(selectionPatch(null, undefined), []);
});

test('fallbackFor: no selection never shows the fallback name', () => {
  assert.equal(fallbackFor({ selected: false, namesHidden: true }), false);
});

test('fallbackFor: a placed label needs no fallback; a collided one does', () => {
  assert.equal(fallbackFor({ selected: true, placed: true }), false);
  assert.equal(fallbackFor({ selected: true, placed: false }), true);
});

test('fallbackFor: hidden place names (journey open) always use the fallback', () => {
  assert.equal(fallbackFor({ selected: true, namesHidden: true, placed: false }), true);
});

test('fallbackFor: an off-screen place keeps its current fallback', () => {
  assert.equal(fallbackFor({ selected: true, onScreen: false, current: true }), true);
  assert.equal(fallbackFor({ selected: true, onScreen: false, current: false }), false);
});

test('fallbackFor: a fallback turns off once the label is placed on screen', () => {
  assert.equal(fallbackFor({ selected: true, placed: true, onScreen: true, current: true }), false);
});

test('badgeSelection emphasises a sole stop and hides a merged one', () => {
  const m = [['ai'], ['bethel', 'ai'], ['jericho']];
  assert.deepEqual(badgeSelection(m, 'ai'), [{ sel: true, hide: false }, { sel: false, hide: true }, { sel: false, hide: false }]);
});

test('badgeSelection with no selection leaves every stop plain', () => {
  assert.deepEqual(badgeSelection([['ai'], ['bethel', 'ai']], null), [{ sel: false, hide: false }, { sel: false, hide: false }]);
});

test('badgeSelection with a known cover emphasises only that stop and hides the rest of the place', () => {
  const m = [['ai'], ['bethel', 'ai'], ['ai'], ['jericho']];
  assert.deepEqual(badgeSelection(m, 'ai', 2), [{ sel: false, hide: true }, { sel: false, hide: true }, { sel: true, hide: false }, { sel: false, hide: false }]);
  assert.deepEqual(badgeSelection(m, 'ai', null).map(s => s.sel), [false, false, false, false]);
  assert.deepEqual(badgeSelection(m, 'ai', null).map(s => s.hide), [true, true, true, false]);
});

test('fallbackFor: a detail place below its minzoom shows no fallback (its label is filtered, not collided)', () => {
  assert.equal(fallbackFor({ selected: true, placed: false, belowMinzoom: true }), false);
  assert.equal(fallbackFor({ selected: true, placed: false, belowMinzoom: true, current: true }), false);
  assert.equal(fallbackFor({ selected: true, placed: false, belowMinzoom: false }), true);
  // with a journey open (names hidden) the stop's fallback still applies
  assert.equal(fallbackFor({ selected: true, namesHidden: true, belowMinzoom: true }), true);
});
