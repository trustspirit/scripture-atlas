import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../js/core/validate.js';

const src = [{ label: 's', url: 'https://example.com' }];
const place = (o = {}) => ({
  id: 'p1', nameKo: '가', nameEn: 'A', kind: 'city', coord: [35, 31], certainty: 'known',
  summary: '', background: '', photos: [], links: [], sources: src, ...o,
});
const event = (o = {}) => ({
  id: 'e1', placeId: 'p1', collection: 'nt', year: [-5, -5], title: 't', text: '', refs: ['Luke 2'], sources: src, ...o,
});
const ds = (o = {}) => ({
  collections: [{ id: 'nt', nameKo: '신약', color: '#1F5FBF' }],
  places: [place()], events: [event()], journeys: [], hymns: [], saints: [], ...o,
});
const has = (errs, s) => errs.some(e => e.includes(s));

test('valid dataset passes', () => assert.deepEqual(validate(ds()), []));

test('duplicate id', () => {
  const errs = validate(ds({ places: [place(), place()] }));
  assert.ok(has(errs, 'duplicate id: p1'));
});

test('event unknown place', () => {
  const errs = validate(ds({ events: [event({ placeId: 'x' })] }));
  assert.ok(has(errs, 'unknown place: x in event e1'));
});

test('coord out of range', () => {
  assert.ok(validate(ds({ places: [place({ coord: [200, 10] })] })).length > 0);
  assert.ok(validate(ds({ places: [place({ coord: [10, 95] })] })).length > 0);
});

test('unknown certainty with coord', () => {
  assert.ok(validate(ds({ places: [place({ certainty: 'unknown' })] })).length > 0);
  assert.deepEqual(validate(ds({ places: [place({ certainty: 'unknown', coord: null })] })), []);
});

test('no sources', () => {
  const errs = validate(ds({ places: [place({ sources: [] })] }));
  assert.ok(has(errs, 'no sources: p1'));
});

test('year zero', () => {
  assert.ok(validate(ds({ events: [event({ year: [0, 1] })] })).length > 0);
});

test('a place listed on its own names an event or journey collection that exists (final review M9)', () => {
  assert.deepEqual(validate(ds({ places: [place({ collection: 'nt' })] })), []);
  assert.ok(validate(ds({ places: [place({ collection: 'ot' })] })).includes('invalid place collection: p1')); // not in this dataset
  assert.ok(validate(ds({ places: [place({ collection: 'hymns' })] })).includes('invalid place collection: p1'));
});

test('legApproximate is true on a stop that has a next stop', () => {
  const j = (stops) => ({ id: 'j1', collection: 'nt', title: 't', year: [30, 31], summary: '', certainty: 'known', stops, sources: src });
  assert.deepEqual(validate(ds({ journeys: [j([{ placeId: 'p1', note: '', legApproximate: true }, { placeId: 'p1', note: '' }])] })), []);
  assert.ok(validate(ds({ journeys: [j([{ placeId: 'p1', note: '', legApproximate: 'yes' }, { placeId: 'p1', note: '' }])] })).includes('invalid legApproximate: j1#0'));
  assert.ok(validate(ds({ journeys: [j([{ placeId: 'p1', note: '' }, { placeId: 'p1', note: '', legApproximate: true }])] })).includes('invalid legApproximate: j1#1'));
});

test('unknown collection', () => {
  assert.ok(validate(ds({ events: [event({ collection: 'zzz' })] })).length > 0);
});

test('journey stop place integrity', () => {
  const j = { id: 'j1', collection: 'nt', title: 't', year: [30, 31], summary: '', certainty: 'known', stops: [{ placeId: 'nope', note: '' }], sources: src };
  assert.ok(has(validate(ds({ journeys: [j] })), 'unknown place: nope in journey j1'));
});

test('hymn place integrity', () => {
  const h = { id: 'h1', titleKo: '', titleEn: '', numbers: {}, author: '', places: [{ placeId: 'nope', kind: 'written', note: '' }], story: '', sources: src };
  assert.ok(has(validate(ds({ hymns: [h] })), 'unknown place: nope in hymn h1'));
});

test('saints place integrity', () => {
  const c = { id: 'saints-1-01', volume: 1, chapter: 1, titleKo: '', year: [1805, 1805], placeIds: ['nope'], summary: '', url: 'https://x', sources: src };
  assert.ok(has(validate(ds({ saints: [c] })), 'unknown place: nope in saints saints-1-01'));
});

test('null coord requires unknown certainty', () => {
  const errs = validate(ds({ places: [place({ coord: null, certainty: 'known' })] }));
  assert.ok(has(errs, 'null coord requires unknown certainty: p1'));
});

