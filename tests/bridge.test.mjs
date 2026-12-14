import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  portalVisible, portalGeoJSON, nearestCopy, PORTAL_MAX_ZOOM, PORTAL_ANCHOR, AMERICAS,
  zoomTimeline, FLY_MS, arrivalOf, bridgePhases, bridgeNext, IDLE, cancelsSailing,
  crossingFade, fadeAt,
} from '../js/core/bridge.js';

const view = (west, south, east, north) => ({ west, south, east, north });

test('portal shows when the Americas are on a zoomed-out map', () => {
  assert.equal(portalVisible(view(-180, -60, 0, 75), 1.8), true);
  assert.equal(portalVisible(view(-140, -50, -20, 60), 2.5), true);
});

test('portal hides when zoomed in, even over the Americas', () => {
  assert.equal(portalVisible(view(-100, 20, -80, 35), 5.5), false);
  assert.equal(portalVisible(view(-140, -50, -20, 60), PORTAL_MAX_ZOOM + 0.01), false);
  assert.equal(portalVisible(view(-140, -50, -20, 60), PORTAL_MAX_ZOOM), true);
});

test('portal hides when the Americas are off screen (Bible lands)', () => {
  assert.equal(portalVisible(view(10, 20, 60, 45), 3.5), false);
  // only a sliver of Brazil at the left edge
  assert.equal(portalVisible(view(-40, -30, 60, 45), 2.5), false);
});

test('portal follows the wrapped world copies', () => {
  // the map scrolled one turn east: the Americas sit at 190°–326°
  assert.equal(portalVisible(view(170, -60, 340, 70), 1.6), true);
  // and one turn west
  assert.equal(portalVisible(view(-520, -60, -370, 70), 1.6), true);
  // a whole-world view always includes them
  assert.equal(portalVisible(view(-400, -80, 400, 80), 0.5), true);
});

test('portal needs some latitude overlap', () => {
  assert.equal(portalVisible(view(-140, 75, -20, 85), 2), false);
});

test('portal hides while a journey from another collection is open', () => {
  const v = view(-180, -60, 0, 75);
  assert.equal(portalVisible(v, 2, { journeyCollection: 'nt' }), false);
  assert.equal(portalVisible(v, 2, { journeyCollection: 'saints' }), false);
  assert.equal(portalVisible(v, 2, { journeyCollection: 'bom' }), true);
  assert.equal(portalVisible(v, 2, { journeyCollection: null }), true);
  assert.equal(portalVisible(null, 2), false);
  assert.equal(portalVisible(v, NaN), false);
});

test('portal geometry stays at sea in the Atlantic, east of both continents', () => {
  const fc = portalGeoJSON();
  const line = fc.features.find(f => f.properties.part === 'bracket').geometry.coordinates;
  const label = fc.features.find(f => f.properties.part === 'label');
  assert.ok(line.length > 20);
  // Atlantic band: never west of the coasts it runs beside, never as far as Africa.
  for (const [lng, lat] of line) {
    assert.ok(lng >= -62 && lng < -20, `bracket point ${lng},${lat}`);
    assert.ok(lat >= -57.5 && lat <= 58.2);
  }
  assert.deepEqual(label.geometry.coordinates, PORTAL_ANCHOR);
  assert.match(label.properties.text, /몰몬경 미 대륙/);
  assert.ok(PORTAL_ANCHOR[0] > AMERICAS.east);
});

test('nearestCopy moves a longitude to the world copy nearest the centre', () => {
  assert.equal(nearestCopy(-24.5, -60), -24.5);
  assert.equal(nearestCopy(-24.5, 300), 335.5);
  assert.equal(nearestCopy(-24.5, -400), -384.5);
  assert.equal(nearestCopy(150, -170), -210);
});

test('zoom timeline: in = fly then unfold; out = fold then fly back; reduced = cross-fade', () => {
  const zin = zoomTimeline('in');
  assert.equal(zin.kind, 'zoom');
  assert.deepEqual(zin.fly, [0, FLY_MS]);
  assert.ok(zin.plate[0] > 0 && zin.plate[0] < FLY_MS, 'unfold starts as the flight settles');
  assert.equal(zin.total, zin.plate[0] + zin.plate[1]);
  const zout = zoomTimeline('out');
  assert.equal(zout.plate[0], 0, 'the plate folds first');
  assert.ok(zout.fly[0] > 0 && zout.fly[0] < zout.plate[1], 'the map starts zooming out during the fold');
  assert.equal(zout.total, zout.fly[0] + zout.fly[1]);
  for (const dir of ['in', 'out']) {
    const r = zoomTimeline(dir, { reduced: true });
    assert.equal(r.kind, 'fade');
    assert.equal(r.fly, null, 'no camera move under reduced motion');
    assert.ok(r.total < 400);
  }
});

const sch = {
  arrivals: [
    { journeyId: 'bom-lehi-arabia', crossing: [[55, 15], [62, 10], [68, 3]] },
    { journeyId: 'bom-mulek', area: [[10, 0], [90, 0], [50, 20]] },
  ],
};

