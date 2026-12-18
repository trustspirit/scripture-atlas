import { test } from 'node:test';
import assert from 'node:assert/strict';
import { journeySegments, journeyToGeoJSON, legModeRuns, legHowKo, formatSteps, mergeBadges, routeKey, ROUTE_NOTE, legDetailZoom } from '../js/core/journey.js';

const P = (id, coord, certainty = 'known') => ({ id, coord, certainty });
const placeById = new Map([
  ['a', P('a', [0, 0])], ['b', P('b', null, 'unknown')], ['c', P('c', [2, 2])], ['d', P('d', [3, 3])],
  ['x', P('x', [5, 5], 'probable')],
].map(p => [p[0], p[1]]));
const J = stops => ({ id: 'j', stops });

test('null-coord stop drops adjacent segments', () => {
  const segs = journeySegments(J([{ placeId: 'a' }, { placeId: 'b' }, { placeId: 'c' }, { placeId: 'd' }]), placeById);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].index, 2);
  assert.equal(segs[0].from.id, 'c');
  assert.equal(segs[0].to.id, 'd');
  assert.equal(segs[0].dashed, false);
});

test('dashed when stop probable or place not known', () => {
  assert.equal(journeySegments(J([{ placeId: 'a' }, { placeId: 'c', certainty: 'probable' }]), placeById)[0].dashed, true);
  assert.equal(journeySegments(J([{ placeId: 'c' }, { placeId: 'x' }]), placeById)[0].dashed, true);
});

test('unknown placeId is skipped without throwing', () => {
  assert.deepEqual(journeySegments(J([{ placeId: 'a' }, { placeId: 'zzz' }]), placeById), []);
});

test('geojson upToStep limits lines and points', () => {
  const j = J([{ placeId: 'a' }, { placeId: 'c' }, { placeId: 'd' }]);
  const full = journeyToGeoJSON(j, placeById);
  assert.equal(full.type, 'FeatureCollection');
  assert.equal(full.features.filter(f => f.geometry.type === 'LineString').length, 2);
  assert.equal(full.features.filter(f => f.geometry.type === 'Point').length, 3);
  const part = journeyToGeoJSON(j, placeById, 1);
  const lines = part.features.filter(f => f.geometry.type === 'LineString');
  assert.equal(lines.length, 1);
  assert.deepEqual(lines[0].properties, { dashed: false, index: 0, toIndex: 1, mode: 'land', vehicle: 'unknown', open: false, arrow: true, back: false, pass: 0, loose: false });
  assert.equal(part.features.filter(f => f.geometry.type === 'Point').length, 2);
});

test('geojson skips null-coord points', () => {
  const g = journeyToGeoJSON(J([{ placeId: 'a' }, { placeId: 'b' }, { placeId: 'c' }]), placeById);
  const pts = g.features.filter(f => f.geometry.type === 'Point');
  assert.deepEqual(pts.map(p => p.properties.order), [0, 2]);
  assert.equal(g.features.filter(f => f.geometry.type === 'LineString').length, 0);
});

test('segment coords run through via waypoints, smoothed, with mode', () => {
  const j = J([{ placeId: 'a', via: [[1, 0.5]], mode: 'sea' }, { placeId: 'c' }, { placeId: 'd' }]);
  const segs = journeySegments(j, placeById);
  assert.equal(segs[0].mode, 'sea');
  assert.equal(segs[1].mode, 'land');
  const c = segs[0].coords;
  assert.deepEqual(c[0], [0, 0]);
  assert.deepEqual(c[c.length - 1], [2, 2]);
  assert.ok(c.some(p => Math.abs(p[0] - 1) < 1e-9 && Math.abs(p[1] - 0.5) < 1e-9), 'passes the waypoint');
  assert.ok(c.length > 3, 'smoothed');
  const g = journeyToGeoJSON(j, placeById);
  const line = g.features.find(f => f.geometry.type === 'LineString' && f.properties.index === 0);
  assert.equal(line.properties.mode, 'sea');
  assert.deepEqual(line.geometry.coordinates, c);
});

