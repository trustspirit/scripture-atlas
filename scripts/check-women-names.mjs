// Checks that every woman of scripture in data/women.json is named as the Korean scriptures name her (Task 55):
// each term of each `nameRefs` entry (js/core/women.js nameChecks) must stand, byte for byte, in the live
// ?lang=kor text of its verse(s) on churchofjesuschrist.org.
//   node scripts/check-women-names.mjs
// Exits 1 when a term is missing or a page cannot be read.
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from '../tests/helpers.mjs';
import { liveText, chapterUrl } from './lib/scripture-text.mjs';
import { nameChecks } from '../js/core/women.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const ds = loadAllFromDisk(root);
let bad = 0, n = 0;
for (const w of ds.women) {
  for (const { ref, terms } of nameChecks(w)) {
    n++;
    let live;
    try { live = await liveText(ref); } catch (e) { bad++; console.log(`FAIL ${w.id} ${ref} ERROR ${e.message}`); continue; }
    const missing = terms.filter(t => !live.includes(t));
    if (missing.length) bad++;
    console.log(`${missing.length ? 'FAIL' : 'OK  '} ${w.nameKo.padEnd(14)} ${ref.padEnd(10)} ${terms.join(' + ')}${missing.length ? `  missing: ${missing.join(', ')}\n    live: ${live}\n    ${chapterUrl(ref)}` : ''}`);
  }
}
console.log(`\n${n - bad}/${n} name references match the live page${bad ? `; ${bad} do not` : ''}.`);
process.exit(bad ? 1 : 0);
