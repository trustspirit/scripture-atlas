import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRef, refUrl, validateSchematic, relationsOf, schematicLegs, isSchematicPlace, phoneCaption,
  planarLength, planarPointAt, planarUpTo, planarFootprints, unplacedOf,
} from '../js/core/schematic.js';

test('parseRef reads Korean Book of Mormon references', () => {
  assert.deepEqual(parseRef('앨 22:27'), { book: '앨', slug: 'alma', chapter: 22, verse: 27 });
  assert.deepEqual(parseRef('모사 9:6–8'), { book: '모사', slug: 'mosiah', chapter: 9, verse: 6 });
  assert.deepEqual(parseRef('3니 11:1'), { book: '3니', slug: '3-ne', chapter: 11, verse: 1 });
  assert.deepEqual(parseRef('니전 18:23'), { book: '니전', slug: '1-ne', chapter: 18, verse: 23 });
  assert.equal(parseRef('옴 1:13').slug, 'omni');
  assert.equal(parseRef('4니 1:48').slug, '4-ne');
  assert.equal(parseRef('행 17:1'), null);
  assert.equal(parseRef('앨 22'), null);
  assert.equal(parseRef(''), null);
});

test('refUrl links the Korean Gospel Library verse', () => {
  assert.equal(refUrl('앨 22:27'), 'https://www.churchofjesuschrist.org/study/scriptures/bofm/alma/22?lang=kor&id=p27#p27');
  assert.equal(refUrl('xx 1:1'), null);
});

const ds = {
  places: [
    { id: 'a', coord: null, certainty: 'unknown' },
    { id: 'b', coord: null, certainty: 'unknown' },
    { id: 'c', coord: null, certainty: 'unknown' },
    { id: 'k', coord: [35, 31], certainty: 'known' },
    { id: 'u', coord: null, certainty: 'unknown' },
  ],
  journeys: [
    { id: 'j1', view: 'schematic', stops: [{ placeId: 'a' }, { placeId: 'b' }, { placeId: 'c' }] },
    { id: 'j2', stops: [{ placeId: 'k' }, { placeId: 'k' }] },
  ],
};
const sch = () => ({
  id: 'bom',
  features: [{ id: 'strip', nameKo: '광야 지대', x: 50, y: 75 }],
  nodes: [
    { placeId: 'a', x: 10, y: 10, kind: 'city', note: 'n', refs: ['앨 2:15'] },
    { placeId: 'b', x: 50, y: 50, kind: 'hill', note: 'n', refs: ['앨 2:15'] },
    { placeId: 'c', x: 90, y: 90, kind: 'water', note: 'n', refs: ['앨 2:15'] },
  ],
  relations: [
    { from: 'a', to: 'b', kind: 'direction', text: 't', refs: ['앨 6:7'] },
    { from: 'c', to: 'strip', kind: 'boundary', text: 't', refs: ['앨 22:27'], disputed: true },
  ],
  trails: { j1: [[[20, 30]], []] },
  arrivals: [
    { journeyId: 'j2', origin: 'k', x: 9, y: 91, from: [-16, 101], label: 'l', note: 'n', hint: 'h', refs: ['니전 18:23'],
      crossing: [[55, 15], [65, 5]], crossingNote: '경로 미상', crossingLabel: '바다를 건넘' },
  ],
});

test('valid schematic has no errors', () => {
  assert.deepEqual(validateSchematic(sch(), ds), []);
});

