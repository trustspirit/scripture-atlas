// node scripts/export-review.mjs → review.md (gitignored) + a copy under .superpowers/.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_FILES, loadAll } from '../js/core/load.js';
import { buildReview } from './lib/review-format.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = async (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

const ds = await loadAll(readJson);
// Tag each place with its region file, for grouping.
const placesByRegion = await Promise.all(DATA_FILES.places.map(async p => {
  const region = p.split('/').pop().replace('.json', '');
  return (await readJson(p)).map(x => ({ ...x, _region: region }));
}));
ds.places = placesByRegion.flat();

// the date on the reader's own calendar (toISOString is UTC: a day behind in Korea until 9 a.m.)
const localDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const md = buildReview(ds, ds.collections, { generated: localDate(new Date()) });
const targets = [join(root, 'review.md'), join(root, '.superpowers/sdd/2026-12-13-scripture-atlas-v1/review.md')];
for (const t of targets) { mkdirSync(dirname(t), { recursive: true }); writeFileSync(t, md); }
console.log(`review.md: ${md.length} chars, ${md.split('\n').length} lines`);
