import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ERA_OVERLAY_URL, AUTO, ERA_HINTS, overlap, eraFocus, pickEra, eraForFocus, activeEra } from '../js/core/overlays.js';
import { WORLD_BANDS, MIN_YEAR, MAX_YEAR, yearToFraction } from '../js/core/era.js';
import { precacheList } from '../scripts/lib/precache.mjs';
import { loadAllFromDisk } from './helpers.mjs';

// Era overlays and world-history bands (Task 32).
const root = fileURLToPath(new URL('..', import.meta.url));
const doc = JSON.parse(readFileSync(root + ERA_OVERLAY_URL, 'utf8'));
const ds = loadAllFromDisk(root);
const journeyById = new Map(ds.journeys.map(j => [j.id, j]));

test('overlay file stays small and is precached for offline use (fetched lazily, not at boot)', () => {
  assert.ok(statSync(root + ERA_OVERLAY_URL).size < 300 * 1024, 'under ~300 KB');
  assert.ok(precacheList(root).local.includes(ERA_OVERLAY_URL));
  const html = readFileSync(root + 'index.html', 'utf8');
  assert.ok(!html.includes(ERA_OVERLAY_URL), 'not preloaded by the page');
});

test('overlay file records its licence and attribution', () => {
  assert.equal(doc.license.name, 'ODbL 1.0');
  const labels = doc.attribution.map(a => a.label).join(' ');
  assert.match(labels, /AWMC/);
  assert.match(labels, /Natural Earth/);
  const readme = readFileSync(root + 'README.md', 'utf8');
  assert.match(readme, /AWMC/);
  assert.match(readme, /ODbL/);
  assert.match(readFileSync(root + 'js/map/credits.js', 'utf8'), /Ancient boundaries: AWMC \(ODbL\)/);
});