test('validateSchematic reports bad nodes, relations and trails', () => {
  const s = sch();
  s.nodes.push({ placeId: 'zz', x: 120, y: 5, kind: 'castle', note: '', refs: [] });
  s.nodes.push({ placeId: 'a', x: 1, y: 1, kind: 'city', note: 'n', refs: ['앨 1:1'] });
  s.nodes.push({ placeId: 'k', x: 1, y: 1, kind: 'city', note: 'n', refs: ['앨 1:1'] });
  s.relations.push({ from: 'a', to: 'nowhere', kind: 'direction', text: 't', refs: ['앨 6:7'] });
  s.relations.push({ from: 'a', to: 'b', kind: 'vibes', text: '', refs: ['행 1:1'] });
  s.relations.push({ from: 'a', to: 'b', kind: 'direction', text: 't', refs: [] });
  s.trails.j1 = [[[20, 30]]];
  s.trails.j2 = [[]];
  s.trails.jx = [[]];
  const errs = validateSchematic(s, ds);
  for (const e of [
    'unknown place: zz in schematic node',
    'invalid position: zz',
    'invalid kind: castle in schematic node zz',
    'no refs: schematic node zz',
    'duplicate schematic node: a',
    'schematic node on a mapped place: k',
    'unknown relation end: nowhere',
    'invalid relation kind: vibes',
    'invalid ref: 행 1:1',
    'no text: relation a→b',
    'no refs: relation a→b',
    'trail legs != stops - 1: j1',
    'trail for a map journey: j2',
    'unknown journey in trails: jx',
  ]) assert.ok(errs.includes(e), `missing "${e}" in ${JSON.stringify(errs)}`);
});

test('validateSchematic checks arrivals (point or area, origin on the map, crossing)', () => {
  const d = { ...ds, journeys: [...ds.journeys, { id: 'j5', stops: [{ placeId: 'k' }] }, { id: 'j6', stops: [{ placeId: 'k' }] }] };
  const s = sch();
  s.arrivals.push({ journeyId: 'j5', origin: 'k', area: [[10, 0], [90, 0], [50, 20]], label: 'l', note: 'n', hint: 'h', refs: ['힐 6:10'] });
  assert.deepEqual(validateSchematic(s, d), []);
  s.arrivals.push(
    { journeyId: 'nope', origin: 'k', area: [] },
    { journeyId: 'j1', origin: 'a', x: 5, y: 5, from: [0, 0], label: 'l', note: 'n', hint: 'h', refs: ['앨 1:1'] },
    { journeyId: 'j6', origin: 'k', x: 150, y: 5, from: [0, 0], label: '', note: 'n', hint: 'h', refs: ['행 1:1'], crossing: [[1, 1]] },
    { journeyId: 'j5', origin: 'k', area: [[1, 1]], label: 'l', note: 'n', hint: 'h', refs: ['힐 6:10'] },
  );
  const errs = validateSchematic(s, d);
  for (const e of [
    'unknown journey in arrivals: nope',
    'arrival for a schematic journey: j1',
    'arrival origin not on the map: j1',
    'invalid arrival point: j6',
    'no label: arrival j6',
    'invalid ref: 행 1:1',
    'invalid crossing: j6',
    'no crossingNote: arrival j6',
    'no crossingLabel: arrival j6',
    'duplicate arrival: j5',
    'invalid arrival area: j5',
  ]) assert.ok(errs.includes(e), `missing "${e}" in ${JSON.stringify(errs)}`);
});

test('a point arrival may name the place node it lands at (drawn by that node)', () => {
  const s = sch();
  s.arrivals[0].placeId = 'a';
  assert.deepEqual(validateSchematic(s, ds), []);
  s.arrivals[0].placeId = 'k';
  assert.ok(validateSchematic(s, ds).includes('arrival place is not a schematic node: j2'));
  const s2 = sch();
  s2.arrivals[0] = { journeyId: 'j2', origin: 'k', placeId: 'a', area: [[10, 0], [90, 0], [50, 20]], label: 'l', note: 'n', hint: 'h', refs: ['힐 6:10'] };
  assert.ok(validateSchematic(s2, ds).includes('arrival place on an area landing: j2'));
});