test('undated events and journeys (year null) are valid; a missing or malformed year is not', () => {
  assert.deepEqual(validate(ds({ events: [event({ year: null })] })), []);
  const j = { id: 'j1', collection: 'nt', title: 't', year: null, summary: '', certainty: 'known', stops: [{ placeId: 'p1', note: '' }], sources: src };
  assert.deepEqual(validate(ds({ journeys: [j] })), []);
  assert.ok(has(validate(ds({ journeys: [{ ...j, year: undefined }] })), 'invalid year in journey j1'));
  assert.ok(has(validate(ds({ journeys: [{ ...j, year: [5] }] })), 'invalid year in journey j1'));
});

test('year start after end', () => {
  assert.ok(has(validate(ds({ events: [event({ year: [30, 10] })] })), 'year start after end in event e1'));
});

test('does not throw on malformed input', () => {
  const bad = ds({
    places: [null, place({ sources: undefined })],
    events: [null, event({ year: undefined })],
    journeys: [null, { id: 'j', collection: 'nt', stops: [null, { placeId: 'p1' }] }],
    hymns: [{ id: 'h', places: [null] }],
    saints: [{ id: 's' }],
  });
  let errs;
  assert.doesNotThrow(() => { errs = validate(bad); });
  assert.ok(errs.length > 0);
  assert.doesNotThrow(() => validate({}));
  assert.doesNotThrow(() => validate(null));
});

test('invalid certainty enums', () => {
  assert.ok(has(validate(ds({ places: [place({ certainty: 'certain' })] })), 'invalid certainty: certain in place p1'));
  const j = { id: 'j1', collection: 'nt', title: 't', year: [30, 31], summary: '', certainty: 'sure', stops: [{ placeId: 'p1', note: '', certainty: 'maybe' }], sources: src };
  const errs = validate(ds({ journeys: [j] }));
  assert.ok(has(errs, 'invalid certainty: sure in journey j1'));
  assert.ok(has(errs, 'invalid certainty: maybe in stop 0 of journey j1'));
});

test('hymn url must be https on churchofjesuschrist.org', () => {
  const h = (url) => ({ id: 'h1', titleKo: '', titleEn: '', numbers: {}, author: '', url, places: [], story: '', sources: src });
  const bad = (url) => has(validate(ds({ hymns: [h(url)] })), 'invalid url in hymn h1');
  assert.ok(!bad('https://www.churchofjesuschrist.org/study/manual/hymns/come-come-ye-saints?lang=kor'));
  assert.ok(!bad(undefined));
  assert.ok(bad('http://www.churchofjesuschrist.org/study/manual/hymns/x'));
  assert.ok(bad('https://churchofjesuschrist.org.evil.example/x'));
  assert.ok(bad('https://en.wikipedia.org/wiki/Hymn'));
  assert.ok(bad('not a url'));
});

test('hymn videos: official channels only', () => {
  const h = (videos) => ({ id: 'h1', titleKo: '', titleEn: '', numbers: {}, author: '', places: [], story: '', sources: src, videos });
  const ok = [{ youtubeId: 'gxjQeqbzVq4', title: 'Gethsemane', channel: 'General Conference of The Church of Jesus Christ' }];
  assert.ok(!has(validate(ds({ hymns: [h(ok)] })), 'invalid video: h1#0'));
  assert.ok(has(validate(ds({ hymns: [h([{ ...ok[0], channel: 'Some Re-uploader' }])] })), 'invalid video: h1#0'));
});

test('invalid hymn kind', () => {
  const h = { id: 'h1', titleKo: '', titleEn: '', numbers: {}, author: '', places: [{ placeId: 'p1', kind: 'sung', note: '' }], story: '', sources: src };
  assert.ok(has(validate(ds({ hymns: [h] })), 'invalid kind: sung in hymn h1'));
  const ok = { ...h, places: ['written', 'setting', 'history'].map(kind => ({ placeId: 'p1', kind, note: '', year: [1846, 1846] })) };
  assert.ok(!validate(ds({ hymns: [ok] })).some(e => e.includes('hymn h1')));
});

test('journey stop eventId must exist', () => {
  const mk = eventId => ({ id: 'j1', collection: 'nt', title: 't', year: [30, 31], summary: '', certainty: 'known', stops: [{ placeId: 'p1', eventId, note: '' }], sources: src });
  assert.ok(has(validate(ds({ journeys: [mk('nope')] })), 'unknown event: nope in journey j1'));
  assert.deepEqual(validate(ds({ journeys: [mk('e1')] })), []);
});

test('valid modern passes', () => {
  const modern = { nameKo: '크파르 카나', nameEn: 'Kafr Kanna', country: '이스라엘', note: '추정' };
  assert.deepEqual(validate(ds({ places: [place({ modern })] })), []);
  assert.deepEqual(validate(ds({ places: [place({ modern: { nameKo: 'a', country: 'b' } })] })), []);
});

test('invalid modern', () => {
  const bad = [
    'x', [], { country: '이스라엘' }, { nameKo: '', country: 'x' }, { nameKo: 'a' },
    { nameKo: 'a', country: 'b', nameEn: 3 }, { nameKo: 'a', country: 'b', note: 3 },
  ];
  for (const modern of bad) {
    assert.ok(has(validate(ds({ places: [place({ modern })] })), 'invalid modern: p1'), JSON.stringify(modern));
  }
});