test('straight segments stay straight', () => {
  const segs = journeySegments(J([{ placeId: 'a' }, { placeId: 'c' }]), placeById);
  for (const [x, y] of segs[0].coords) assert.ok(Math.abs(x - y) < 1e-9);
});

test('via on a stop next to a null-coord stop is dropped with the segment', () => {
  const segs = journeySegments(J([{ placeId: 'a', via: [[1, 1]] }, { placeId: 'b' }, { placeId: 'c' }]), placeById);
  assert.deepEqual(segs, []);
});

test('via on the last stop draws an open leg reached at the last step', () => {
  const j = J([{ placeId: 'a' }, { placeId: 'c', via: [[3, 1], [4, 0]], mode: 'sea' }]);
  const segs = journeySegments(j, placeById);
  assert.equal(segs.length, 2);
  const open = segs[1];
  assert.equal(open.open, true);
  assert.equal(open.index, 1);
  assert.equal(open.toIndex, 1);
  assert.equal(open.to, null);
  assert.deepEqual(open.coords[0], [2, 2]);
  assert.deepEqual(open.coords[open.coords.length - 1], [4, 0]);
  assert.equal(journeyToGeoJSON(j, placeById, 0).features.filter(f => f.geometry.type === 'LineString').length, 0);
  const atEnd = journeyToGeoJSON(j, placeById, 1).features.filter(f => f.geometry.type === 'LineString');
  assert.equal(atEnd.length, 2);
  assert.equal(atEnd[1].properties.open, true);
});

test('per-span modes split a leg into sub-segments that share index/toIndex', () => {
  // spans: a→(1,0) sea, (1,0)→(2.5,0) sea, (2.5,0)→c land
  const j = J([{ placeId: 'a', via: [[1, 0], [2.5, 0]], modes: ['sea', 'sea', 'land'] }, { placeId: 'c' }]);
  const segs = journeySegments(j, placeById);
  assert.equal(segs.length, 2);
  assert.deepEqual(segs.map(s => s.mode), ['sea', 'land']);
  assert.ok(segs.every(s => s.index === 0 && s.toIndex === 1 && !s.open));
  assert.deepEqual(segs[0].coords[0], [0, 0]);
  assert.deepEqual(segs[0].coords[segs[0].coords.length - 1], [2.5, 0]);
  assert.deepEqual(segs[1].coords[0], [2.5, 0]);
  assert.deepEqual(segs[1].coords[segs[1].coords.length - 1], [2, 2]);
  assert.deepEqual(segs.map(s => [s.part, s.parts]), [[0, 2], [1, 2]]);
  // the whole leg is smoothed once: the join is continuous with the unsplit spline
  const whole = journeySegments(J([{ placeId: 'a', via: [[1, 0], [2.5, 0]] }, { placeId: 'c' }]), placeById)[0].coords;
  assert.deepEqual([...segs[0].coords, ...segs[1].coords.slice(1)], whole);
  // one arrow per leg, on the longest part
  assert.deepEqual(segs.map(s => s.arrow), [true, false]);
});

test('modes override mode; wrong-length modes fall back to mode', () => {
  const ok = journeySegments(J([{ placeId: 'a', via: [[1, 0]], mode: 'land', modes: ['river', 'land'] }, { placeId: 'c' }]), placeById);
  assert.deepEqual(ok.map(s => s.mode), ['river', 'land']);
  const bad = journeySegments(J([{ placeId: 'a', via: [[1, 0]], mode: 'sea', modes: ['land'] }, { placeId: 'c' }]), placeById);
  assert.deepEqual(bad.map(s => s.mode), ['sea']);
});

test('legModeRuns lists the modes of a leg in travel order', () => {
  assert.deepEqual(legModeRuns({ mode: 'sea' }), ['sea']);
  assert.deepEqual(legModeRuns({}), ['land']);
  assert.deepEqual(legModeRuns({ via: [[1, 1], [2, 2]], modes: ['land', 'sea', 'sea'] }), ['land', 'sea']);
  assert.deepEqual(legModeRuns({ via: [[1, 1], [2, 2]], modes: ['land', 'sea', 'land'] }), ['land', 'sea', 'land']);
});