test('schematic journey stops must be schematic nodes', () => {
  const d = { ...ds, journeys: [...ds.journeys, { id: 'j3', view: 'schematic', stops: [{ placeId: 'a' }, { placeId: 'k' }] }] };
  const s = sch();
  s.trails.j3 = [[]];
  assert.ok(validateSchematic(s, d).includes('schematic journey stop not on the schematic: j3#1'));
  const d2 = { ...ds, journeys: [...ds.journeys, { id: 'j4', view: 'schematic', stops: [{ placeId: 'a' }, { placeId: 'b' }] }] };
  assert.ok(validateSchematic(sch(), d2).includes('no trail for schematic journey: j4'));
});

test('relationsOf lists relations at either end with the other end', () => {
  const r = relationsOf(sch(), 'b');
  assert.equal(r.length, 1);
  assert.equal(r[0].other, 'a');
  assert.equal(relationsOf(sch(), 'c')[0].other, 'strip');
  assert.deepEqual(relationsOf(sch(), 'zz'), []);
});

test('isSchematicPlace only for nodes', () => {
  assert.equal(isSchematicPlace(sch(), 'a'), true);
  assert.equal(isSchematicPlace(sch(), 'k'), false);
  assert.equal(isSchematicPlace(null, 'a'), false);
});

test('schematicLegs smooth each leg through its waypoints and keep the ends', () => {
  const legs = schematicLegs(ds.journeys[0], sch());
  assert.equal(legs.length, 2);
  assert.deepEqual(legs[0].coords[0], [10, 10]);
  assert.deepEqual(legs[0].coords[legs[0].coords.length - 1], [50, 50]);
  assert.ok(legs[0].coords.some(p => p[0] === 20 && p[1] === 30), 'waypoint kept');
  assert.ok(legs[0].coords.length > 3);
  assert.equal(legs[1].index, 1);
  assert.equal(legs[1].toIndex, 2);
  // a two-point leg is a straight, evenly sampled line
  const mid = legs[1].coords[Math.floor(legs[1].coords.length / 2)];
  assert.ok(Math.abs(mid[0] - mid[1]) < 1e-9);
});

test('schematicLegs is empty for a journey without a trail or schematic', () => {
  assert.deepEqual(schematicLegs(ds.journeys[1], sch()), []);
  assert.deepEqual(schematicLegs(ds.journeys[0], null), []);
});

test('planar helpers measure, interpolate and cut', () => {
  const line = [[0, 0], [3, 4], [3, 10]];
  assert.equal(planarLength(line), 11);
  assert.deepEqual(planarPointAt(line, 0), { x: 0, y: 0, angle: Math.atan2(4, 3) * 180 / Math.PI });
  const p = planarPointAt(line, 8 / 11);
  assert.ok(Math.abs(p.x - 3) < 1e-9 && Math.abs(p.y - 7) < 1e-9);
  assert.equal(p.angle, 90);
  assert.deepEqual(planarPointAt(line, 2).x, 3);
  const cut = planarUpTo(line, 5 / 11);
  assert.deepEqual(cut, [[0, 0], [3, 4]]);
  const cut2 = planarUpTo(line, 8 / 11);
  assert.equal(cut2.length, 3);
  assert.ok(Math.abs(cut2[2][1] - 7) < 1e-9);
  assert.deepEqual(planarUpTo(line, 1), line);
});

test('planarFootprints alternate sides along the path', () => {
  const f = planarFootprints([[0, 0], [10, 0]], 2);
  assert.equal(f.length, 5);
  assert.deepEqual(f.map(p => p.x), [1, 3, 5, 7, 9]);
  assert.deepEqual(f.map(p => p.side), ['L', 'R', 'L', 'R', 'L']);
  assert.equal(f[0].angle, 0);
  assert.deepEqual(planarFootprints([[0, 0]], 2), []);
});