test('modern on unknown place', () => {
  const p = place({ certainty: 'unknown', coord: null, modern: { nameKo: 'a', country: 'b' } });
  assert.ok(has(validate(ds({ places: [p] })), 'modern on unknown place: p1'));
});

test('journey stop via and mode', () => {
  const j = (stop) => ({ id: 'j1', collection: 'nt', title: 't', year: [30, 31], certainty: 'known', summary: '',
    stops: [{ placeId: 'p1', note: '', ...stop }, { placeId: 'p1', note: '' }], sources: src });
  assert.deepEqual(validate(ds({ journeys: [j({ via: [[35, 31], [35.5, 31.2]], mode: 'sea' })] })), []);
  assert.deepEqual(validate(ds({ journeys: [j({ mode: 'river' })] })), []);
  assert.ok(has(validate(ds({ journeys: [j({ via: [[35, 31], [200, 31]] })] })), 'invalid via: j1#0'));
  assert.ok(has(validate(ds({ journeys: [j({ via: [[35]] })] })), 'invalid via: j1#0'));
  assert.ok(has(validate(ds({ journeys: [j({ via: 'x' })] })), 'invalid via: j1#0'));
  assert.ok(has(validate(ds({ journeys: [j({ via: [[35, 95]] })] })), 'invalid via: j1#0'));
  assert.ok(has(validate(ds({ journeys: [j({ mode: 'plane' })] })), 'invalid mode: j1#0'));
  assert.deepEqual(validate(ds({ journeys: [j({ mode: 'air', vehicle: 'plane' })] })), []);
});

test('journey stop vehicle: allowed values, one per mode run, fitting its mode (Task 61)', () => {
  const j = (stop, last = {}) => ({ id: 'j1', collection: 'nt', title: 't', year: [30, 31], certainty: 'known', summary: '',
    stops: [{ placeId: 'p1', note: '', ...stop }, { placeId: 'p1', note: '', ...last }], sources: src });
  const ok = (stop, last) => assert.deepEqual(validate(ds({ journeys: [j(stop, last)] })), [], JSON.stringify(stop));
  const bad = (stop, why, last) => assert.ok(has(validate(ds({ journeys: [j(stop, last)] })), `invalid vehicle: j1#${last ? 1 : 0} (${why})`), JSON.stringify(stop));
  ok({ vehicle: 'train' });
  ok({ mode: 'land', vehicle: 'foot' });
  ok({ mode: 'sea', vehicle: 'steamboat' });
  ok({ mode: 'river', vehicle: 'ship' });
  ok({ mode: 'air', vehicle: 'plane' });
  ok({ mode: 'sea', vehicle: 'unknown' });
  ok({ via: [[35, 31], [36, 31]], modes: ['land', 'river', 'land'], vehicle: ['wagon', 'steamboat', 'stagecoach'] });
  ok({}, { via: [[35, 31]], mode: 'sea', vehicle: 'ship' }); // the last stop's open leg
  bad({ vehicle: 'bicycle' }, 'unknown value');
  bad({ vehicle: [] }, 'unknown value');
  bad({ mode: 'sea', vehicle: 'train' }, 'train on a sea span');
  bad({ mode: 'land', vehicle: 'steamboat' }, 'steamboat on a land span');
  bad({ vehicle: 'plane' }, 'plane on a land span');
  bad({ mode: 'air', vehicle: 'car' }, 'car on a air span');
  bad({ via: [[35, 31]], modes: ['land', 'sea'], vehicle: ['foot'] }, '1 values for 2 mode runs');
  bad({ vehicle: ['foot'] }, 'a single value is written as a string');
  bad({ via: [[35, 31]], modes: ['land', 'sea'], vehicle: ['ship', 'foot'] }, 'ship on a land span');
  bad({}, 'no leg', { vehicle: 'foot' });
});

test('journey stop modes per span', () => {
  const j = (stop, last = {}) => ({ id: 'j1', collection: 'nt', title: 't', year: [30, 31], certainty: 'known', summary: '',
    stops: [{ placeId: 'p1', note: '', ...stop }, { placeId: 'p1', note: '', ...last }], sources: src });
  assert.deepEqual(validate(ds({ journeys: [j({ via: [[35, 31]], modes: ['sea', 'land'] })] })), []);
  assert.deepEqual(validate(ds({ journeys: [j({ modes: ['river'] })] })), []);
  // the last stop's open leg has one span per via point
  assert.deepEqual(validate(ds({ journeys: [j({}, { via: [[35, 31], [36, 31]], modes: ['land', 'sea'] })] })), []);
  assert.ok(has(validate(ds({ journeys: [j({ via: [[35, 31]], modes: ['sea'] })] })), 'invalid modes: j1#0'));
  assert.ok(has(validate(ds({ journeys: [j({ modes: ['sea', 'boat'] })] })), 'invalid modes: j1#0'));
  assert.ok(has(validate(ds({ journeys: [j({ modes: 'sea' })] })), 'invalid modes: j1#0'));
  assert.ok(has(validate(ds({ journeys: [j({}, { modes: ['sea'] })] })), 'invalid modes: j1#1'));
  assert.deepEqual(validate(ds({ journeys: [j({ legNote: '네압볼리에 상륙 (행 16:11)' })] })), []);
  assert.ok(has(validate(ds({ journeys: [j({ legNote: 3 })] })), 'invalid legNote: j1#0'));
});

