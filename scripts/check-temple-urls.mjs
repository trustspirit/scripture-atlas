// Checks data/temples.json against the live Church site (F4): every temple's official page (lang=kor) must
// answer 200, every temple marked OPERATING or RENOVATION on the official list must be in the file (a newly
// dedicated temple shows up here first; a dedicated temple listed OPENING SOON while it is renovated counts as
// RENOVATION), and each entry's status must match the list (OPERATING = no
// `status` field, RENOVATION = `status: "renovation"`; a temple that closes or reopens shows up here). The status of each page is cached in
// tests/fixtures/temple-urls.json, which tests/temples.test.mjs reads offline, so npm test needs no network.
//   npm run check:temples             compare the cache and the file with the live site
//   npm run check:temples -- --update rewrite the cache from the live site (then review the diff)
// Exits 1 when a page is not 200, the cache differs, a temple is missing or its status differs from the list.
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
const STATUS = { OPERATING: undefined, RENOVATION: 'renovation' };
const have = new Map(temples.map(t => [t.url.match(/details\/([^?]+)/)[1], t]));
const listed = new Set();
// A dedicated temple closed for renovation may be listed OPENING SOON until its rededication (the Salt Lake
// Temple, 2019–2027): it counts as RENOVATION when the file has it as a dedicated temple in renovation. Any
// other OPENING SOON temple is new (not yet dedicated) and is left out like ANNOUNCED or CONSTRUCTION.
const REOPENING = (t) => t.status === 'OPENING SOON' && have.has(t.templeNameId) && have.get(t.templeNameId).status === 'renovation';
for (const raw of find(next) || []) {
  const t = REOPENING(raw) ? { ...raw, status: 'RENOVATION' } : raw;
  if (!(t.status in STATUS)) continue;
  listed.add(t.templeNameId);
  const ours = have.get(t.templeNameId);
  if (!ours) { bad++; console.log(`missing ${t.status.toLowerCase()} temple: ${t.templeNameId} (${t.name})`); continue; }
  if (ours.status !== STATUS[t.status]) { bad++; console.log(`status differs: ${ours.id} is ${ours.status || 'operating'}, list says ${t.status}`); }
}
for (const [slug, t] of have) {
  if (!listed.has(slug)) { bad++; console.log(`no longer operating or in renovation on the list: ${t.id}`); }
}

if (update) {
  const sorted = Object.fromEntries(temples.map(t => [t.url, fresh[t.url]]));
  writeFileSync(FIXTURE, JSON.stringify(sorted, null, 1) + '\n');
}
console.log(`${temples.length} temples, ${bad} problem(s)${update ? ' (cache rewritten)' : ''}`);
process.exit(bad ? 1 : 0);
