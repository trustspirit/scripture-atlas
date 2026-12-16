// Compares every key-verse quote (place.verses, Task 36) with the live Korean scripture page it cites
// (churchofjesuschrist.org ?lang=kor). Quotes must match the page word for word: the whole verse text, or for
// an `excerpt` whole sentences of it (js/core/verses.js matchesLive).
//   node scripts/check-verses.mjs              every quote
//   node scripts/check-verses.mjs --sample 10  10 random quotes (spot check)
// Exits 1 when a quote differs or a page cannot be read.
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from '../tests/helpers.mjs';
import { liveText, chapterUrl } from './lib/scripture-text.mjs';
import { matchesLive } from '../js/core/verses.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const ds = loadAllFromDisk(root);
let quotes = ds.places.flatMap(p => (p.verses || []).map(q => ({ id: p.id, ...q })));
const i = process.argv.indexOf('--sample');
if (i > 0) {
  const n = Number(process.argv[i + 1]) || 10;
  quotes = quotes.map(q => [Math.random(), q]).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
}

let bad = 0;
const queue = [...quotes];
const out = new Map();
async function worker() {
  while (queue.length) {
    const q = queue.shift();
    try {
      const live = await liveText(q.ref);
      out.set(q, matchesLive(q, live) ? 'OK' : `DIFF\n    data: ${q.text}\n    live: ${live}`);
    } catch (e) { out.set(q, `ERROR ${e.message}`); }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
for (const q of quotes) {
  const r = out.get(q);
  if (r !== 'OK') bad++;
  console.log(`${r === 'OK' ? 'OK  ' : 'FAIL'} ${q.id.padEnd(18)} ${q.ref.padEnd(12)} ${q.excerpt ? 'excerpt ' : ''}${[...q.text].length} chars${r === 'OK' ? '' : ' ' + r}  ${r === 'OK' ? '' : chapterUrl(q.ref)}`);
}
console.log(`\n${quotes.length - bad}/${quotes.length} quotes match the live page${bad ? `; ${bad} do not` : ''}.`);
process.exit(bad ? 1 : 0);