test('journey view and schematic leg fields are checked', () => {
  const ds = {
    collections: [{ id: 'bom' }],
    places: [{ id: 'a', coord: null, certainty: 'unknown', sources: [{}] }],
    events: [], hymns: [], saints: [],
    journeys: [{
      id: 'j', collection: 'bom', year: [-100, -90], certainty: 'unknown', view: 'globe', refs: '교성 118', sources: [{}],
      stops: [{ placeId: 'a', duration: 8, legQuote: '', legRef: 'x', legDisputed: 'yes', refs: 'x' }, { placeId: 'a' }],
    }],
  };
  const errs = validate(ds);
  for (const e of ['invalid view: globe in journey j', 'invalid duration: j#0', 'invalid legQuote: j#0', 'invalid legDisputed: j#0', 'invalid refs: j#0', 'invalid refs: journey j']) {
    assert.ok(errs.includes(e), `missing ${e}: ${JSON.stringify(errs)}`);
  }
  assert.ok(!errs.includes('invalid legRef: j#0'));
});

test('videos on places, events and journeys are checked', () => {
  const ok = { youtubeId: 'YijgnaGk2Us', title: 'Luke 2 | The Nativity | The Bible', channel: 'The Church of Jesus Christ of Latter-day Saints', start: 30 };
  assert.deepEqual(validate(ds({ places: [place({ videos: [ok] })], events: [event({ videos: [{ ...ok, start: undefined }] })] })), []);
  const bad = [
    { ...ok, youtubeId: 'short' }, { ...ok, youtubeId: 'YijgnaGk2Us&x' }, { ...ok, title: '' }, { ...ok, channel: ' ' },
    { ...ok, start: -1 }, { ...ok, start: 1.5 }, { ...ok, start: '30' }, null,
    { ...ok, channel: 'Some Re-uploader' },
  ];
  for (const v of bad) {
    assert.ok(has(validate(ds({ places: [place({ videos: [ok, v] })] })), 'invalid video: p1#1'), JSON.stringify(v));
  }
  assert.ok(has(validate(ds({ events: [event({ videos: [bad[0]] })] })), 'invalid video: e1#0'));
  assert.ok(has(validate(ds({ places: [place({ videos: 'x' })] })), 'invalid videos: p1'));
  const j = { id: 'j1', collection: 'nt', title: 't', year: [30, 31], summary: '', certainty: 'known', stops: [{ placeId: 'p1', note: '' }], sources: src };
  assert.deepEqual(validate(ds({ journeys: [{ ...j, videos: [ok] }] })), []);
  assert.ok(has(validate(ds({ journeys: [{ ...j, videos: [bad[2]] }] })), 'invalid video: j1#0'));
});

test('related links need "<publisher> · <title>" labels matching their host', () => {
  const okLinks = [
    { label: '교회 · 와서 나를 따르라: 누가복음 1~2장', url: 'https://www.churchofjesuschrist.org/study/manual/x?lang=kor' },
    { label: 'BYU · RSC: Bethlehem', url: 'https://rsc.byu.edu/x' },
    { label: 'Scripture Central · KnoWhy #1', url: 'https://scripturecentral.org/knowhy/x' },
  ];
  assert.deepEqual(validate(ds({ places: [place({ links: okLinks })] })), []);
  const bad = [
    { label: '와서 나를 따르라', url: 'https://www.churchofjesuschrist.org/x' },  // no prefix
    { label: 'BYU · x', url: 'https://www.churchofjesuschrist.org/x' },          // church host, wrong publisher
    { label: '교회 · x', url: 'https://rsc.byu.edu/x' },                          // byu host, wrong publisher
    { label: '교회 · x', url: 'https://scripturecentral.org/x' },                 // not the Church
    { label: '교회 · x', url: 'ftp://x' },
    { label: '교회 · x' },
  ];
  for (const l of bad) {
    assert.ok(has(validate(ds({ places: [place({ links: [l] })] })), 'invalid link: p1#0'), JSON.stringify(l));
  }
  const j = { id: 'j1', collection: 'nt', title: 't', year: [30, 31], summary: '', certainty: 'known', stops: [{ placeId: 'p1', note: '' }], sources: src };
  assert.deepEqual(validate(ds({ journeys: [{ ...j, links: okLinks }] })), []);
  assert.ok(has(validate(ds({ journeys: [{ ...j, links: [bad[0]] }] })), 'invalid link: j1#0'));
});