test('unplaced places are listed with the text reason, never also drawn', () => {
  const s = sch();
  s.unplaced = [{ placeId: 'u', note: '북쪽 땅 전체의 이름', refs: ['힐 6:10'] }];
  assert.deepEqual(validateSchematic(s, ds), []);
  assert.equal(unplacedOf(s, 'u').note, '북쪽 땅 전체의 이름');
  assert.equal(unplacedOf(s, 'a'), null);
  assert.equal(isSchematicPlace(s, 'u'), false);
  s.unplaced.push({ placeId: 'a', note: 'x', refs: ['힐 6:10'] }, { placeId: 'nope', note: '', refs: [] }, { placeId: 'k', note: 'x', refs: ['힐 6:10'] });
  const errs = validateSchematic(s, ds);
  for (const e of ['unplaced place is also a node: a', 'unknown place: nope in unplaced', 'no text: unplaced nope', 'no refs: unplaced nope', 'unplaced place has coordinates: k']) {
    assert.ok(errs.includes(e), `${e} in ${errs.join(' | ')}`);
  }
});

test('majorPlaces: the places the overview names before zooming in (most events and journey stops)', async () => {
  const { majorPlaces } = await import('../js/core/schematic.js');
  const { loadAllFromDisk } = await import('./helpers.mjs');
  const real = loadAllFromDisk(new URL('..', import.meta.url).pathname);
  const sch = real.schematics[0];
  const major = majorPlaces(sch, real.events, real.journeys);
  for (const id of ['zarahemla', 'land-of-nephi', 'valley-of-gideon', 'ammonihah', 'temple-bountiful', 'cumorah-bom']) assert.ok(major.has(id), id);
  for (const id of ['land-of-antum', 'ani-anti', 'city-of-noah']) assert.ok(!major.has(id), id);
  assert.ok(major.size >= 12 && major.size <= 24, String(major.size));
  assert.ok([...major].every(id => sch.nodes.some(n => n.placeId === id)));
  // a smaller toy: counted from events and stops, at least `min` (3) between them
  const toy = { nodes: [{ placeId: 'a' }, { placeId: 'b' }, { placeId: 'c' }] };
  const ev = [{ placeId: 'a' }, { placeId: 'a' }, { placeId: 'b' }];
  const jr = [{ view: 'schematic', stops: [{ placeId: 'a' }, { placeId: 'b' }, { placeId: 'b' }] }];
  assert.deepEqual([...majorPlaces(toy, ev, jr)].sort(), ['a', 'b']);
});

test('phoneCaption: on a phone the caption steps aside while the explainer says the same', () => {
  assert.equal(phoneCaption({ introShown: true, placeOpen: false }), false);
  assert.equal(phoneCaption({ introShown: true, placeOpen: true }), true, 'a card open hides the explainer (css): the caption says it');
  assert.equal(phoneCaption({ introShown: false, placeOpen: false }), true, 'the explainer closed: the caption stays');
});

test('the plate is drawn in the world map\'s colours, with its relief image precached (owner 2026-12-20)', async () => {
  const { readFileSync, statSync } = await import('node:fs');
  const { COLORS } = await import('../js/map/style.js');
  const { RELIEF } = await import('../js/core/schematic.js');
  const { precacheList } = await import('../scripts/lib/precache.mjs');
  const svg = readFileSync(new URL('../js/ui/schematic/svg.js', import.meta.url), 'utf8');
  for (const k of ['land', 'water', 'waterLine', 'coast', 'waterway']) assert.ok(svg.includes(`'${COLORS[k]}'`), `${k} ${COLORS[k]} in svg.js`);
  const root = new URL('..', import.meta.url);
  assert.ok(statSync(new URL(RELIEF.file, root)).size < 200 * 1024, 'relief under 200 KB');
  assert.ok(precacheList(root.pathname).local.includes(RELIEF.file), 'relief precached');
  assert.ok(readFileSync(new URL('../js/ui/schematic/plate.js', import.meta.url), 'utf8').includes('RELIEF.file'));
});