test('eras: ids unique, Korean titles, years in order on the ruler, refs and labelled sources', () => {
  const ids = doc.eras.map(e => e.id);
  assert.deepEqual(ids, ['tribes', 'united', 'divided', 'assyria', 'babylon', 'persia', 'christ', 'paul']);
  let prevEnd = -Infinity;
  for (const e of doc.eras) {
    assert.match(e.title, /[가-힣]/, e.id);
    const [a, b] = e.year;
    assert.ok(Number.isInteger(a) && Number.isInteger(b) && a <= b && a !== 0 && b !== 0, `${e.id} years`);
    assert.ok(a > prevEnd, `${e.id} does not overlap the era before`);
    assert.ok(a >= MIN_YEAR && b <= MAX_YEAR, `${e.id} on the ruler`);
    prevEnd = b;
    assert.ok(e.refs.length >= 1, `${e.id} refs`);
    assert.ok(e.sources.some(s => s.label.startsWith('교회 · 성경 지도')), `${e.id} cites a Church Bible map`);
    for (const s of e.sources) {
      assert.match(s.label, /^(교회|BYU|기타) · /, `${e.id}: ${s.label}`);
      assert.match(s.url, /^https:\/\//);
    }
  }
});

test('features: every era has regions with a label each; valid rings; coordinates in the Old World', () => {
  const eraIds = new Set(doc.eras.map(e => e.id));
  const areas = doc.features.filter(f => !f.properties.label);
  const labels = doc.features.filter(f => f.properties.label);
  for (const id of eraIds) assert.ok(areas.some(f => f.properties.era === id), `${id} has areas`);
  for (const f of doc.features) {
    const p = f.properties;
    assert.ok(eraIds.has(p.era), `${p.name}: known era`);
    assert.match(p.name, /^[가-힣·\s]+$/, `${p.name}: Korean name`);
    assert.ok(['region', 'other'].includes(p.kind));
  }
  for (const f of areas) {
    assert.ok([0, 1, 2, 3].includes(f.properties.tint));
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    assert.ok(['Polygon', 'MultiPolygon'].includes(f.geometry.type));
    for (const poly of polys) {
      for (const ring of poly) {
        assert.ok(ring.length >= 4, `${f.properties.name}: ring`);
        assert.deepEqual(ring[0], ring[ring.length - 1], `${f.properties.name}: closed ring`);
        for (const [lng, lat] of ring) {
          assert.ok(lng > 0 && lng < 90 && lat > 15 && lat < 50, `${f.properties.name}: ${lng},${lat}`);
          assert.ok(Math.round(lng * 1000) === lng * 1000 || Math.abs(lng * 1000 - Math.round(lng * 1000)) < 1e-6, 'rounded');
        }
      }
    }
    const lab = labels.filter(l => l.properties.era === f.properties.era && l.properties.name === f.properties.name);
    assert.ok(lab.length >= 1, `${f.properties.era}/${f.properties.name}: label`);
  }
  for (const l of labels) {
    assert.equal(l.geometry.type, 'Point');
    assert.ok(['l', 'm', 's'].includes(l.properties.size));
  }
});

test('names follow the Church Bible maps (spot checks) and the twelve tribes are all there', () => {
  const names = (era) => new Set(doc.features.filter(f => f.properties.era === era && !f.properties.label).map(f => f.properties.name));
  const tribes = names('tribes');
  for (const t of ['르우벤', '시므온', '유다', '잇사갈', '스불론', '베냐민', '단', '납달리', '갓', '아셀', '에브라임', '므낫세']) assert.ok(tribes.has(t), t);
  assert.ok(names('divided').has('북이스라엘') && names('divided').has('유다'));
  for (const n of ['갈릴리', '사마리아', '유대', '이두매', '베레아', '데가볼리']) assert.ok(names('christ').has(n), n);
  for (const n of ['마게도냐', '아가야', '아시아', '갈라디아', '길리기아', '수리아', '구브로', '그레데', '이달리야', '시칠리아', '멜리데']) assert.ok(names('paul').has(n), n);
  // "트레이스" on Bible Map 13 is 트레이스 타베르네 (Three Taverns), not Thrace: no such region
  assert.ok(!doc.features.some(f => f.properties.name === '트레이스'));
  // after the division Philistia is its own, unshaded area; Judah stops at the Shephelah
  const phil = doc.features.find(f => f.properties.era === 'divided' && f.properties.name === '블레셋' && !f.properties.label);
  assert.equal(phil && phil.properties.kind, 'other');
  const judah = doc.features.find(f => f.properties.era === 'divided' && f.properties.name === '유다' && !f.properties.label);
  const lngs = (f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).flat(2).map(c => c[0]);
  assert.ok(Math.min(...lngs(judah)) >= 34.4, 'Judah west edge');
  // Persia ends at the Indus, not in the Tarim
  const persia = doc.features.find(f => f.properties.era === 'persia' && !f.properties.label);
  assert.ok(Math.max(...lngs(persia)) <= 75.5);
});

test('no Book of Mormon geography: no overlay name is a Book of Mormon place and nothing lies in the Americas', () => {
  const bomPlaces = new Set(ds.places.filter(p => !p.coord).map(p => p.nameKo));
  for (const f of doc.features) assert.ok(!bomPlaces.has(f.properties.name), f.properties.name);
  // the coordinate check above already keeps every ring east of Greenwich
});

test('world bands: in order, apart, on the ruler, named in Korean', () => {
  let prev = -Infinity;
  for (const b of WORLD_BANDS) {
    assert.ok(b.a < b.b && b.a >= prev, `${b.name} in order, no overlap`);
    assert.ok(b.a >= MIN_YEAR && b.b <= MAX_YEAR);
    assert.match(b.name, /[가-힣]/);
    assert.ok(yearToFraction(b.b) > yearToFraction(b.a));
    prev = b.b;
  }
  assert.deepEqual(WORLD_BANDS.map(b => b.name), ['애굽 신왕국', '앗수르', '바벨론', '바사', '헬라', '로마']);
});

test('overlap counts shared years; touching ranges share 0', () => {
  assert.equal(overlap([-10, 10], [0, 30]), 10);
  assert.equal(overlap([1, 5], [5, 9]), 0);
  assert.ok(overlap([1, 5], [6, 9]) < 0);
});

test('eraFocus: the selected journey first, then the ruler range (open ends clamped), else null', () => {
  assert.deepEqual(eraFocus({ selectedJourneyId: 'paul-journey-2', yearRange: [-900, -800] }, journeyById), { years: [50, 53], journey: true });
  assert.deepEqual(eraFocus({ yearRange: [-900, -800] }, journeyById), { years: [-900, -800] });
  assert.deepEqual(eraFocus({ yearRange: [-Infinity, -1200] }, journeyById), { years: [MIN_YEAR, -1200] });
  assert.deepEqual(eraFocus({ yearRange: [1830, Infinity] }, journeyById), { years: [1830, MAX_YEAR] });
  assert.equal(eraFocus({ yearRange: null }, journeyById), null);
  assert.equal(eraFocus({}, journeyById), null);
});

const eraOf = (id, yearRange = null) => eraForFocus(doc.eras, eraFocus({ selectedJourneyId: id, yearRange }, journeyById));

test('undated journeys use their own hint, never the ruler: Judges and Ruth → the twelve tribes, others none', () => {
  for (const id of ['ot-gideon', 'ot-ruth', 'ot-samuel-circuit', 'ot-ark-journey']) {
    assert.ok(journeyById.has(id), `${id} exists`);
    assert.equal(journeyById.get(id).year, null, `${id} is undated`);
    assert.equal(ERA_HINTS[id], 'tribes');
    assert.equal(eraOf(id), 'tribes', id);
    assert.equal(eraOf(id, [-900, -800]), 'tribes', `${id}: a narrowed ruler does not override the hint`);
  }
  for (const id of ['nt-seven-churches', 'bom-jaredites']) {
    assert.ok(journeyById.has(id), `${id} exists`);
    assert.equal(eraOf(id), null, id);
    assert.equal(eraOf(id, [-900, -800]), null, `${id}: no fallback to the ruler`);
  }
  // every hint names a real era and an undated journey
  for (const [id, era] of Object.entries(ERA_HINTS)) {
    assert.ok(doc.eras.some(e => e.id === era), era);
    assert.ok(journeyById.has(id) && !journeyById.get(id).year, id);
  }
  // a journey's own `era` field wins
  const own = new Map([['x', { id: 'x', year: null, era: 'persia' }]]);
  assert.equal(eraForFocus(doc.eras, eraFocus({ selectedJourneyId: 'x' }, own)), 'persia');
});

test('a journey that only grazes an era gets none; schematic journeys get none', () => {
  assert.equal(eraOf('ot-exodus'), null); // 3 of its 40 years fall in the tribes' era
  for (const j of ds.journeys.filter(x => x.view === 'schematic')) assert.equal(eraOf(j.id), null, j.id);
});

test('pickEra: each Bible journey gets the boundaries of its own time', () => {
  const expect = {
    'ot-conquest': 'tribes',
    'ot-elijah': 'divided',
    'ot-jonah': 'divided',
    'ot-exile-return': 'babylon',
    'ot-ezra-return': 'persia',
    'ot-nehemiah-return': 'persia',
    'jesus-childhood': 'christ',
    'jesus-galilee-ministry': 'christ',
    'jesus-last-week': 'christ',
    'peter-lydda-joppa-caesarea': 'christ',
    'paul-journey-1': 'paul',
    'paul-journey-2': 'paul',
    'paul-to-rome': 'paul',
    'ot-abraham': null, // patriarchs: no overlay
  };
  for (const [id, era] of Object.entries(expect)) {
    assert.ok(journeyById.has(id), id);
    assert.equal(eraOf(id), era, id);
  }
  // Church-history journeys lie after every era
  for (const j of ds.journeys.filter(x => x.collection === 'history' && x.year)) assert.equal(eraOf(j.id), null, j.id);
});

test('pickEra: a ruler range picks the era it shares most years with; ties go to the nearer middle', () => {
  assert.equal(pickEra(doc.eras, [-1000, -500]), 'divided');
  assert.equal(pickEra(doc.eras, [-600, -540]), 'babylon');
  assert.equal(pickEra(doc.eras, [-20, 60]), 'christ');
  assert.equal(pickEra(doc.eras, [1800, 2026]), null);
  assert.equal(pickEra(doc.eras, null), null);
  assert.equal(pickEra(doc.eras, [-1487, -1447], { minShare: 0.5 }), null);
  assert.equal(pickEra(doc.eras, [-1487, -1447]), 'tribes');
  const eras = [{ id: 'x', year: [0, 10] }, { id: 'y', year: [10, 40] }];
  assert.equal(pickEra(eras, [10, 10]), 'x'); // both share 0 years: x's middle (5) is nearer than y's (25)
  assert.equal(pickEra([{ id: 'x', year: [0, 10] }, { id: 'y', year: [10, 14] }], [10, 10]), 'y');
});

test('activeEra: a picked era wins over the focus; an unknown pick draws nothing; auto follows the focus', () => {
  const state = { selectedJourneyId: 'paul-journey-2', yearRange: null };
  assert.equal(activeEra(doc.eras, 'persia', state, journeyById), 'persia');
  assert.equal(activeEra(doc.eras, 'nope', state, journeyById), null);
  assert.equal(activeEra(doc.eras, AUTO, state, journeyById), 'paul');
  assert.equal(activeEra(doc.eras, AUTO, { yearRange: null }, journeyById), null);
});
