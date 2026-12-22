import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  DETAIL_FIELDS, detailFields, coreItem, coreBundle, mergeDetail, fileIndex, placeCardFiles, journeyFiles, personFiles,
} from '../js/core/lazy.js';
import { DATA_FILES, BOOT_FILES, LAZY_FILES, CORE_FILE, loadCore, createDetailLoader } from '../js/core/load.js';
import { buildIndex, visiblePlaces, withContent } from '../js/core/query.js';
import { searchResults } from '../js/core/search.js';
import { coreJson, photoHash } from '../scripts/lib/core-data.mjs';
import { precacheList } from '../scripts/lib/precache.mjs';
import { loadAllFromDisk } from './helpers.mjs';

// Final review I1: the first frame waits only for data/core.json (every item, no card-only detail); the
// source files fill in each card's detail when it is shown.
const root = fileURLToPath(new URL('..', import.meta.url));
const readJson = async (p) => JSON.parse(readFileSync(root + p, 'utf8'));
const state = (ds) => ({ collections: new Set(ds.collections.map(c => c.id)), yearRange: null, query: '' });

test('data/core.json is current with the data files (run npm run sw)', () => {
  assert.equal(readFileSync(root + CORE_FILE, 'utf8'), coreJson(root), 'data/core.json is stale: run npm run sw');
});

test('coreItem drops only the detail fields; an event with no place keeps its text', () => {
  const p = { id: 'x', nameKo: '엑스', coord: [1, 2], summary: 's', sources: [{}], photos: [{ file: 'a.jpg' }] };
  assert.deepEqual(coreItem('places', p), { id: 'x', nameKo: '엑스', coord: [1, 2], photos: [{ file: 'a.jpg' }] });
  assert.deepEqual(coreItem('events', { id: 'e', placeId: null, text: 't', sources: [] }), { id: 'e', placeId: null, text: 't' });
  assert.deepEqual(coreItem('events', { id: 'e', placeId: 'x', text: 't', sources: [] }), { id: 'e', placeId: 'x' });
  assert.ok(!detailFields('events', { placeId: null }).includes('text'));
  assert.equal(p.summary, 's', 'the source item is left as it is');
});

test('the core keeps every field the map, lists, counts, filters and search read', () => {
  for (const f of ['photos', 'modern', 'coord', 'kind', 'temple', 'minzoom', 'seeAlso']) assert.ok(!DETAIL_FIELDS.places.includes(f), f);
  for (const f of ['title', 'refs', 'year', 'received', 'placeId']) assert.ok(!DETAIL_FIELDS.events.includes(f), f);
  for (const f of ['summary', 'stops', 'alternates', 'related']) assert.ok(!DETAIL_FIELDS.journeys.includes(f), f);
  for (const f of ['titleKo', 'titleEn', 'numbers', 'places', 'url']) assert.ok(!DETAIL_FIELDS.hymns.includes(f), f);
});

test('the core alone gives the same visible places, counts and search results as the full data', async () => {
  const full = withContent(loadAllFromDisk(root));
  const { ds } = await loadCore(readJson);
  const core = withContent(ds);
  assert.deepEqual(core.collections.map(c => c.id), full.collections.map(c => c.id));
  for (const key of ['places', 'events', 'journeys', 'hymns', 'saints', 'people']) {
    assert.deepEqual(core[key].map(x => x.id), full[key].map(x => x.id), key);
  }
  // the lists point at people: the same people, the same order, the same group fields
  for (const key of ['prophets', 'women']) assert.deepEqual(core[key], full[key], key);
  const fi = buildIndex(full), ci = buildIndex(core);
  const s = state(full);
  const ids = (r) => [r.mapped.map(p => p.id), r.unmapped.map(p => p.id)];
  assert.deepEqual(ids(visiblePlaces(ci, core, s)), ids(visiblePlaces(fi, full, s)));
  const nt = { ...s, collections: new Set(['nt']), yearRange: [-100, 200] };
  assert.deepEqual(ids(visiblePlaces(ci, core, nt)), ids(visiblePlaces(fi, full, nt)));
  for (const query of ['교성 76', '행 17', '이스탄불', '모르몬', '1009장', '2권 3장', '감람산', '나부']) {
    assert.deepEqual(searchResults(ci, core, { ...s, query }), searchResults(fi, full, { ...s, query }), query);
    assert.deepEqual(ids(visiblePlaces(ci, core, { ...s, query })), ids(visiblePlaces(fi, full, { ...s, query })), query);
  }
});

