import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectionPatch, fallbackFor, UNSELECTED } from '../js/core/selection.js';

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