test('source urls must be https', () => {
  const errs = validate(ds({ places: [place({ sources: [{ label: 's', url: 'http://example.com' }] })] }));
  assert.ok(has(errs, 'source url must be https: p1'));
});

test('place kind and temple badge', () => {
  assert.ok(has(validate(ds({ places: [place({ kind: undefined })] })), 'invalid kind: undefined in place p1'));
  assert.ok(has(validate(ds({ places: [place({ kind: 'castle' })] })), 'invalid kind: castle in place p1'));
  for (const kind of ['city', 'mountain', 'river', 'sea', 'region', 'temple', 'site']) assert.deepEqual(validate(ds({ places: [place({ kind })] })), []);
  // Task 66: a mapped place carries `temple` only with its temple of today; an unmapped one (the schematic) may
  assert.ok(has(validate(ds({ places: [place({ temple: true })] })), 'temple badge without templeId: p1'));
  const off = place({ temple: true, coord: null, certainty: 'unknown' });
  delete off.modern;
  assert.deepEqual(validate(ds({ places: [off] })), []);
  assert.ok(has(validate(ds({ places: [place({ temple: 'yes' })] })), 'invalid temple: p1'));
  assert.ok(has(validate(ds({ places: [place({ temple: false })] })), 'invalid temple: p1'));
  assert.ok(has(validate(ds({ places: [place({ kind: 'temple', temple: true })] })), 'temple badge on a temple: p1'));
  // templeId: on a badge (a city) or on a temple-place; nowhere else, never empty
  assert.deepEqual(validate(ds({ places: [place({ temple: true, templeId: 't' })] })), []);
  assert.deepEqual(validate(ds({ places: [place({ kind: 'temple', templeId: 't' })] })), []);
  assert.ok(has(validate(ds({ places: [place({ templeId: 't' })] })), 'invalid templeId: p1'));
  assert.ok(has(validate(ds({ places: [place({ kind: 'temple', templeId: '' })] })), 'invalid templeId: p1'));
});

test('a temple of old: years, collection, yearsNote, site (Task 66)', () => {
  const site = place({ id: 'p2' });
  const old = (o) => place({ kind: 'temple', collection: 'nt', years: [-17, 70], yearsNote: '성경 연대표', site: 'p2', ...o });
  const dsOf = (p) => ds({ places: [p, site], collections: [{ id: 'nt' }, { id: 'ot' }, { id: 'history' }] });
  assert.deepEqual(validate(dsOf(old())), []);
  assert.deepEqual(validate(dsOf(old({ years: [1836, null], collection: 'history', yearsCirca: true }))), []);
  for (const years of [[70, -17], [-17], [0, 70], ['-17', 70], [-17, 70.5]]) assert.ok(has(validate(dsOf(old({ years }))), 'invalid years: p1'), JSON.stringify(years));
  assert.ok(has(validate(dsOf(old({ kind: 'city' }))), 'years only on a temple of old: p1'));
  assert.ok(has(validate(dsOf(old({ templeId: 't' }))), 'years only on a temple of old: p1'));
  assert.ok(has(validate(dsOf(old({ collection: undefined }))), 'temple of old needs its collection: p1'));
  assert.ok(has(validate(dsOf(old({ yearsNote: undefined }))), 'temple of old needs yearsNote: p1'));
  assert.ok(has(validate(dsOf(old({ yearsCirca: 'yes' }))), 'invalid yearsCirca: p1'));
  assert.ok(has(validate(dsOf(old({ site: 'nowhere' }))), 'invalid site: p1'));
  assert.ok(has(validate(dsOf(place({ site: 'p2' }))), 'invalid site: p1'));
  assert.ok(has(validate(dsOf(place({ yearsNote: 'x' }))), 'yearsNote without years: p1'));
});

test('place minzoom: a positive zoom, only on mapped places', () => {
  for (const minzoom of [13, 12.5]) assert.deepEqual(validate(ds({ places: [place({ minzoom })] })), []);
  for (const minzoom of [0, -1, 23, '13', null]) assert.ok(has(validate(ds({ places: [place({ minzoom })] })), 'invalid minzoom: p1'), String(minzoom));
  const unmapped = place({ coord: null, certainty: 'unknown', minzoom: 13 });
  delete unmapped.modern;
  assert.ok(has(validate(ds({ places: [unmapped] })), 'minzoom on unmapped place: p1'));
});

test('place seeAlso: other known places, never itself', () => {
  const p2 = place({ id: 'p2', seeAlso: ['p1'] });
  assert.deepEqual(validate(ds({ places: [place({ seeAlso: ['p2'] }), p2] })), []);
  assert.ok(has(validate(ds({ places: [place({ seeAlso: ['nope'] })] })), 'unknown place: nope in seeAlso of p1'));
  assert.ok(has(validate(ds({ places: [place({ seeAlso: ['p1'] })] })), 'invalid seeAlso: p1'));
  assert.ok(has(validate(ds({ places: [place({ seeAlso: 'p2' })] })), 'invalid seeAlso: p1'));
});

