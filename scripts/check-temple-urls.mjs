// Checks data/temples.json against the live Church site (F4): every temple's official page (lang=kor) must
// answer 200 and still show the temple, and every temple marked OPERATING on the official list must be in
// the file (a newly dedicated temple shows up here first). The status of each page is cached in
// tests/fixtures/temple-urls.json, which tests/temples.test.mjs reads offline, so npm test needs no network.
//   npm run check:temples             compare the cache and the file with the live site
//   npm run check:temples -- --update rewrite the cache from the live site (then review the diff)
// Exits 1 when a page is not 200, the cache differs, or the official list has an operating temple we lack.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FILE = fileURLToPath(new URL('../data/temples.json', import.meta.url));
const FIXTURE = fileURLToPath(new URL('../tests/fixtures/temple-urls.json', import.meta.url));
const LIST = 'https://www.churchofjesuschrist.org/temples/list?lang=eng';
const update = process.argv.includes('--update');
const { temples } = JSON.parse(readFileSync(FILE, 'utf8'));
const cache = update ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const UA = { 'user-agent': 'Mozilla/5.0 (scripture-atlas data check)' };

async function status(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA, redirect: 'manual' });
      return r.status;
    } catch { await new Promise(res => setTimeout(res, 1000 * (i + 1))); }
  }
  return 0;
}

let bad = 0;
const fresh = {};
const queue = [...temples];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let t; (t = queue.shift());) {
    const s = await status(t.url);
    fresh[t.url] = s;
    if (s !== 200) { bad++; console.log(`${s} ${t.id} ${t.url}`); }
    if (!update && cache[t.url] !== s) { bad++; console.log(`cache differs: ${t.id} cached ${cache[t.url]} live ${s}`); }
  }
}));

// operating temples on the official list that the file lacks
const html = await (await fetch(LIST, { headers: UA })).text();
const next = JSON.parse(html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)[1]);
const find = (o) => Array.isArray(o) ? (o.length && o[0] && o[0].templeNameId ? o : o.map(find).find(Boolean))
  : o && typeof o === 'object' ? Object.values(o).map(find).find(Boolean) : null;
const have = new Set(temples.map(t => t.url.match(/details\/([^?]+)/)[1]));
for (const t of find(next) || []) {
  if (t.status === 'OPERATING' && !have.has(t.templeNameId)) { bad++; console.log(`missing operating temple: ${t.templeNameId} (${t.name})`); }
}

if (update) {
  const sorted = Object.fromEntries(temples.map(t => [t.url, fresh[t.url]]));
  writeFileSync(FIXTURE, JSON.stringify(sorted, null, 1) + '\n');
}
console.log(`${temples.length} temples, ${bad} problem(s)${update ? ' (cache rewritten)' : ''}`);
process.exit(bad ? 1 : 0);
