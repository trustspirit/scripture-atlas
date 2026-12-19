import { resolveSharedLegs } from './journey.js';
import { LAZY_KEYS, mergeDetail, fileIndex } from './lazy.js';

const REGIONS = ['levant', 'egypt-sinai', 'mesopotamia', 'arabia', 'mediterranean', 'north-america', 'latin-america', 'europe', 'africa', 'asia-pacific', 'unknown'];
// Collections with their own events/journeys files (saints and hymns have their own data files).
const ITEM_COLLECTIONS = ['ot', 'nt', 'bom', 'history'];

// Every data file the app reads, grouped by Dataset key.
export const DATA_FILES = {
  collections: ['data/collections.json'],
  places: REGIONS.map(r => `data/places/${r}.json`),
  events: ITEM_COLLECTIONS.map(c => `data/events/${c}.json`),
  journeys: ITEM_COLLECTIONS.map(c => `data/journeys/${c}.json`),
  hymns: ['data/hymns.json'],
  saints: ['data/saints.json'],
  // F3 people: every person once — names, eras, life, events, journeys, text, sources.
  people: ['data/people.json'],
  // 후기의 선지자 (Task 34): the Presidents of the Church in order, each pointing at a person.
  prophets: ['data/prophets.json'],
  // 여성들의 이야기 (Task 35): women of scripture and Church history, in the box's order, each pointing at a person.
  women: ['data/women.json'],
  // Text-derived schematics for places with no map position (one object per file).
  schematics: ['data/schematic/bom.json'],
};

// The core of every LAZY_KEYS file in one (js/core/lazy.js; written by `npm run sw`).
export const CORE_FILE = 'data/core.json';

// What boot() fetches before the first frame (index.html preloads exactly these).
export const BOOT_FILES = [...DATA_FILES.collections, CORE_FILE, ...DATA_FILES.schematics];

// F2 journey distance and elevation (core/metrics.js), fetched with the first journey opened.
export const METRICS_FILE = 'data/journey-metrics.json';

// The source files, fetched only for their detail once a card or list shows it (precached for offline).
export const LAZY_FILES = LAZY_KEYS.flatMap(k => DATA_FILES[k]);

/** The whole dataset from the source files (tests, scripts). */
export async function loadAll(fetchJson) {
  const entries = await Promise.all(
    Object.entries(DATA_FILES).map(async ([key, paths]) => {
      const parts = await Promise.all(paths.map(p => fetchJson(p)));
      return [key, parts.flat()];
    }),
  );
  const ds = Object.fromEntries(entries);
  return { ...ds, journeys: resolveSharedLegs(ds.journeys) };
}

/**
 * The dataset the first frame needs: every item, without its detail fields (the same shape as loadAll,
 * in the same order). `files` maps `${key}:${id}` → the source file that fills in its detail.
 */
export async function loadCore(fetchJson) {
  const [collections, bundle, schematics] = await Promise.all([
    fetchJson(DATA_FILES.collections[0]), fetchJson(CORE_FILE), Promise.all(DATA_FILES.schematics.map(p => fetchJson(p))),
  ]);
  const ds = { collections, schematics: schematics.flat() };
  for (const key of LAZY_KEYS) ds[key] = DATA_FILES[key].flatMap(p => (bundle[key] && bundle[key][p]) || []);
  ds.journeys = resolveSharedLegs(ds.journeys);
  return { ds, files: fileIndex(bundle) };
}

/**
 * Fetches source files on demand and copies their detail onto the dataset's own objects (so `ds` and every
 * index built from it see it). Each file is fetched once; a failed one is fetched again only by retry().
 * status(paths): 'ready' (all merged), 'failed' (one failed; nothing new is started) or 'pending'.
 */