test('place photos: Commons file, author, free license, caption; none on unmapped places', () => {
  const ph = (o = {}) => ({ file: 'Tyre ruins.jpg', author: 'A', license: 'CC BY-SA 4.0', caption: '두로', ...o });
  for (const file of ['Jerusalem: Old City.jpg', 'Tel Dan/Gate.JPG']) {
    assert.deepEqual(validate(ds({ places: [place({ photos: [ph({ file })] })] })), [], file);
  }
  for (const license of ['CC BY-SA 4.0', 'CC BY 2.0', 'CC0', 'Public domain', 'CC BY-SA 3.0 de']) {
    assert.deepEqual(validate(ds({ places: [place({ photos: [ph({ license })] })] })), [], license);
  }
  for (const bad of [{ license: 'CC BY-NC 2.0' }, { license: 'CC BY-ND 4.0' }, { license: '' }, { author: '' },
    { caption: '' }, { file: 'File:Tyre.jpg' }, { file: 'Tyre.svg' },
    { file: 'Tyre#1.jpg' }, { file: 'Tyre|x.jpg' }, { file: 'Tyre[1].jpg' }]) {
    assert.ok(has(validate(ds({ places: [place({ photos: [ph(bad)] })] })), 'invalid photo: p1#0'), JSON.stringify(bad));
  }
  const unmapped = place({ certainty: 'unknown', coord: null, photos: [ph()] });
  assert.ok(has(validate(ds({ places: [unmapped] })), 'photo on unmapped place: p1'));
});

test('place photos beyond Commons: a Church historic-site photo, or a Flickr photo under a free license', () => {
  const church = (o = {}) => ({ source: 'church', url: 'https://www.churchofjesuschrist.org/imgs/9343db612fc2e9e688b55cdb4ee4345c627910b6/full/800%2C/0/default',
    page: 'https://www.churchofjesuschrist.org/learn/historic-sites/wyoming/rock-creek-hollow-mormon-trail-site?lang=eng', caption: '록 크리크 할로', ...o });
  const flickr = (o = {}) => ({ source: 'flickr', url: 'https://live.staticflickr.com/918/42658842485_a6cfe25e33_b.jpg',
    page: 'https://www.flickr.com/photos/texasbackroads/42658842485/', author: 'Nicolas Henderson', license: 'CC BY 2.0', caption: '피싱 강', ...o });
  for (const ph of [church(), church({ page: 'https://www.churchofjesuschrist.org/temples/details/apia-samoa-temple?lang=kor' }),
    flickr(), flickr({ license: 'CC BY-SA 2.0' }), flickr({ license: 'Public domain' }), flickr({ license: 'CC0' })]) {
    assert.deepEqual(validate(ds({ places: [place({ photos: [ph] })] })), [], JSON.stringify(ph));
  }
  for (const bad of [church({ page: 'https://example.org/x' }), church({ url: 'https://example.org/a.jpg' }), church({ caption: '' }),
    flickr({ license: 'CC BY-NC 2.0' }), flickr({ license: 'CC BY-ND 2.0' }), flickr({ license: 'All rights reserved' }),
    flickr({ author: '' }), flickr({ url: 'https://example.org/a.jpg' }), flickr({ url: 'https://live.staticflickr.com/918/42658842485_a6cfe25e33_o.jpg' }),
    flickr({ page: 'https://www.flickr.com/photos/texasbackroads/' }), flickr({ source: 'other' })]) {
    assert.ok(has(validate(ds({ places: [place({ photos: [bad] })] })), 'invalid photo: p1#0'), JSON.stringify(bad));
  }
});

// ---- Task 17: journey dates, duration, orderApproximate, alternates ----
const journey = (o = {}) => ({
  id: 'j1', collection: 'nt', title: 't', year: [1846, 1847], summary: '', certainty: 'known',
  stops: [{ placeId: 'p1' }], sources: src, ...o,
});
const jErrs = (o) => validate(ds({ journeys: [journey(o)] }));

test('journey dates: whole or month-only, ordered, within the years', () => {
  assert.deepEqual(jErrs({ dates: ['1846-02', '1847-07-24'] }), []);
  for (const dates of [['1846-02'], ['1847-07-24', '1846-02-01'], ['1845-12-01', '1846-01-01'], ['1846-2-1', '1847-01-01'], '1846']) {
    assert.ok(has(jErrs({ dates }), 'invalid dates: journey j1'), JSON.stringify(dates));
  }
});

test('journey duration must be text', () => {
  assert.deepEqual(jErrs({ duration: '약 6개월' }), []);
  assert.ok(has(jErrs({ duration: 6 }), 'invalid duration'));
  assert.ok(has(jErrs({ duration: ' ' }), 'invalid duration'));
});

test('distance is stated text or null', () => {
  assert.deepEqual(jErrs({ distance: '약 3,200km' }), []);
  assert.deepEqual(jErrs({ distance: null }), []);
  for (const distance of [3200, '', ' ']) assert.ok(has(jErrs({ distance }), 'invalid distance'), String(distance));
});

