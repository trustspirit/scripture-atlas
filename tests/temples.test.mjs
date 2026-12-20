// F4 data/temples.json: the dedicated temples, from the official temple list — those in operation (no
// `status` field) and those closed for renovation (`status: "renovation"`). The live check of
// every page URL is scripts/check-temple-urls.mjs; its result is cached in tests/fixtures/temple-urls.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from './helpers.mjs';
import { isPhoto, isChurchPhoto } from '../js/core/validate.js';
import { photoHash } from '../scripts/lib/core-data.mjs';
import { dedicatorId } from '../js/core/temples.js';
import { peopleIndex } from '../js/core/people.js';

const doc = JSON.parse(readFileSync(new URL('../data/temples.json', import.meta.url), 'utf8'));
const urls = JSON.parse(readFileSync(new URL('./fixtures/temple-urls.json', import.meta.url), 'utf8'));
const { temples } = doc;

test('temples: document shape and count', () => {
  assert.equal(typeof doc.about, 'string');
  assert.match(doc.asOf, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(temples.length >= 200, `count ${temples.length}`);
});

test('temples: status is absent (operating) or "renovation"; the six temples closed for renovation', () => {
  for (const t of temples) assert.ok(t.status === undefined || t.status === 'renovation', `${t.id} status ${t.status}`);
  assert.deepEqual(temples.filter(t => t.status === 'renovation').map(t => t.id).sort(),
    ['kona-hawaii', 'manhattan-new-york', 'orlando-florida', 'provo-utah-rock-canyon', 'salt-lake', 'stockholm-sweden']);
  assert.equal(temples.filter(t => !t.status).length, 226);
});

test('temples: every entry has names, a coordinate, a dedication and its official page', () => {
  for (const t of temples) {
    assert.match(t.id, /^[a-z0-9-]+$/, t.id);
    assert.match(t.nameKo, /성전$/, `${t.id} nameKo`);
    assert.match(t.nameEn, /Temple$/, `${t.id} nameEn`);
    assert.ok(t.locationKo && t.country, `${t.id} location`);
    const [lng, lat] = t.coord;
    assert.ok(Number.isFinite(lng) && lng >= -180 && lng <= 180, `${t.id} lng`);
    assert.ok(Number.isFinite(lat) && lat >= -90 && lat <= 90, `${t.id} lat`);
    assert.ok(t.coordSource, `${t.id} coordSource`);
    assert.match(t.dedicated.date, /^\d{4}-\d{2}-\d{2}$/, `${t.id} date`);
    assert.equal(t.dedicated.year, Number(t.dedicated.date.slice(0, 4)), `${t.id} year`);
    assert.ok(t.dedicated.date <= doc.asOf, `${t.id} dedicated after asOf`);
    assert.ok(/[가-힣]/.test(t.dedicatedBy.nameKo) && t.dedicatedBy.nameEn, `${t.id} dedicatedBy`);
    assert.match(t.url, /^https:\/\/www\.churchofjesuschrist\.org\/temples\/details\/[a-z0-9.'-]+-temple\?lang=kor$/, `${t.id} url`);
    assert.match(t.sources.dedicatedBy, /^https:\/\//, `${t.id} source`);
    for (const d of t.rededicated || []) {
      assert.match(d, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(d > t.dedicated.date && d <= doc.asOf, `${t.id} rededicated ${d}`);
    }
  }
});

test('temples: ids, names, URLs unique; sorted by dedication date', () => {
  for (const k of ['id', 'nameKo', 'nameEn', 'url']) {
    const v = temples.map(t => t[k]);
    assert.equal(new Set(v).size, v.length, k);
  }
  for (let i = 1; i < temples.length; i++) assert.ok(temples[i].dedicated.date >= temples[i - 1].dedicated.date, temples[i].id);
});

test('temples: one dedicator, one Korean spelling', () => {
  const ko = new Map();
  for (const { dedicatedBy: d } of temples) {
    assert.ok(!ko.has(d.nameEn) || ko.get(d.nameEn) === d.nameKo, `${d.nameEn}: ${ko.get(d.nameEn)} / ${d.nameKo}`);
    ko.set(d.nameEn, d.nameKo);
  }
});

test('temples: a dedicator\'s Korean name keeps every part of the English one (middle initials too: 대니얼 에이치 웰스)', () => {
  for (const { dedicatedBy: d } of temples) {
    assert.equal(d.nameKo.split(/\s+/).length, d.nameEn.split(/\s+/).length, `${d.nameEn}: ${d.nameKo}`);
  }
});

test('temples: the location names a city after the country (and the state in the United States); one spelling per country', () => {
  const countryOf = new Map();
  for (const t of temples) {
    const words = t.locationKo.split(/\s+/);
    assert.ok(words.length >= (t.country === 'United States' ? 3 : 2), `${t.id}: ${t.locationKo}`);
    assert.ok(!countryOf.has(words[0]) || countryOf.get(words[0]) === t.country, `${t.id}: ${t.country} / ${countryOf.get(words[0])}`);
    countryOf.set(words[0], t.country);
  }
});

test('temples: every official page answered 200 at the last check (npm run check:temples)', () => {
  assert.deepEqual(Object.keys(urls).sort(), temples.map(t => t.url).sort());
  for (const [u, s] of Object.entries(urls)) assert.equal(s, 200, u);
});

test('temples: the Salt Lake Temple, closed for renovation since 2019 (review I4); Logan operating as the list says', () => {
  const sl = temples.find(t => t.id === 'salt-lake');
  assert.ok(sl, 'present');
  assert.equal(sl.status, 'renovation');
  assert.deepEqual(sl.dedicated, { date: '1893-04-06', year: 1893 });
  assert.equal(sl.dedicatedBy.nameEn, 'Wilford Woodruff');
  assert.equal(sl.dedicatedBy.nameKo, '윌포드 우드럽');
  assert.equal(sl.url, 'https://www.churchofjesuschrist.org/temples/details/salt-lake-temple?lang=kor');
  assert.ok(Math.abs(sl.coord[0] + 111.892) < 0.01 && Math.abs(sl.coord[1] - 40.7705) < 0.01, 'Temple Square');
  assert.match(sl.sources.renovation, /thechurchnews\.com\/temples\/2026\/11\/23\//);
  assert.equal(temples.find(t => t.id === 'logan-utah').status, undefined);
});

test('journeyTemples: only the temples of the open journey — by its last year, near its stops', async () => {
  const { journeyTemples } = await import('../js/core/temples.js');
  const doc = { temples: [
    { id: 'salt-lake', coord: [-111.891, 40.770], dedicated: { year: 1893 } },
    { id: 'logan', coord: [-111.828, 41.735], dedicated: { year: 1884 } },
    { id: 'rome', coord: [12.53, 41.97], dedicated: { year: 2019 } },
  ] };
  const pioneers = { year: [1846, 1847], coords: [[-91.38, 40.55], [-111.89, 40.76]] };
  assert.deepEqual(journeyTemples(doc, pioneers), []); // Salt Lake 1893 is after the trek
  const later = { year: [1880, 1900], coords: [[-111.89, 40.76]] };
  assert.deepEqual(journeyTemples(doc, later).map(t => t.id), ['salt-lake']); // Logan is ~107 km from the stop
  const paul = { year: [57, 61], coords: [[12.48, 41.89]] };
  assert.deepEqual(journeyTemples(doc, paul), []); // Rome's temple is from 2019
  assert.deepEqual(journeyTemples(doc, paul, 'rome').map(t => t.id), ['rome']); // its open card keeps it drawn
  assert.deepEqual(journeyTemples(doc, { year: 2000, coords: [] }), []);
});

test('temples: coordinates checked against a second source (OpenStreetMap or Wikidata) wherever one has the temple', () => {
  // five temples (Belo Horizonte, Phnom Penh, San Luis Potosí, Wichita, Pago Pago) are in neither yet: Church News alone
  assert.ok(temples.filter(t => t.sources.coord).length >= 225);
  for (const t of temples) {
    assert.ok(['churchnews', 'osm', 'wikidata'].includes(t.coordSource), `${t.id} coordSource ${t.coordSource}`);
    if (t.coordSource !== 'churchnews') assert.ok(t.sources.coord, `${t.id}: a coordinate moved off Church News says where from`);
    // coordCheck: what in the second source the coordinate was compared with (building outline, point, site)
    assert.equal(t.coordCheck !== undefined, t.sources.coord !== undefined, `${t.id} coordCheck with sources.coord`);
    if (t.sources.coord !== undefined) assert.ok(['building', 'point', 'site'].includes(t.coordCheck) && (!/wikidata/.test(t.sources.coord) || t.coordCheck === 'point'), `${t.id} coordCheck ${t.coordCheck}`);
    if (t.sources.coord !== undefined) assert.match(t.sources.coord, /^https:\/\/(www\.openstreetmap\.org\/(node|way|relation)|www\.wikidata\.org\/wiki)\/\w+$/, `${t.id} sources.coord`);
  }
});

test('places: a templeId names a temple of data/temples.json; a temple-place sits on its temple', () => {
  const ds = loadAllFromDisk(fileURLToPath(new URL('..', import.meta.url)));
  const byId = new Map(temples.map(t => [t.id, t]));
  const withId = ds.places.filter(p => p.templeId !== undefined);
  assert.ok(withId.length > 0);
  for (const p of withId) {
    const t = byId.get(p.templeId);
    assert.ok(t, `${p.id}: no temple ${p.templeId}`);
    if (p.kind === 'temple') assert.deepEqual(p.coord, t.coord, `${p.id} coord`);
  }
  // every mapped temple-place is one of today's temples (the layer leaves it out: core/temples.js templeStandIns)
  // (a temple of old, Task 66, is a temple of no list: its own `years` instead)
  for (const p of ds.places.filter(p => p.kind === 'temple' && p.coord)) assert.ok(p.templeId || Array.isArray(p.years), `${p.id} templeId`);
  const ids = withId.map(p => p.templeId);
  assert.equal(new Set(ids).size, ids.length, 'one place per temple');
});

test('temples: a photo of the building, from Commons (as a place photo, with its storage hash) or else the Church\'s own', () => {
  // data/temples.json is fetched whole (not through data/core.json, which adds the hash to place photos), so
  // the hash commonsDirectThumb needs is written into the file and kept true to the name here. Where Commons
  // has no photo verified to show the temple, the one on the temple's own page (owner ruling 12-18).
  for (const t of temples) {
    if (t.photos === undefined) continue;
    assert.ok(Array.isArray(t.photos) && t.photos.length === 1, `${t.id} photos`);
    const [ph] = t.photos;
    assert.equal(ph.caption, t.nameKo, `${t.id} caption`);
    if (ph.source === 'church') {
      assert.ok(isChurchPhoto(ph), `${t.id} church photo`);
      assert.equal(ph.page, t.url, `${t.id}: credited to its own page`);
    } else {
      assert.ok(isPhoto(ph), `${t.id} photo`);
      assert.equal(ph.hash, photoHash(ph.file), `${t.id} hash`);
    }
  }
  assert.ok(temples.filter(t => t.photos && !t.photos[0].source).length >= 150, 'most from Commons');
});

// the dedicator opens the person view when data/people.json has the same person: both names must agree, so a
// namesake or a respelling never links the wrong person
const peopleIdx = peopleIndex(JSON.parse(readFileSync(new URL('../data/people.json', import.meta.url), 'utf8')));
test('dedicatorId: the person both of whose names match, else null', () => {
  const byName = (en) => temples.find(t => t.dedicatedBy && t.dedicatedBy.nameEn === en);
  assert.equal(dedicatorId(byName('Gordon B. Hinckley'), peopleIdx), 'gordon-b-hinckley');
  assert.equal(dedicatorId(byName('Wilford Woodruff'), peopleIdx), 'wilford-woodruff');
  assert.equal(dedicatorId(byName('Dieter F. Uchtdorf'), peopleIdx), null);
  assert.equal(dedicatorId({ dedicatedBy: { nameEn: 'Gordon B. Hinckley', nameKo: '고든 힝클리' } }, peopleIdx), null);
  assert.equal(dedicatorId({}, peopleIdx), null);
  assert.equal(dedicatorId(byName('Gordon B. Hinckley'), null), null);
  // on disk: 139 of the temples are dedicated by someone in the people data
  assert.equal(temples.filter(t => dedicatorId(t, peopleIdx)).length, 139);
});