test('the land northward has no drawn end: its sides run up under a fade (owner 2026-12-20: the text gives no north coast)', async () => {
  const { readFileSync } = await import('node:fs');
  const sch = JSON.parse(readFileSync(new URL('../data/schematic/bom.json', import.meta.url), 'utf8'))[0];
  const fade = sch.shapes.northFade;
  assert.ok(fade && fade.from > fade.to, 'fades out going north');
  const top = Math.min(...sch.shapes.land.map(p => p[1]));
  assert.ok(top < fade.to - 10, `the land runs on past the fade (${top})`);
  // no node sits in the fade
  assert.ok(sch.nodes.every(n => n.y > fade.from), 'every place is below the fade');
  assert.ok(readFileSync(new URL('../js/ui/schematic/plate.js', import.meta.url), 'utf8').includes('northFade'));
});

test('the land southward is closed by a coast of unknown shape: dashed, no water lines (owner 2026-12-20)', async () => {
  const { readFileSync } = await import('node:fs');
  const sch = JSON.parse(readFileSync(new URL('../data/schematic/bom.json', import.meta.url), 'utf8'))[0];
  const sc = sch.shapes.southCoast;
  assert.ok(sc && Number.isFinite(sc.from) && /앨 22:32/.test(sc.note), 'south coast settings with its verse');
  const bottom = Math.max(...sch.shapes.land.map(p => p[1]));
  assert.ok(bottom > sc.from + 8, 'the land closes south of where the dashed coast begins');
  assert.ok(sch.nodes.every(n => n.y < sc.from), 'every place lies north of it');
  // not a straight edge: the southern coast points spread over several grid units of y
  const south = sch.shapes.land.filter(p => p[1] > sc.from);
  assert.ok(Math.max(...south.map(p => p[1])) - Math.min(...south.map(p => p[1])) > 8);
  assert.ok(readFileSync(new URL('../js/ui/schematic/plate.js', import.meta.url), 'utf8').includes('southCoast'));
});

test('plateSpan: the plate is fitted from y 0 down to the closed south coast, so that coast is on screen', async () => {
  const { readFileSync } = await import('node:fs');
  const { plateSpan } = await import('../js/core/schematic.js');
  const sch = JSON.parse(readFileSync(new URL('../data/schematic/bom.json', import.meta.url), 'utf8'))[0];
  const bottom = Math.max(...sch.shapes.land.map(p => p[1]));
  const [y0, y1] = plateSpan(sch);
  assert.equal(y0, 0);
  assert.ok(y1 >= bottom && y1 <= bottom + 3, `${y1} vs coast ${bottom}`);
  assert.deepEqual(plateSpan({ shapes: { land: [[0, 0], [10, 90]] } }), [0, 100], 'never under the grid');
});

test('the relief raises only what the text names: the south higher, the hills and mounts it names; no decorative highlands', async () => {
  const { readFileSync } = await import('node:fs');
  const sch = JSON.parse(readFileSync(new URL('../data/schematic/bom.json', import.meta.url), 'utf8'))[0];
  assert.equal(sch.shapes.highlands, undefined, 'no decorative highland points (owner 2026-12-20)');
  assert.equal(sch.shapes.trees, undefined);
  const src = readFileSync(new URL('../scripts/build-relief.mjs', import.meta.url), 'utf8');
  assert.ok(!/highlands|stripMid/.test(src), 'no mountain range drawn along the wilderness strip or at made-up points');
  assert.ok(/kind === 'hill'/.test(src), 'the named hills');
});

test('desktop: the caption ends short of an open card (it ran under the card, cut mid-word)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../js/ui/schematic/layout.js', import.meta.url), 'utf8');
  assert.match(src, /Object\.assign\(caption\.style, \{ left: `\$\{A\.pad\.left \+ 16\}px`.*maxWidth: `\$\{Math\.max\(200, Math\.min\(560, A\.W - A\.pad\.left - A\.pad\.right/);
});