test('a leg retracing an earlier leg is marked back (drawn offset)', () => {
  const pl = new Map([['a', P('a', [0, 0])], ['m', P('m', [1, 0])], ['z', P('z', [1, 1])]]);
  const segs = journeySegments(J([{ placeId: 'a' }, { placeId: 'm' }, { placeId: 'a' }, { placeId: 'z' }]), pl);
  assert.deepEqual(segs.map(s => s.back), [false, true, false]);
});

test('repeated round trips count their passes so each can be drawn apart', () => {
  const pl = new Map([['a', P('a', [0, 0])], ['m', P('m', [1, 0])], ['z', P('z', [1, 1])]]);
  const segs = journeySegments(J([{ placeId: 'a' }, { placeId: 'm' }, { placeId: 'a' }, { placeId: 'm' }, { placeId: 'a' }, { placeId: 'm' }, { placeId: 'z' }]), pl);
  assert.deepEqual(segs.map(s => s.pass), [0, 1, 2, 3, 4, 0]);
  assert.deepEqual(segs.map(s => s.back), [false, true, true, true, true, false]);
});

test('formatSteps writes 1-based steps, collapsing runs of three or more', () => {
  assert.equal(formatSteps([0]), '1');
  assert.equal(formatSteps([0, 4]), '1·5');
  assert.equal(formatSteps([2, 4, 6, 8]), '3·5·7·9');
  assert.equal(formatSteps([1, 2, 3, 4, 5, 6, 7, 8]), '2–9');
  assert.equal(formatSteps([8, 0, 1, 2, 5, 6]), '1–3·6·7·9');
});

test('mergeBadges combines badges that overlap on screen', () => {
  const b = (placeId, steps, x, y, extra = {}) => ({ placeId, steps, x, y, name: placeId, state: 'all', role: 'mid', ...extra });
  const out = mergeBadges([
    b('p', [0], 100, 100, { role: 'start' }),
    b('q', [1, 3], 108, 104),
    b('r', [2], 300, 100),
    b('s', [4], 114, 98, { state: 'cur' }),
  ]);
  assert.equal(out.length, 2);
  const m = out.find(o => o.steps.length > 1 && o.members.length === 3);
  assert.deepEqual(m.steps, [0, 1, 3, 4]);
  assert.equal(m.label, '1·2·4·5');
  assert.equal(m.state, 'cur');
  assert.equal(m.placeId, 's', 'the current stop leads the merged badge');
  assert.equal(m.role, 'start');
  assert.deepEqual(m.members.sort(), ['p', 'q', 's']);
  const r = out.find(o => o.placeId === 'r');
  assert.equal(r.label, '3');
  assert.deepEqual(r.members, ['r']);
  // far apart: nothing merges
  assert.equal(mergeBadges([b('p', [0], 0, 0), b('q', [1], 100, 0)]).length, 2);
});

test('legHowKo words a leg in travel order, by its recorded vehicle; an unrecorded land run never reads 걸어서 (Task 61)', () => {
  assert.equal(legHowKo({}), '', 'not recorded');
  assert.equal(legHowKo({ mode: 'land' }), '육로로');
  assert.equal(legHowKo({ mode: 'land', vehicle: 'foot' }), '걸어서');
  assert.equal(legHowKo({ mode: 'river' }), '강으로');
  assert.equal(legHowKo({ via: [[1, 1]], modes: ['sea', 'land'] }), '배로·육로로');
  assert.equal(legHowKo({ via: [[1, 1], [2, 2]], modes: ['sea', 'river', 'land'] }), '배로·육로로');
  assert.equal(legHowKo({ via: [[1, 1], [2, 2]], modes: ['land', 'sea', 'land'] }), '육로로·배로·육로로');
  // a vehicle with no mode recorded: the leg is drawn as land
  assert.equal(legHowKo({ vehicle: 'train' }), '열차로');
  assert.equal(legHowKo({ vehicle: 'unknown' }), '', 'explicitly unknown, no mode: nothing to say');
  assert.equal(legHowKo({ via: [[1, 1], [2, 2]], modes: ['land', 'river', 'land'], vehicle: ['wagon', 'steamboat', 'stagecoach'] }), '우마차로·증기선으로·역마차로');
  assert.equal(legHowKo({ via: [[1, 1]], modes: ['land', 'sea'], vehicle: ['unknown', 'ship'] }), '육로로·배로');
  assert.equal(legHowKo({ mode: 'air', vehicle: 'plane' }), '비행기로');
});