export function createDetailLoader(ds, fetchJson) {
  const keyOf = new Map(LAZY_KEYS.flatMap(k => DATA_FILES[k].map(p => [p, k])));
  const byId = new Map(LAZY_KEYS.map(k => [k, new Map((ds[k] || []).map(x => [x.id, x]))]));
  const done = new Set();
  const failed = new Set();
  const pending = new Map();
  function load(path) {
    if (done.has(path)) return Promise.resolve();
    if (!pending.has(path)) {
      const key = keyOf.get(path);
      failed.delete(path);
      pending.set(path, Promise.resolve()
        .then(() => fetchJson(path))
        .then((full) => { mergeDetail(key, byId.get(key), full); done.add(path); },
          (err) => { failed.add(path); throw err; })
        .finally(() => pending.delete(path)));
    }
    return pending.get(path);
  }
  // every file is waited for, even after one fails, so what did arrive is merged and drawn (fix-wave m1)
  const ensure = (paths) => Promise.allSettled(paths.filter(p => keyOf.has(p)).map(load)).then((rs) => {
    const bad = rs.find(r => r.status === 'rejected');
    if (bad) throw bad.reason;
  });
  return {
    ensure,
    /** How many of `paths` are merged: a view keyed on status alone would miss a file arriving after another failed. */
    doneCount: (paths) => paths.filter(p => done.has(p)).length,
    retry: (paths) => { paths.forEach(p => failed.delete(p)); return ensure(paths); },
    status(paths) {
      const known = paths.filter(p => keyOf.has(p));
      if (known.every(p => done.has(p))) return 'ready';
      return known.some(p => failed.has(p)) ? 'failed' : 'pending';
    },
  };
}


/**
 * Whole files fetched once on first need and kept as they are (F2 journey metrics, F4 temples): no merge into
 * the dataset. get(path) → {status: 'idle' | 'pending' | 'ready' | 'failed', data}; ensure(path) starts the
 * fetch (once; again after a failure) and resolves with the data. `onChange` runs when a file lands or fails,
 * so the views that show it can draw again (js/main.js: act.detailArrived).
 */
/**
 * A module fetched with a dynamic import() the first time it is needed (review I2: the F2 / F3 / F4 views stay off
 * the first load). `load()` returns the import's promise; `onReady(module)` runs once it is in, `onFail(err)` when
 * the import fails. `need()` starts it and returns the module, or null while it is on its way or failed;
 * `status()` is 'idle' | 'pending' | 'ready' | 'failed'. A failed import is not tried again by `need()` (the views
 * that draw on every change would fetch it over and over): only by `retry()`, the failed notice's 다시 시도
 * (fix-wave re-review), which fetches every module that failed — they fail together when the network is gone.
 */
const failedModules = new Set();

/** Fetches again every module whose import failed (a failed notice's 다시 시도). */
export function retryModules() {
  for (const m of [...failedModules]) m.retry();
}

export function lazyModule(load, onReady = () => {}, onFail = () => {}) {
  let mod = null;
  let pending = null;
  let failed = false;
  const self = {
    get: () => mod,
    status: () => (mod ? 'ready' : pending ? 'pending' : failed ? 'failed' : 'idle'),
    need() {
      if (!mod && !pending && !failed) {
        pending = Promise.resolve().then(load).then(
          (m) => { mod = m; pending = null; onReady(m); return m; },
          (err) => { pending = null; failed = true; failedModules.add(self); console.warn(err); onFail(err); },
        );
      }
      return mod;
    },
    /** Fetches the module again after a failed import (nothing when it is in or on its way). */
    retry() {
      if (!failed) return;
      failed = false;
      failedModules.delete(self);
      self.need();
    },
  };
  return self;
}

export function createDocLoader(fetchJson, onChange = () => {}) {
  const docs = new Map();
  const get = (path) => docs.get(path) || { status: 'idle', data: null };
  function ensure(path) {
    const cur = docs.get(path);
    if (cur && cur.promise && cur.status !== 'failed') return cur.promise;
    const entry = { status: 'pending', data: null, promise: null };
    entry.promise = Promise.resolve()
      .then(() => fetchJson(path))
      .then((data) => { entry.status = 'ready'; entry.data = data; onChange(path); return data; },
        (err) => { entry.status = 'failed'; onChange(path); throw err; });
    docs.set(path, entry);
    return entry.promise;
  }
  return {
    get: (path) => { const d = get(path); return { status: d.status, data: d.data }; },
    ensure,
    /** The file's state, fetching it first if no one has asked yet (a failure is fetched again only by ensure). */
    need(path) {
      if (get(path).status === 'idle') ensure(path).catch(() => {}); // the status says it failed
      const d = get(path);
      return { status: d.status, data: d.data };
    },
  };
}