test('core place photos carry Commons storage hashes', async () => {
  assert.equal(photoHash('Temple Mount (Aerial view, 2007) 07.jpg'), '9/91');
  const bundle = coreBundle({ places: { 'p.json': [{ id: 'a', photos: [{ file: 'Temple Mount (Aerial view, 2007) 07.jpg' }] }] } }, { photoHash });
  assert.equal(bundle.places['p.json'][0].photos[0].hash, '9/91');
});

test('mergeDetail fills the core objects in place, only with detail fields', () => {
  const j = { id: 'j', stops: [{ placeId: 'a', via: [[1, 1]] }] };
  const n = mergeDetail('journeys', new Map([['j', j]]), [{ id: 'j', stops: [{ placeId: 'a' }], sources: [{ label: 's' }] }, { id: 'zz', sources: [] }]);
  assert.equal(n, 1);
  assert.deepEqual(j.sources, [{ label: 's' }]);
  assert.deepEqual(j.stops[0].via, [[1, 1]], 'resolved stops are kept');
});

test('placeCardFiles and journeyFiles name the source files a card or a journey reads', async () => {
  const { ds, files } = await loadCore(readJson);
  const index = buildIndex(ds);
  const jer = placeCardFiles(files, index, 'jerusalem');
  assert.ok(jer.includes('data/places/levant.json'));
  assert.ok(jer.includes('data/events/ot.json') && jer.includes('data/events/nt.json'));
  assert.equal(new Set(jer).size, jer.length);
  assert.ok(placeCardFiles(files, index, 'jerusalem', 'paul-journey-1').includes('data/journeys/nt.json'));
  const both = ds.places.find(p => index.hymnsByPlace.has(p.id) && index.saintsByPlace.has(p.id));
  const fb = placeCardFiles(files, index, both.id);
  assert.ok(fb.includes('data/saints.json') && fb.includes('data/hymns.json'));
  // Task 54: a chapter cited by an event shows inside it, so the card reads 「성도들」 for an event of
  // another place too (1권 1장 is set at 팔마이라; it tells of the Lebanon surgery)
  const leb = ds.places.find(p => !index.saintsByPlace.has(p.id) && !index.hymnsByPlace.has(p.id)
    && (index.eventsByPlace.get(p.id) || []).some(e => index.saintsByEvent.has(e.id)));
  assert.ok(leb, 'a place whose event hosts a chapter set elsewhere');
  assert.ok(placeCardFiles(files, index, leb.id).includes('data/saints.json'));
  assert.ok(!placeCardFiles(files, index, leb.id).includes('data/hymns.json'));
  const jf = journeyFiles(files, index.journeyById.get('paul-journey-1'));
  assert.equal(jf[0], 'data/journeys/nt.json');
  assert.ok(jf.includes('data/places/mediterranean.json') && jf.includes('data/places/levant.json'));
  assert.deepEqual(journeyFiles(files, null), []);
  assert.equal(fileIndex({ places: { 'a.json': [{ id: 'x' }] } }).get('places:x'), 'a.json');
});