test('orderApproximate is true or absent', () => {
  assert.deepEqual(jErrs({ orderApproximate: true }), []);
  assert.ok(has(jErrs({ orderApproximate: 'yes' }), 'invalid orderApproximate'));
});

test('alternates: name, two coords at least, sources', () => {
  const alt = (o = {}) => ({ nameKo: '북쪽 경로', coords: [[32, 30], [34, 30.6]], note: 'n', sources: src, ...o });
  assert.deepEqual(jErrs({ alternates: [alt()] }), []);
  assert.ok(has(jErrs({ alternates: [] }), 'invalid alternates'));
  assert.ok(has(jErrs({ alternates: [alt({ coords: [[32, 30]] })] }), 'invalid alternate: j1#0'));
  assert.ok(has(jErrs({ alternates: [alt({ coords: [[32, 300], [1, 1]] })] }), 'invalid alternate: j1#0'));
  assert.ok(has(jErrs({ alternates: [alt({ nameKo: '' })] }), 'invalid alternate: j1#0'));
  assert.ok(has(jErrs({ alternates: [alt({ sources: [] })] }), 'no sources: j1#alt0'));
});

test('a place background may not repeat a sentence of its own event (Task 46)', () => {
  const text = '베드로가 이곳에서 예수께서 그리스도이심을 증거했다(마 16:16).';
  const errs = validate(ds({
    places: [place({ background: '분봉왕 빌립이 재건한 도시이다. 베드로가 이곳에서 예수께서 그리스도이심을 증거했다.' })],
    events: [event({ text })],
  }));
  assert.ok(has(errs, 'background repeats an event sentence: p1'));
  assert.deepEqual(validate(ds({ places: [place({ background: '분봉왕 빌립이 재건한 도시이다.' })], events: [event({ text })] })), []);
  // Another place's event is not this card's story.
  assert.deepEqual(validate(ds({
    places: [place({ background: text }), place({ id: 'p2' })],
    events: [event({ placeId: 'p2', text })],
  })), []);
});

// ---------- Task 54: hymns and 「성도들」 chapters attached to their era's events ----------

test('a hymn link names an event at its own place, or an era; never both disagreeing', () => {
  const h = (link) => ({ id: 'h1', titleKo: '', titleEn: '', numbers: { ko: 1 }, places: [{ placeId: 'p1', kind: 'history', ...link }], sources: src });
  const errs = (link) => validate(ds({ hymns: [h(link)] })).filter(e => e.includes('hymn h1'));
  assert.deepEqual(errs({ eventId: 'e1' }), []);
  assert.deepEqual(errs({ era: 'history', year: [1846, 1846] }), []);
  assert.deepEqual(errs({ eventId: 'e1', era: 'nt' }), []);
  // a link with no event carries its own years (the year filter needs them); one with an event takes the event's
  assert.ok(has(errs({ era: 'history' }), 'invalid year in hymn h1 at p1'));
  assert.ok(has(errs({ era: 'history', year: [1900, 1850] }), 'year start after end in hymn h1 at p1'));
  assert.ok(has(errs({ eventId: 'e1', year: [30, 30] }), "hymn h1: a link to event e1 takes the event's years"));
  assert.ok(has(errs({ eventId: 'nope' }), 'unknown event: nope in hymn h1'));
  assert.ok(has(errs({ era: 'hymns', year: [1846, 1846] }), 'invalid era: hymns in hymn h1'));
  assert.ok(has(errs({ eventId: 'e1', era: 'ot' }), 'hymn h1: era ot differs from event e1'));
  const other = validate(ds({ places: [place(), place({ id: 'p2' })], hymns: [{ ...h({ eventId: 'e1' }), places: [{ placeId: 'p2', kind: 'history', eventId: 'e1' }] }] }));
  assert.ok(has(other, 'hymn h1: event e1 is not at p2'));
  assert.deepEqual(errs({ kind: 'inspired', era: 'history', year: [1853, 1853] }), []); // 영감을 받은 곳 (높은 산 언덕 위 → 엔사인피크)
});

test('hymn numbers: Korean, HFHC or English hymnbook, positive integers', () => {
  const h = (numbers) => ({ id: 'h1', titleKo: '', titleEn: '', numbers, places: [], sources: src });
  const bad = (numbers) => has(validate(ds({ hymns: [h(numbers)] })), 'invalid numbers in hymn h1');
  assert.ok(!bad({ ko: 16 }) && !bad({ hfhc: 1009 }) && !bad({ en: 49 }));
  assert.ok(bad({ ko: '16' }) && bad({ jp: 3 }) && bad({ ko: 0 }) && bad([16]));
});