test('legHowUnlessNoted: the player headline leaves the how out when the note already says it (fix round 1)', async () => {
  const { legHowUnlessNoted } = await import('../js/core/journey.js');
  assert.equal(legHowUnlessNoted({ vehicle: 'train', legNote: '열차로 멕시코시티까지 (철도 노선은 대략적)' }), '');
  assert.equal(legHowUnlessNoted({ vehicle: 'train', legNote: '노선은 대략적' }), '열차로');
  assert.equal(legHowUnlessNoted({ vehicle: 'train' }), '열차로');
  assert.equal(legHowUnlessNoted({ mode: 'land', legNote: '육로로 가다' }), '육로로');
  assert.equal(legHowUnlessNoted({ via: [[1, 1]], modes: ['land', 'river'], vehicle: ['wagon', 'steamboat'], legNote: '마차로 … 증기선으로 오하이오강' }), '');
});

test('journeySegments: each part carries the vehicle of its mode run; legVehicles (Task 61)', async () => {
  const { legVehicles } = await import('../js/core/journey.js');
  const places = new Map([['a', { id: 'a', coord: [0, 0], certainty: 'known' }], ['b', { id: 'b', coord: [2, 0], certainty: 'known' }]]);
  const stop = { placeId: 'a', via: [[0.5, 0], [1, 0], [1.5, 0]], modes: ['land', 'river', 'river', 'land'], vehicle: ['wagon', 'steamboat', 'stagecoach'] };
  const segs = journeySegments({ stops: [stop, { placeId: 'b' }] }, places);
  assert.deepEqual(segs.map(s => [s.mode, s.vehicle]), [['land', 'wagon'], ['river', 'steamboat'], ['land', 'stagecoach']]);
  assert.deepEqual(legVehicles(stop), ['wagon', 'steamboat', 'stagecoach']);
  assert.deepEqual(legVehicles({ mode: 'land', vehicle: 'train' }), ['train']);
  assert.deepEqual(legVehicles({ mode: 'land' }), ['unknown']);
  // a malformed list falls back to unknown (the validator reports it)
  assert.deepEqual(legVehicles({ via: [[1, 1]], modes: ['land', 'sea'], vehicle: ['foot'] }), ['unknown', 'unknown']);
  assert.equal(journeySegments({ stops: [{ placeId: 'a', vehicle: 'train' }, { placeId: 'b' }] }, places)[0].vehicle, 'train');
});

test('resolveSharedLegs copies the shared leg\'s vehicle with its route (Task 61)', async () => {
  const { resolveSharedLegs } = await import('../js/core/journey.js');
  const a = { id: 'a', stops: [{ placeId: 'x', mode: 'land', vehicle: 'wagon' }, { placeId: 'y' }] };
  const b = { id: 'b', stops: [{ placeId: 'x', legOf: { journey: 'a', from: 'x' } }, { placeId: 'y' }] };
  assert.equal(resolveSharedLegs([a, b])[1].stops[0].vehicle, 'wagon');
});

test('a leg across the antimeridian is drawn the short way (no jump of 180° or more)', () => {
  const places = new Map([
    ['a', { id: 'a', coord: [150, -40], certainty: 'known' }],
    ['b', { id: 'b', coord: [-149.5, -23.4], certainty: 'known' }],
  ]);
  const j = { stops: [{ placeId: 'a', mode: 'sea', via: [[179.5, -38]] }, { placeId: 'b' }] };
  const [seg] = journeySegments(j, places);
  for (let i = 1; i < seg.coords.length; i++) assert.ok(Math.abs(seg.coords[i][0] - seg.coords[i - 1][0]) < 180);
  assert.equal(seg.coords.at(-1)[0], 210.5);
});

