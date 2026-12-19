// Every woman's name, checked offline against the Church's Korean text (Task 55): tests/fixtures/women-names.json
// caches the ?lang=kor verse text (scripture) or the page excerpt (「성도들」, 교회 역사 주제) that each
// `nameRefs` entry points at. `npm run check:women` compares that cache with the live pages; `-- --update`
// rewrites it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadAllFromDisk } from './helpers.mjs';
import { nameChecks, womenOf } from '../js/core/women.js';

const ds = loadAllFromDisk('.');
const cache = JSON.parse(readFileSync('tests/fixtures/women-names.json', 'utf8'));

test('every woman is named as the cached Korean text spells her, byte for byte', () => {
  const used = new Set();
  for (const w of womenOf(ds)) {
    const checks = nameChecks(w);
    assert.ok(checks.length, `${w.id}: no nameRefs`);
    for (const c of checks) {
      used.add(c.key);
      const text = cache[c.key];
      assert.equal(typeof text, 'string', `${w.id}: ${c.key} not cached (npm run check:women -- --update)`);
      for (const t of c.terms) assert.ok(text.includes(t), `${w.id}: "${t}" not in ${c.key}: ${text}`);
    }
  }
  // no stale entries: the cache holds exactly what the data cites
  assert.deepEqual(Object.keys(cache).filter(k => !used.has(k)), []);
});

test('the Book of Mormon names the coordinator and review checked by hand', () => {
  assert.ok(cache['니전 2:5'].includes('나의 모친 새라이아'));
  assert.ok(cache['앨 19:16'].includes('그 여자의 이름은 에이비시더라'));
  assert.ok(cache['앨 19:2'].includes('이제 왕후가'));
  for (const [k, t] of Object.entries(cache)) if (/^앨 (19|22):/.test(k)) assert.ok(!t.includes('왕비'), k);
});
