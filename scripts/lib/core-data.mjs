// data/core.json: every place, event, journey, hymn, 「성도들」 chapter and person (and the
// 후기의 선지자 / 여성들의 이야기 lists that point at people) without
// its card-only detail (js/core/lazy.js), grouped by source file. The app boots from it and fetches the
// source files only when a card shows their detail. Written by `npm run sw` (scripts/build-sw.mjs, before
// the precache it hashes); tests/lazy.test.mjs fails while it is out of date.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { DATA_FILES, CORE_FILE } from '../../js/core/load.js';
import { LAZY_KEYS, coreBundle } from '../../js/core/lazy.js';

/** Commons' storage path for a file name: "9/91" from the MD5 of the name with underscores for spaces. */
export function photoHash(file) {
  const h = createHash('md5').update(String(file).replace(/ /g, '_')).digest('hex');
  return `${h[0]}/${h.slice(0, 2)}`;
}

/** The core.json text for the data under `root` (compact: it is read by code, not people). */
export function coreJson(root) {
  const files = Object.fromEntries(LAZY_KEYS.map(k => [k, Object.fromEntries(DATA_FILES[k].map(p => [p, JSON.parse(readFileSync(join(root, p), 'utf8'))]))]));
  return `${JSON.stringify(coreBundle(files, { photoHash }))}\n`;
}

export function writeCore(root) {
  const text = coreJson(root);
  const file = join(root, CORE_FILE);
  let old = '';
  try { old = readFileSync(file, 'utf8'); } catch { /* first run */ }
  if (old === text) return false;
  writeFileSync(file, text);
  return true;
}