test('a 「성도들」 chapter names only 교회 역사 events that exist (eventIds)', () => {
  const c = (eventIds) => ({ id: 'saints-1-01', volume: 1, chapter: 1, titleKo: '', year: [1805, 1805], placeIds: ['p1'], eventIds, summary: '', url: 'https://x', sources: src });
  const hist = { collections: [{ id: 'nt' }, { id: 'history' }], events: [event(), event({ id: 'e2', collection: 'history', refs: [] })] };
  const errs = (ids) => validate(ds({ ...hist, saints: [c(ids)] })).filter(e => e.includes('saints-1-01') && !e.includes('summary'));
  assert.deepEqual(errs(['e2']), []);
  assert.ok(has(errs(['zz']), 'unknown event: zz in saints saints-1-01'));
  assert.ok(has(errs(['e1']), 'saints saints-1-01: event e1 is not 교회 역사'));
  assert.ok(has(errs('e2'), 'invalid eventIds in saints saints-1-01'));
});

test('「성도들」 and 찬송가 are retired collections (Task 54)', () => {
  for (const id of ['saints', 'hymns']) {
    assert.ok(validate(ds({ collections: [{ id: 'nt' }, { id }] })).includes(`retired collection: ${id}`), id);
  }
});

test('event relatedPlaceIds: known places other than its own pin, no repeats', () => {
  const p2 = place({ id: 'p2' });
  assert.deepEqual(validate(ds({ places: [place(), p2], events: [event({ relatedPlaceIds: ['p2'] })] })), []);
  assert.ok(has(validate(ds({ events: [event({ relatedPlaceIds: ['nope'] })] })), 'unknown place: nope in related places of event e1'));
  assert.ok(has(validate(ds({ events: [event({ relatedPlaceIds: ['p1'] })] })), 'invalid relatedPlaceIds: e1'));
  assert.ok(has(validate(ds({ places: [place(), p2], events: [event({ relatedPlaceIds: ['p2', 'p2'] })] })), 'invalid relatedPlaceIds: e1'));
  assert.ok(has(validate(ds({ events: [event({ relatedPlaceIds: [] })] })), 'invalid relatedPlaceIds: e1'));
  assert.ok(has(validate(ds({ events: [event({ relatedPlaceIds: 'p2' })] })), 'invalid relatedPlaceIds: e1'));
});

test('place altNames: named, once in the data, never a place name, verses that parse', () => {
  const alt = (a) => validate(ds({ places: [place({ altNames: a }), place({ id: 'p2', nameKo: '나' })] }));
  assert.deepEqual(alt([{ name: '가다라', refs: ['마 8:28'] }, { name: '엘라 골짜기', refs: ['삼상 17:2'], note: '싸움터' }]), []);
  assert.ok(has(alt([]), 'invalid altNames: p1'));
  assert.ok(has(alt([{ name: '', refs: ['마 8:28'] }]), 'invalid altName in p1'));
  assert.ok(has(alt([{ name: ' 가다라', refs: ['마 8:28'] }]), 'invalid altName in p1'));
  assert.ok(has(alt([{ name: '가다라', refs: ['마 8:28'], extra: 1 }]), 'invalid altName in p1'));
  assert.ok(has(alt([{ name: '가다라', refs: ['마 8:28'] }, { name: '가다라', refs: ['막 5:1'] }]), 'altName used twice: 가다라'));
  assert.ok(has(alt([{ name: '나', refs: ['마 8:28'] }]), 'altName is a place name without a note: 나 in p1'));
  // another place's name is fine with a note that tells the two apart (살렘, 시 76:2)
  assert.deepEqual(alt([{ name: '나', refs: ['시 76:2'], note: '다른 나와 다른 곳' }]), []);
  assert.ok(has(alt([{ name: '가', refs: ['마 8:28'] }]), 'altName is its own name: 가 in p1'));
  assert.ok(has(alt([{ name: '가', refs: ['마 8:28'], note: '메모' }]), 'altName is its own name: 가 in p1'));
  assert.ok(has(alt([{ name: '가다라', refs: [] }]), 'altName needs refs that parse: 가다라'));
  assert.ok(has(alt([{ name: '가다라', refs: ['JST 요 1:28'] }]), 'altName needs refs that parse: 가다라'));
  assert.ok(has(alt([{ name: '가다라', refs: ['마 8:28'], note: '' }]), 'invalid altName note: 가다라'));
  // kind: absent or "nearby" (a neighbour the passage names with it)
  assert.deepEqual(alt([{ name: '소고', refs: ['삼상 17:1–2'], note: '다윗과 골리앗 이야기의 무대', kind: 'nearby' }]), []);
  assert.ok(has(alt([{ name: '소고', refs: ['삼상 17:1–2'], kind: 'near' }]), 'invalid altName kind: 소고 in p1'));
  assert.ok(has(alt([{ name: '소고', refs: ['삼상 17:1–2'], kind: '' }]), 'invalid altName kind: 소고 in p1'));
  // two places may not share one altName
  const two = validate(ds({ places: [place({ altNames: [{ name: '시온', refs: ['왕상 8:1'] }] }), place({ id: 'p2', nameKo: '나', altNames: [{ name: '시온', refs: ['신 4:48'] }] })] }));
  assert.ok(has(two, 'altName used twice: 시온 (p1, p2)'));
});
