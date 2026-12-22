// A #person= link at startup is settled by js/ui/person.js (its step at a linked place, the view of its event)
// once data/people.json is in — whichever of the file and that module (loaded on first use, review I2) lands
// first (fix-wave re-review: with the file first the settle was skipped: #person=alma-the-younger stayed on the
// map, #person=moses&place=midian on 1 / 30).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from './helpers.mjs';
import { buildIndex } from '../js/core/query.js';
import { PEOPLE_FILE, peopleIndex, personStops, stepView, stepForPlace } from '../js/core/people.js';
import { surfacePatch } from '../js/core/surface.js';
import { createStore, initialState } from '../js/ui/state.js';
import { isSchematicJourney, isSchematicPlace } from '../js/core/schematic.js';

// the little of the browser ui/person.js touches when it frames a place (env.js, layout.js mapPadding)
globalThis.window = globalThis.window || { matchMedia: () => ({ matches: false, addEventListener() {} }) };
globalThis.document = globalThis.document || {
  getElementById: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800 }) }),
  querySelector: () => null,
};
const { mountPersonLayer } = await import('../js/ui/person.js');

const root = fileURLToPath(new URL('..', import.meta.url));
const ds = loadAllFromDisk(root);
const index = buildIndex(ds);
const sch = ds.schematics[0];
const idx = peopleIndex(JSON.parse(readFileSync(new URL(`../${PEOPLE_FILE}`, import.meta.url), 'utf8')));
const stopsOf = (id) => personStops(idx.byId.get(id), index, sch);
const fakeMap = () => ({ on() {}, once() {}, project: () => ({ x: 0, y: 0 }), getZoom: () => 3, getContainer: () => ({ clientWidth: 1000, clientHeight: 700 }), easeTo() {}, fitBounds() {}, atlasLoaded: true });

/** The app at startup on `hash`'s person (and place), the people file in or not; `load()` brings it in. */
function boot(personId, placeId = null) {
  let loaded = false;
  const people = () => (loaded ? idx : null);
  const ctx = {
    personView: (id, step) => (loaded && idx.byId.has(id) ? stepView(stopsOf(id), step, idx.byId.get(id)) : null),
    collectionIds: ds.collections.map(c => c.id),
    journeyView: (id) => { const j = index.journeyById.get(id); return j ? (isSchematicJourney(j) ? 'schematic' : 'map') : null; },
    placeKind: (id) => { const p = index.placeById.get(id); return !p ? 'none' : p.coord ? 'map' : isSchematicPlace(sch, id) ? 'schematic' : 'none'; },
  };
  const store = createStore({ ...initialState(ds), selectedPersonId: personId, selectedPlaceId: placeId },
    { normalize: (next, patch, prev) => surfacePatch(next, patch, prev, ctx) });
  store.act.settleView(ctx); // as main.js does, before the file is in
  const mount = () => mountPersonLayer({ store, map: fakeMap(), people, need() {}, personStops: (id) => stopsOf(id), colorOf: () => '#111111', stage: null, linked: personId });
  const load = () => { loaded = true; store.act.detailArrived(); }; // the file landing redraws (main.js bump)
  return { store, mount, load, get: store.get };
}

for (const order of ['file first', 'module first']) {
  test(`#person=moses&place=midian at startup, ${order}: the first of his events at Midian`, () => {
    const app = boot('moses', 'midian');
    if (order === 'file first') { app.load(); app.mount(); } else { app.mount(); app.load(); }
    const want = stepForPlace(stopsOf('moses'), 'midian');
    assert.ok(want > 0);
    assert.deepEqual([app.get().personStep, app.get().selectedPlaceId], [want, 'midian']);
  });

  test(`#person=alma-the-younger at startup, ${order}: his first event's view, the schematic`, () => {
    const app = boot('alma-the-younger');
    assert.equal(app.get().surface, 'map'); // nothing known before the file
    if (order === 'file first') { app.load(); app.mount(); } else { app.mount(); app.load(); }
    assert.equal(app.get().surface, 'schematic');
    assert.equal(app.get().personStep, 0);
  });
}

test('a person opened later (not the startup link) is not settled again by the layer', () => {
  const app = boot(null);
  app.load();
  app.store.act.personFromSearch('moses');
  app.store.act.personStepTo(4, stopsOf('moses').length - 1, null);
  app.mount();
  assert.equal(app.get().personStep, 4);
});
