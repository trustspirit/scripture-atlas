// node scripts/link-saints.mjs → rewrites each 「성도들」 chapter's `eventIds` in data/saints.json (Task 54):
// the 교회 역사 events whose own sources cite the chapter's page. The card then shows the chapter inside those
// events. Run it after adding or removing a 「성도들」 source on an event; tests/saints-links.test.mjs fails
// while the two disagree. Only `eventIds` changes; the file keeps its order and format.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from '../tests/helpers.mjs';
import { saintsEventIds } from './lib/saints-links.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'data/saints.json');
const ds = loadAllFromDisk(root);
const byChapter = saintsEventIds(ds.saints, ds.events);
const saints = JSON.parse(readFileSync(file, 'utf8'));
let changed = 0;
const out = saints.map((c) => {
  const ids = byChapter.get(c.id) || [];
  const was = JSON.stringify(c.eventIds || []);
  if (was !== JSON.stringify(ids)) changed++;
  // eventIds sits right after placeIds
  const next = {};
  for (const [k, v] of Object.entries(c)) {
    if (k === 'eventIds') continue;
    next[k] = v;
    if (k === 'placeIds' && ids.length) next.eventIds = ids;
  }
  return next;
});
writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
console.log(`data/saints.json: ${changed} chapter(s) relinked, ${out.filter(c => c.eventIds).length} with events`);
