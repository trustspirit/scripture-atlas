// How near the map comes to a person's event (core/closeup.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { zoomApart, eventZoom, CITY_ZOOM } from '../js/core/closeup.js';
import { buildIndex, withContent } from '../js/core/query.js';
import { personStops, personMarks, mergeMarks } from '../js/core/people.js';
import { loadAllFromDisk } from './helpers.mjs';

const at = (id, coord) => ({ view: 'map', place: { id, coord } });
const none = { view: 'none', place: null };
const jerusalem = [35.23, 31.78];
const bethany = [35.26, 31.77];
const nazareth = [35.3, 32.7];
const rome = [12.48, 41.9];

test('zoomApart: one zoom doubles the distance on screen', () => {
  const z = zoomApart(jerusalem, nazareth, 100);
  assert.ok(Math.abs(zoomApart(jerusalem, nazareth, 200) - (z + 1)) < 1e-9);
  assert.equal(zoomApart(rome, rome, 100), Infinity);
  assert.ok(zoomApart([179.9, 0], [-179.9, 0], 100) > 8, 'the short way round');
});

test('near events part, far ones stay in view', () => {
  const o = { now: 4, room: 250 };
  const city = eventZoom([at('j', jerusalem), at('b', bethany)], 0, o);
  const land = eventZoom([at('j', jerusalem), at('n', nazareth)], 0, o);
  const sea = eventZoom([at('j', jerusalem), at('r', rome)], 0, o);
  assert.ok(city > land && land > sea, `${city} ${land} ${sea}`);
  assert.ok(city <= CITY_ZOOM);
  assert.equal(sea, 5, 'never farther than a place is shown at');
  assert.equal(eventZoom([at('j', jerusalem), none], 0, o), 5, 'one place: as before');
  assert.equal(eventZoom([at('j', jerusalem), none], 0, { ...o, now: 7 }), 7);
});

test('sites inside one town part only when the reader goes from one to the next', () => {
  const temple = [35.2354, 31.778];
  const damascus = [36.3, 33.51];
  const o = { now: 5, room: 250 };
  // on from Jerusalem to Damascus: the temple, a later event, does not pull the map into the town
  assert.ok(eventZoom([at('d', damascus), at('j', jerusalem), at('d', damascus), at('t', temple)], 1, o) < 8);
  // from the city to its temple: near enough to see the step
  assert.ok(eventZoom([at('d', damascus), at('j', jerusalem), at('t', temple)], 1, o) > 12);
});

test('the zoom stays while it still serves: stepping within a region only moves the map', () => {
  const stops = [at('n', nazareth), at('c', [35.57, 32.88]), at('b', [35.63, 32.91]), at('n', nazareth)];
  let now = 4;
  const zooms = stops.map((_, i) => (now = eventZoom(stops, i, { now, room: 250 })));
  assert.ok(new Set(zooms.slice(1).map(z => z.toFixed(2))).size <= 2, zooms.join(' '));
});

test('on disk: the event shown shares its badge only with places of the same town', () => {
  const ds = withContent(loadAllFromDisk('.'));
  const index = buildIndex(ds);
  const sch = ds.schematics[0];
  const px = ([lng, lat], z) => { const w = 512 * 2 ** z; const r = lat * Math.PI / 180; return { x: (lng + 180) / 360 * w, y: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * w }; };
  for (const id of ['jesus-christ', 'peter', 'joseph-smith', 'paul', 'david']) {
    const stops = personStops(ds.people.find(p => p.id === id), index, sch);
    let now = 4;
    const far = [];
    const km = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos(a[1] * Math.PI / 180), a[1] - b[1]) * 111;
    stops.forEach((s, i) => {
      if (s.view !== 'map') return;
      now = eventZoom(stops, i, { now, room: 250 });
      assert.ok(now >= 5 && now <= CITY_ZOOM, `${id} ${i}: ${now}`);
      const merged = mergeMarks(personMarks(stops, i).map(m => ({ ...m, ...px(m.coord, now) })));
      const cur = merged.find(m => m.state === 'cur');
      if (cur.steps.some(n => km(stops[n].place.coord, s.place.coord) > 4.5)) far.push(`${i} ${s.place.nameKo}`);
    });
    assert.ok(far.length <= stops.length * 0.05, `${id}: ${far.join(', ')}`);
  }
});

test('a badge is as wide as what it says: 「1·2 외」 does not reach for places its full list would', () => {
  const many = Array.from({ length: 24 }, (_, i) => i * 2);
  const mark = (placeId, steps, x) => ({ placeId, name: placeId, steps, x, y: 0, state: 'all', coord: [0, 0] });
  assert.equal(mergeMarks([mark('jerusalem', many, 0), mark('emmaus', [70], 60)]).length, 2);
  assert.equal(mergeMarks([mark('jerusalem', many, 0), mark('bethany', [70], 20)]).length, 1);
});

test('two places at one point (시내 산, 시내 광야) are never parted: they do not pull the map in', () => {
  const o = { now: 5, room: 250 };
  const sinai = [33.97, 28.54];
  assert.ok(eventZoom([at('m', sinai), at('w', sinai), at('n', [35.57, 32.88])], 0, o) < 9);
  assert.equal(eventZoom([at('m', sinai), at('w', sinai)], 0, o), 5);
});
