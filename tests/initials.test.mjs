// js/core/initials.js: the 장소 list's way to a letter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialOf, INITIALS, firstAt } from '../js/core/initials.js';

test('initialOf: the first consonant as a Korean index files it', () => {
  assert.equal(initialOf('가나안'), 'ㄱ');
  assert.equal(initialOf('까치'), 'ㄱ', 'a doubled one stands with its single');
  assert.equal(initialOf('예루살렘'), 'ㅇ');
  assert.equal(initialOf('힐램 성'), 'ㅎ');
  assert.equal(initialOf('Nauvoo'), null);
  assert.equal(initialOf(''), null);
  assert.equal(INITIALS.length, 14);
});

test('firstAt: the first name at a letter, else the next letter that has one', () => {
  const names = ['가나안', '나사렛', '바벨론', '하란'];
  assert.equal(firstAt(names, 'ㄴ'), 1);
  assert.equal(firstAt(names, 'ㄷ'), 2);
  assert.equal(firstAt(names, 'ㅎ'), 3);
  assert.equal(firstAt(['가나안'], 'ㅎ'), -1);
});
