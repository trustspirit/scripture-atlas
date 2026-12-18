// Task 54: a 「성도들」 chapter shows inside the 교회 역사 events whose own sources cite it (data/saints.json
// `eventIds`, written by scripts/link-saints.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saintsEventIds, pageOf } from '../scripts/lib/saints-links.mjs';
import { loadAllFromDisk } from './helpers.mjs';

test('saintsEventIds: 교회 역사 events citing a chapter page, in any language, each once', () => {
  const saints = [{ id: 'c1', url: 'https://x.org/saints-v1/01-ask?lang=kor' }, { id: 'c2', url: 'https://x.org/saints-v1/02' }];
  const events = [
    { id: 'e1', placeId: 'p', collection: 'history', sources: [{ url: 'https://x.org/saints-v1/01-ask?lang=eng' }, { url: 'https://x.org/saints-v1/01-ask' }] },
    { id: 'e2', placeId: 'p', collection: 'nt', sources: [{ url: 'https://x.org/saints-v1/01-ask' }] },
    { id: 'e3', placeId: null, collection: 'history', sources: [{ url: 'https://x.org/saints-v1/02' }] },
    { id: 'e4', placeId: 'q', collection: 'history', sources: [{ url: 'https://x.org/saints-v1/02/' }, {}] },
  ];
  const m = saintsEventIds(saints, events);
  assert.deepEqual(m.get('c1'), ['e1']);
  assert.deepEqual(m.get('c2'), ['e4']);
  assert.equal(pageOf('https://a/b/?lang=kor#x'), 'https://a/b');
});

test('on disk: each chapter lists exactly the events that cite it (run node scripts/link-saints.mjs)', () => {
  const ds = loadAllFromDisk('.');
  const want = saintsEventIds(ds.saints, ds.events);
  for (const c of ds.saints) assert.deepEqual(c.eventIds || [], want.get(c.id) || [], `${c.id}: run node scripts/link-saints.mjs`);
});
