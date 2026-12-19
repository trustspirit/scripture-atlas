// Checks that every woman in data/women.json is named as the Church's Korean text names her (Task 55): each
// term of each `nameRefs` entry (js/core/women.js nameChecks) must stand, byte for byte, in the live text —
// the ?lang=kor verse(s) for a woman of scripture, the 「성도들」 chapter or 교회 역사 주제 page for a woman of
// Church history. The text it checks is cached in tests/fixtures/women-names.json, which
// tests/women-names.test.mjs reads offline, so npm test checks every name without the network.
//   npm run check:women             compare the cache and every name with the live pages
//   npm run check:women -- --update rewrite the cache from the live pages (then review the diff)
// Exits 1 when a term is missing, the cache differs from the live page, or a page cannot be read.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from '../tests/helpers.mjs';
import { liveText, livePageText } from './lib/scripture-text.mjs';
import { nameChecks, womenOf } from '../js/core/women.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const FIXTURE = fileURLToPath(new URL('../tests/fixtures/women-names.json', import.meta.url));
const update = process.argv.includes('--update');
const ds = loadAllFromDisk(root);
const cache = update ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));

/** For a page, the cache keeps only each term with up to 30 characters after it, as the page has it. */
const excerpt = (text, term) => {
  const i = text.indexOf(term);
  return i < 0 ? null : text.slice(i, i + term.length + 30).trim();
};

let bad = 0, n = 0;
for (const w of womenOf(ds)) {
  for (const c of nameChecks(w)) {
    n++;
    let live;
    try { live = c.ref ? await liveText(c.ref) : await livePageText(c.url); } catch (e) { bad++; console.log(`FAIL ${w.id} ${c.key} ERROR ${e.message}`); continue; }
    const missing = c.terms.filter(t => !live.includes(t));
    const cached = c.ref ? live : c.terms.map(t => excerpt(live, t)).filter(Boolean).join(' … ');
    let stale = false;
    if (update) cache[c.key] = c.ref ? live : [...new Set([...(cache[c.key] || '').split(' … ').filter(Boolean), ...cached.split(' … ')])].join(' … ');
    else if (c.ref) stale = cache[c.key] !== live;
    else stale = !(cache[c.key] || '').split(' … ').every(x => x && live.includes(x));
    if (missing.length || stale) bad++;
    const why = [missing.length ? `missing: ${missing.join(', ')}` : '', stale ? 'cache differs from the live page (run with --update and review)' : ''].filter(Boolean).join('; ');
    console.log(`${why ? 'FAIL' : 'OK  '} ${w.nameKo.padEnd(14)} ${(c.ref || 'page').padEnd(10)} ${c.terms.join(' + ')}${why ? `  ${why}\n    ${c.ref || c.url}` : ''}`);
  }
}
if (update) {
  writeFileSync(FIXTURE, JSON.stringify(Object.fromEntries(Object.entries(cache).sort(([a], [b]) => a.localeCompare(b))), null, 2) + '\n');
  console.log(`wrote ${Object.keys(cache).length} entries to tests/fixtures/women-names.json`);
}
console.log(`\n${n - bad}/${n} name references match the live page${bad ? `; ${bad} do not` : ''}.`);
process.exit(bad ? 1 : 0);