test('legs after an antimeridian crossing continue from the unwrapped longitude', () => {
  const places = new Map([
    ['a', { id: 'a', coord: [170, -20], certainty: 'known' }],
    ['b', { id: 'b', coord: [-170, -20], certainty: 'known' }],
    ['c', { id: 'c', coord: [-160, -15], certainty: 'known' }],
  ]);
  const j = { stops: [{ placeId: 'a', mode: 'sea' }, { placeId: 'b', mode: 'sea' }, { placeId: 'c' }] };
  const segs = journeySegments(j, places);
  const all = segs.flatMap(s => s.coords);
  for (let i = 1; i < all.length; i++) assert.ok(Math.abs(all[i][0] - all[i - 1][0]) < 180);
  assert.equal(segs[1].coords[0][0], 190);
  assert.equal(segs.at(-1).coords.at(-1)[0], 200);
});

test('legApproximate: a leg no source gives the way of is drawn dashed, the next leg is not (Task 45 review)', () => {
  const placeById = new Map([['a', { id: 'a', coord: [0, 0], certainty: 'known' }], ['b', { id: 'b', coord: [1, 1], certainty: 'known' }], ['c', { id: 'c', coord: [2, 2], certainty: 'known' }]]);
  const segs = journeySegments({ stops: [{ placeId: 'a', mode: 'land', legApproximate: true }, { placeId: 'b', mode: 'land' }, { placeId: 'c' }] }, placeById);
  assert.deepEqual(segs.map(s => [s.index, s.dashed]), [[0, true], [1, false]]);
});

test('routeKey: the legend rows and note shown with a route (journey panel and player header)', () => {
  const segs = [
    { mode: 'land', dashed: false }, { mode: 'sea', dashed: false }, { mode: 'river', dashed: false }, { mode: 'land', dashed: true },
  ];
  assert.deepEqual(routeKey({ stops: [] }, segs), {
    rows: [{ kind: 'land', label: '육로' }, { kind: 'sea', label: '뱃길' }, { kind: 'dashed', label: '불확실 · 길 미상' },
      { kind: 'mark', mark: 'ship', label: '배' }, { kind: 'mark', mark: 'dot', label: '기록 없음 · 점' }],
    note: ROUTE_NOTE,
  });
  assert.deepEqual(routeKey({ stops: [] }, [{ mode: 'sea', dashed: false }], { crossing: true }).rows,
    [{ kind: 'sea', label: '뱃길' }, { kind: 'unknown', label: '경로 미상 (그림으로만)' }, { kind: 'mark', mark: 'ship', label: '배' }]);
  // nothing drawn: no key at all
  assert.equal(routeKey({ stops: [] }, []), null);
  // Task 61: railway and flight line styles, then one row per mark of the recorded vehicles (unknown: none)
  assert.deepEqual(routeKey({ stops: [] }, [
    { mode: 'land', vehicle: 'train', dashed: false }, { mode: 'air', vehicle: 'plane', dashed: false },
    { mode: 'land', vehicle: 'stagecoach', dashed: false }, { mode: 'land', vehicle: 'wagon', dashed: true },
    { mode: 'river', vehicle: 'steamboat', dashed: false }, { mode: 'land', vehicle: 'unknown', dashed: false },
  ]).rows, [
    { kind: 'land', label: '육로' }, { kind: 'sea', label: '뱃길' }, { kind: 'dashed', label: '불확실 · 길 미상' },
    { kind: 'rail', label: '철도 · 열차' }, { kind: 'air', label: '항공 · 비행기' },
    { kind: 'mark', mark: 'rut', label: '우마차·역마차' }, { kind: 'mark', mark: 'ship', label: '증기선' },
    { kind: 'mark', mark: 'dot', label: '기록 없음 · 점' },
  ]);
  // a ship is drawn on every water leg, recorded or not; a land leg with no vehicle gets the dot row
  assert.deepEqual(routeKey({ stops: [] }, [{ mode: 'sea', dashed: false }, { mode: 'land', vehicle: 'foot', dashed: false }]).rows.slice(2),
    [{ kind: 'mark', mark: 'foot', label: '도보' }, { kind: 'mark', mark: 'ship', label: '배' }]);
  // a train-only journey has no plain land row
  assert.deepEqual(routeKey({ stops: [] }, [{ mode: 'land', vehicle: 'train', dashed: false }]).rows.map(r => r.kind), ['rail']);
  // schematic journeys: the plate's trail, the disputed direction, and the plate note
  assert.deepEqual(routeKey({ view: 'schematic', stops: [{}, { legDisputed: true }] }, []), {
    rows: [{ kind: 'trail', label: '여정 경로 (개략도)' }, { kind: 'dashed', label: '방향은 해석에 따라 다름' }],
    note: '개략도 · 본문 해석',
  });
});

