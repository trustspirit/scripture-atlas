import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_FILES } from '../js/core/load.js';
import { resolveSharedLegs } from '../js/core/journey.js';

export function loadAllFromDisk(root) {
  const ds = {};
  for (const [key, paths] of Object.entries(DATA_FILES)) {
    ds[key] = paths.flatMap(p => JSON.parse(readFileSync(join(root, p), 'utf8')));
  }
  ds.journeys = resolveSharedLegs(ds.journeys); // as loadAll does
  return ds;
}