test('arrivalOf finds the schematic arrival for a world-map journey', () => {
  assert.equal(arrivalOf(sch, 'bom-mulek').journeyId, 'bom-mulek');
  assert.equal(arrivalOf(sch, 'paul-journey-1'), null);
  assert.equal(arrivalOf(null, 'bom-mulek'), null);
  assert.equal(arrivalOf(sch, null), null);
});

test('bridge phases: sail only with a crossing and full motion', () => {
  assert.deepEqual(bridgePhases(arrivalOf(sch, 'bom-lehi-arabia')), ['sail', 'zoom', 'arrive']);
  assert.deepEqual(bridgePhases(arrivalOf(sch, 'bom-lehi-arabia'), { reduced: true }), ['zoom', 'arrive']);
  assert.deepEqual(bridgePhases(arrivalOf(sch, 'bom-mulek')), ['zoom', 'arrive']);
  assert.deepEqual(bridgePhases(null), []);
});

test('bridge sequence runs its phases in order and ends on the landfall', () => {
  let s = bridgeNext(IDLE, { type: 'start', journeyId: 'bom-lehi-arabia', phases: ['sail', 'zoom', 'arrive'] });
  assert.equal(s.phase, 'sail');
  s = bridgeNext(s, { type: 'done', phase: 'sail' });
  assert.equal(s.phase, 'zoom');
  s = bridgeNext(s, { type: 'done', phase: 'zoom' });
  assert.equal(s.phase, 'arrive');
  assert.equal(bridgeNext(s, { type: 'done', phase: 'arrive' }), s, 'the landfall stays');
  assert.equal(bridgeNext(s, { type: 'cancel' }).phase, 'idle');
});

test('bridge sequence ignores stale or unknown events', () => {
  const s = bridgeNext(IDLE, { type: 'start', journeyId: 'j', phases: ['sail', 'zoom', 'arrive'] });
  assert.equal(bridgeNext(s, { type: 'done', phase: 'zoom' }), s, 'a late event from another phase');
  assert.equal(bridgeNext(IDLE, { type: 'done', phase: 'sail' }), IDLE);
  assert.equal(bridgeNext(s, { type: 'nope' }), s);
  assert.equal(bridgeNext(undefined, { type: 'cancel' }), IDLE);
  assert.equal(bridgeNext(IDLE, { type: 'start', journeyId: 'j', phases: [] }), IDLE);
  assert.equal(bridgeNext(IDLE, { type: 'start', phases: ['zoom'] }), IDLE);
});

test('any new choice cancels a ship still sailing, nothing cancels other phases', () => {
  const sailing = { phase: 'sail', journeyId: 'j', phases: ['sail', 'zoom', 'arrive'] };
  for (const k of ['selectedJourneyId', 'selectedPlaceId', 'surface', 'step', 'player']) {
    assert.equal(cancelsSailing(sailing, { [k]: null }), true, k);
  }
  assert.equal(cancelsSailing(sailing, { query: 'x' }), false);
  assert.equal(cancelsSailing({ ...sailing, phase: 'zoom' }, { surface: 'schematic' }), false);
  assert.equal(cancelsSailing(IDLE, { step: 1 }), false);
});

test('crossing fades out at sea: full opacity first, nothing at the end', () => {
  const coords = Array.from({ length: 41 }, (_, i) => [55 + i * 0.3, 15 - i * 0.3]);
  const pieces = crossingFade(coords, { n: 10, max: 0.6, fadeFrom: 0.45 });
  assert.equal(pieces.length, 10);
  assert.equal(pieces[0].opacity, 0.6);
  assert.ok(pieces.at(-1).opacity < 0.1, 'last piece almost gone');
  for (let i = 1; i < pieces.length; i++) assert.ok(pieces[i].opacity <= pieces[i - 1].opacity);
  // pieces join up: each starts where the previous ended
  for (let i = 1; i < pieces.length; i++) assert.deepEqual(pieces[i].coords[0], pieces[i - 1].coords.at(-1));
  assert.deepEqual(crossingFade([[1, 1]]), []);
  assert.equal(fadeAt(0.2), 1);
  assert.equal(fadeAt(1), 0);
});

test("Lehi's world-map crossing only leaves Arabia: it stays in the Arabian Sea / Indian Ocean", () => {
  // The Church takes no position on Book of Mormon geography: the line must not run toward the
  // Pacific or reach any coast of the Americas. The zoom-through carries the story on.
  const data = JSON.parse(readFileSync(new URL('../data/schematic/bom.json', import.meta.url), 'utf8'));
  const a = arrivalOf(data[0], 'bom-lehi-arabia');
  assert.ok(a && a.crossing.length >= 2);
  for (const [lng, lat] of a.crossing) {
    assert.ok(lng >= 50 && lng <= 75, `lng ${lng} inside the Arabian Sea band`);
    assert.ok(lat >= 0 && lat <= 20, `lat ${lat} inside the Arabian Sea band`);
  }
  assert.match(a.crossingLabel, /경로와 상륙지는 알 수 없음/);
});