test('legDetailZoom: a leg joining detail sites zooms in to their minzoom, other legs never', () => {
  const city = { id: 'jerusalem', coord: [35.2, 31.8] };
  const site = { id: 'upper-room', coord: [35.23, 31.77], minzoom: 13 };
  assert.equal(legDetailZoom([city, site], 9), 13);
  assert.equal(legDetailZoom([site, { ...site, minzoom: 14 }], 9), 14);
  assert.equal(legDetailZoom([city, site], 13), null); // already drawn
  assert.equal(legDetailZoom([city, site], 15.2), null); // never zooms out
  assert.equal(legDetailZoom([city, { id: 'bethany', coord: [35.26, 31.77] }], 5), null);
  assert.equal(legDetailZoom([], 5), null);
});

test('alternate routes: faint lines before the route, only with the whole route; legend rows', async () => {
  const { alternateFeatures } = await import('../js/core/journey.js');
  const j = { ...J([{ placeId: 'a' }, { placeId: 'c' }]), orderApproximate: true,
    alternates: [{ nameKo: '북쪽 경로설 (헬랄 산)', coords: [[0, 0], [1, 1], [2, 2]], sources: [] }] };
  const alts = alternateFeatures(j);
  assert.equal(alts.length, 1);
  assert.deepEqual(alts[0].properties, { alt: true, name: '북쪽 경로설' });
  assert.ok(alts[0].geometry.coordinates.length > 3);
  const full = journeyToGeoJSON(j, placeById);
  assert.equal(full.features[0].properties.alt, true);
  assert.equal(journeyToGeoJSON(j, placeById, 1).features.some(f => f.properties.alt), false);
  const segs = journeySegments(j, placeById);
  assert.equal(segs[0].loose, true);
  const kinds = routeKey(j, segs).rows.map(r => r.kind);
  assert.ok(kinds.includes('loose') && kinds.includes('alt'));
  assert.deepEqual(routeKey(J([{ placeId: 'a' }, { placeId: 'c' }]), journeySegments(J([{ placeId: 'a' }, { placeId: 'c' }]), placeById)).rows.map(r => r.kind), ['land', 'mark']);
});

test('stripNames: the current stop never shares a row with a named neighbour (final review M1)', async () => {
  const { stripNames } = await import('../js/core/journey.js');
  // every 2nd named; ends always named
  const base = stripNames(15, 0, 2);
  assert.deepEqual(base.map(x => x.named), base.map((_, i) => i % 2 === 0 || i === 14));
  // current stop 1, between the start (0) and stop 2: opposite row to the start, stop 2 loses its name
  const a = stripNames(15, 1, 2);
  assert.ok(a[1].named && a[0].named);
  assert.notEqual(a[1].up, a[0].up);
  assert.ok(!a[2].named || a[2].up !== a[1].up);
  // anywhere: no named stop within `every` slots in the current stop's row
  for (const [n, every] of [[15, 2], [15, 3], [40, 4], [9, 5], [3, 2]]) {
    for (let step = 0; step < n; step++) {
      const r = stripNames(n, step, every);
      assert.ok(r[step].named, `${n}/${every}/${step} current named`);
      assert.ok(r[0].named && r[n - 1].named, 'ends named');
      for (let i = Math.max(0, step - every + 1); i < Math.min(n, step + every); i++) {
        if (i === step || !r[i].named || r[i].up !== r[step].up) continue;
        // only both ends of a journey too short to keep them apart may share the current stop's row
        assert.ok(n <= every + 1, `${n}/${every}/${step}: ${i} collides`);
      }
    }
  }
});
