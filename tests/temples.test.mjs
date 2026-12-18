// F4 data/temples.json: the dedicated temples, from the official temple list — those in operation (no
// `status` field) and those closed for renovation (`status: "renovation"`). The live check of
// every page URL is scripts/check-temple-urls.mjs; its result is cached in tests/fixtures/temple-urls.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadAllFromDisk } from './helpers.mjs';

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

test('temples: coordinates checked against a second source (OpenStreetMap or Wikidata) wherever one has the temple', () => {
  // five temples (Belo Horizonte, Phnom Penh, San Luis Potosí, Wichita, Pago Pago) are in neither yet: Church News alone
  assert.ok(temples.filter(t => t.sources.coord).length >= 225);
  for (const t of temples) {
    assert.ok(['churchnews', 'osm', 'wikidata'].includes(t.coordSource), `${t.id} coordSource ${t.coordSource}`);
    if (t.coordSource !== 'churchnews') assert.ok(t.sources.coord, `${t.id}: a coordinate moved off Church News says where from`);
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
  for (const p of ds.places.filter(p => p.kind === 'temple' && p.coord)) assert.ok(p.templeId, `${p.id} templeId`);
  const ids = withId.map(p => p.templeId);
  assert.equal(new Set(ids).size, ids.length, 'one place per temple');
});
