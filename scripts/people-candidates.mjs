// Maintenance aid for data/people.json (F3 key people). For each person it lists the events whose title or
// text names one of the person's aliases (or shared bare names) but that are NOT tagged, and the tagged
// events that name none of them. A name match is only a candidate: the tags in people.json were each
// checked against the event text (mere mentions, same-name different people and place names such as
// 하이럼 = Hiram, Ohio or 몰몬의 물 were left out), so read the text before adding anything this prints.
//   node scripts/people-candidates.mjs                 every person
//   node scripts/people-candidates.mjs moses,paul      only these ids
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from '../tests/helpers.mjs';
import { namesIn } from '../js/core/kings.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const ds = loadAllFromDisk(root);
const people = JSON.parse(readFileSync(new URL('../data/people.json', import.meta.url), 'utf8'));
const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null;
const byId = new Map(ds.events.map(e => [e.id, e]));

const words = (p) => [p.nameKo, ...(p.aliases || []), ...(p.sharedAliases || [])];
const hay = (e) => `${e.title} ${e.text || ''}`;
const snippet = (e, w) => {
  const h = hay(e);
  const i = h.indexOf(w, e.title.length);
  return i < 0 ? '' : h.slice(Math.max(e.title.length, i - 40), i + 40).replace(/\s+/g, ' ');
};

for (const p of people) {
  if (only && !only.has(p.id)) continue;
  const tagged = new Set(p.eventIds);
  const ws = words(p);
  const untagged = [];
  for (const e of ds.events) {
    if (tagged.has(e.id) || !p.collections.includes(e.collection)) continue;
    const w = ws.find(w => namesIn(hay(e), w));
    if (w) untagged.push(`  + ${e.id} | ${e.title} | ${snippet(e, w)}`);
  }
  const silent = p.eventIds.filter(id => byId.has(id) && !ws.some(w => namesIn(hay(byId.get(id)), w)));
  if (!untagged.length && !silent.length) continue;
  console.log(`\n### ${p.id} ${p.nameKo}${p.qualifierKo ? ` (${p.qualifierKo})` : ''}`);
  if (untagged.length) console.log(`name matches not tagged (${untagged.length}):\n${untagged.join('\n')}`);
  if (silent.length) console.log(`tagged, name not in title/text: ${silent.join(', ')}`);
}