test('createDetailLoader fetches each file once, fills the detail, and retries a failure only when asked', async () => {
  const { ds, files } = await loadCore(readJson);
  const calls = [];
  let fail = true;
  const loader = createDetailLoader(ds, async (p) => {
    calls.push(p);
    if (p === 'data/people.json' && fail) throw new Error('offline');
    return readJson(p);
  });
  const index = buildIndex(ds);
  const paths = placeCardFiles(files, index, 'jerusalem');
  const jer = index.placeById.get('jerusalem');
  assert.equal(jer.summary, undefined);
  assert.equal(loader.status(paths), 'pending');
  await Promise.all([loader.ensure(paths), loader.ensure(paths)]);
  assert.equal(loader.status(paths), 'ready');
  assert.equal(calls.length, paths.length, 'one fetch per file');
  assert.ok(jer.summary && jer.sources.length, 'detail is on the same object the index holds');
  assert.ok(index.eventsByPlace.get('jerusalem').filter(e => e.collection === 'nt').every(e => typeof e.text === 'string'));

  await assert.rejects(loader.ensure(['data/people.json']));
  assert.equal(loader.status(['data/people.json']), 'failed');
  await loader.ensure(paths); // a ready set is not touched by the failure
  fail = false;
  await loader.retry(['data/people.json']);
  assert.equal(loader.status(['data/people.json']), 'ready');
  assert.ok(ds.people.every(p => typeof (p.summary || p.story) === 'string'));
});

test('boot files are preloaded; every lazy source file is precached for offline', () => {
  assert.deepEqual(BOOT_FILES, ['data/collections.json', CORE_FILE, 'data/schematic/bom.json']);
  const { local } = precacheList(root);
  for (const f of [...BOOT_FILES, ...LAZY_FILES]) assert.ok(local.includes(f), f);
  assert.deepEqual([...LAZY_FILES].sort(), Object.entries(DATA_FILES).filter(([k]) => !['collections', 'schematics'].includes(k)).flatMap(([, v]) => v).sort());
});

test('a failed file does not keep the others of a card from landing (fix-wave m1)', async () => {
  const { ds, files } = await loadCore(readJson);
  const index = buildIndex(ds);
  const paths = placeCardFiles(files, index, 'nauvoo-il');
  const failing = paths.find(p => p.startsWith('data/events/'));
  assert.ok(failing && paths.length > 1, JSON.stringify(paths));
  const loader = createDetailLoader(ds, async (p) => {
    if (p === failing) throw new Error('offline');
    await new Promise(r => setTimeout(r, 20)); // the others arrive after the failure
    return readJson(p);
  });
  await assert.rejects(loader.ensure(paths));
  assert.equal(loader.status(paths), 'failed');
  assert.equal(loader.doneCount(paths), paths.length - 1, 'every other file merged before ensure settles');
  assert.ok(index.placeById.get('nauvoo-il').summary, 'the place text is there to draw');
});

test('a hymn and a chapter attached to a card arrive with its detail: core first, story and summary later (Task 54)', async () => {
  const { ds, files } = await loadCore(readJson);
  const index = buildIndex(ds);
  const hymn = index.hymnById.get('how-firm-a-foundation');
  const chapter = index.saintsByEvent.get('dc-hauns-mill-massacre')[0];
  // the core holds what lists, search and the event's section need
  assert.equal(hymn.places[0].eventId, 'dc-hauns-mill-massacre');
  assert.equal(hymn.story, undefined);
  assert.equal(chapter.summary, undefined);
  assert.ok(chapter.titleKo && chapter.url && chapter.eventIds.includes('dc-hauns-mill-massacre'));
  const need = placeCardFiles(files, index, 'hauns-mill-mo');
  assert.ok(need.includes('data/hymns.json') && need.includes('data/saints.json'));
  const loader = createDetailLoader(ds, readJson);
  await loader.ensure(need);
  assert.equal(loader.status(need), 'ready');
  assert.ok(hymn.story && hymn.author && hymn.sources.length);
  assert.ok(chapter.summary);
});

test('personFiles: the source files of a person’s events, each once: their texts are read on the person card', () => {
  const files = new Map([['events:a', 'data/events/nt.json'], ['events:b', 'data/events/history.json'], ['events:c', 'data/events/nt.json']]);
  assert.deepEqual(personFiles(files, { eventIds: ['a', 'b', 'c', 'gone'] }), ['data/events/nt.json', 'data/events/history.json']);
  assert.deepEqual(personFiles(files, null), []);
});
