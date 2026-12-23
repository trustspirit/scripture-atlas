import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, hymnNumber } from '../js/core/query.js';
import { searchResults, stepActive, TYPE_KO } from '../js/core/search.js';
import { compileQuery, refsMatch } from '../js/core/match.js';

const refMatches = (ref, query) => refsMatch([ref], compileQuery(query));

const place = (id, nameKo, extra = {}) => ({ id, nameKo, nameEn: id, coord: [1, 1], ...extra });
const ds = {
  places: [place('jerusalem', '예루살렘', { modern: { nameKo: '예루살렘 구시가', country: '이스라엘' } }), place('rome', '로마'), place('lonely', '예루 외딴 곳')],
  events: [
    { id: 'e1', placeId: 'jerusalem', collection: 'nt', year: [49, 49], title: '예루살렘 회의', refs: ['행 15:1–29'] },
    { id: 'e2', placeId: 'rome', collection: 'nt', year: [60, 62], title: '로마에서 2년', refs: ['행 28:16–31'] },
  ],
  journeys: [
    { id: 'j1', collection: 'nt', year: [33, 33], title: '예루살렘으로의 마지막 여정', stops: [{ placeId: 'jerusalem' }] },
    { id: 'j2', collection: 'ot', year: [-445, -444], title: '느헤미야의 예루살렘 귀환', stops: [{ placeId: 'jerusalem' }, { placeId: 'rome' }] },
  ],
  saints: [{ id: 's1', volume: 4, chapter: 15, titleKo: '영원한 성약', year: [1840, 1841], placeIds: ['jerusalem'] }],
  hymns: [{ id: 'h1', titleKo: '예루살렘 찬가', titleEn: 'Jerusalem', numbers: { ko: 16 }, places: [{ placeId: 'jerusalem', kind: 'setting', year: [45, 45] }] }],
};
const all = new Set(['ot', 'nt', 'bom', 'history']);
const st = (o = {}) => ({ collections: all, yearRange: null, query: '', ...o });

test('results across types, places first, prefix matches first within a type', () => {
  const r = searchResults(buildIndex(ds), ds, st({ query: '예루' }));
  assert.deepEqual(r.map(x => `${x.type}:${x.id}`), ['place:jerusalem', 'journey:j1', 'journey:j2', 'event:e1', 'hymn:h1']);
  assert.equal(r[0].meta, 'jerusalem · 오늘날 예루살렘 구시가');
  assert.equal(r[1].meta, 'AD 33년 · 1곳');
  assert.equal(r[3].placeId, 'jerusalem');
  assert.equal(r[3].meta, '행 15:1–29 · 예루살렘');
});

test('places without anything to show and filtered collections stay out', () => {
  const idx = buildIndex(ds);
  assert.ok(!searchResults(idx, ds, st({ query: '외딴' })).length); // 'lonely' has no events
  const r = searchResults(idx, ds, st({ query: '예루', collections: new Set(['ot']) }));
  assert.deepEqual(r.map(x => x.id), ['jerusalem', 'j2']);
  assert.deepEqual(searchResults(idx, ds, st({ query: '예루', yearRange: [40, 50] })).map(x => x.id), ['jerusalem', 'e1', 'h1']);
});

test('scripture references, 「성도들」 chapter numbers and hymn numbers', () => {
  const idx = buildIndex(ds);
  assert.deepEqual(searchResults(idx, ds, st({ query: '행 28' })).map(x => x.id), ['e2']);
  assert.deepEqual(searchResults(idx, ds, st({ query: '4권 15장' })).map(x => [x.type, x.placeId]), [['saints', 'jerusalem']]);
  assert.deepEqual(searchResults(idx, ds, st({ query: '16장' })).map(x => x.id), ['h1']);
  assert.deepEqual(searchResults(idx, ds, st({ query: '  ' })), []);
  assert.equal(searchResults(idx, ds, st({ query: '예루' }), { limit: 2 }).length, 2);
});

test('arrow keys wrap through the list', () => {
  assert.equal(stepActive(-1, 1, 3), 0);
  assert.equal(stepActive(-1, -1, 3), 2);
  assert.equal(stepActive(2, 1, 3), 0);
  assert.equal(stepActive(0, -1, 3), 2);
  assert.equal(stepActive(1, 1, 0), -1);
  assert.equal(TYPE_KO.saints, '「성도들」');
});

test('chapters and hymns carry their 복음 자료실 link (for results tied to no place)', async () => {
  const { searchResults } = await import('../js/core/search.js');
  const { loadAllFromDisk } = await import('./helpers.mjs');
  const { buildIndex, withContent } = await import('../js/core/query.js');
  const ds = withContent(loadAllFromDisk('.'));
  const index = buildIndex(ds);
  const state = { query: '성도들아', collections: new Set(ds.collections.map(c => c.id)), yearRange: null };
  const hymn = searchResults(index, ds, state).find(r => r.type === 'hymn');
  assert.ok(hymn && /churchofjesuschrist\.org/.test(hymn.url));
});

test('D&C sections stay findable in 교회 역사: "교성 76" and "교리와 성약 76편", journeys through their refs', async () => {
  const { refQuery } = await import('../js/core/aliases.js');
  assert.equal(refQuery('교리와 성약 76편'), '교성 76');
  assert.equal(refQuery('교리와성약 76'), '교성 76');
  assert.equal(refQuery('교성76'), '교성 76');
  assert.equal(refQuery('교성 76편'), '교성 76');
  assert.equal(refQuery('교성 76:22'), '교성 76:22');
  assert.ok(refMatches('교성 76:22–24', '교성 76'));
  assert.ok(refMatches('교성 105:25', '교리와 성약 105편'));
  assert.ok(!refMatches('교성 105', '교성 10'));
  assert.ok(!refMatches('교성 176', '교성 76'));
  const hds = {
    places: [place('hiram', '하이럼'), place('kirtland', '커틀랜드'), place('fishing', '피싱 강')],
    events: [
      { id: 'v', placeId: 'hiram', collection: 'history', year: [1832, 1832], title: '시현', refs: ['교성 76'] },
      { id: 'f', placeId: 'fishing', collection: 'history', year: [1834, 1834], title: '피싱 강', refs: ['교성 105'] },
    ],
    journeys: [{ id: 'camp', collection: 'history', year: [1834, 1834], title: '시온 진영', stops: [{ placeId: 'kirtland', refs: ['교성 103:29–40'] }, { placeId: 'fishing', eventId: 'f' }] }],
    saints: [], hymns: [],
  };
  const idx = buildIndex(hds);
  const q = (query) => searchResults(idx, hds, st({ query, collections: new Set(['history']) })).map(x => `${x.type}:${x.id}`);
  assert.deepEqual(q('교성 76'), ['event:v']);
  assert.deepEqual(q('교리와 성약 76편'), ['event:v']);
  assert.deepEqual(q('교성 76편'), ['event:v']);
  assert.deepEqual(q('교성 103'), ['journey:camp']);
  assert.deepEqual(q('교리와 성약 105편'), ['event:f', 'journey:camp']); // a reference lists the events told there first (2026-12-22)
  assert.deepEqual(q('교성 10'), []);
});

test('on disk: 교성 103 finds 시온 진영 and 교성 105 its Fishing River event, both 교회 역사', async () => {
  const { loadAllFromDisk } = await import('./helpers.mjs');
  const { withContent } = await import('../js/core/query.js');
  const ds = withContent(loadAllFromDisk('.'));
  const index = buildIndex(ds);
  const q = (query) => searchResults(index, ds, { query, collections: new Set(ds.collections.map(c => c.id)), yearRange: null });
  const camp = q('교성 103').find(r => r.id === 'dc-zions-camp');
  assert.equal(camp && camp.collection, 'history');
  const fr = q('교리와 성약 105편');
  assert.ok(fr.some(r => r.id === 'dc-fishing-river' && r.collection === 'history'));
  assert.ok(fr.some(r => r.id === 'dc-zions-camp'));
});

test('Pearl of Great Price books by name: 아브라함서, 모세서, 조셉 스미스—마태 / —역사, 값진 진주', async () => {
  const { refQuery, volumeQuery } = await import('../js/core/aliases.js');
  assert.equal(refQuery('아브라함서'), '아브');
  assert.equal(refQuery('아브라함서 2:20'), '아브 2:20');
  assert.equal(refQuery('모세서 7'), '모세 7');
  assert.equal(refQuery('조셉 스미스—마태'), '조마');
  assert.equal(refQuery('조셉 스미스-역사 1:17'), '조역 1:17');
  assert.equal(volumeQuery('값진 진주'), 'pgp');
  assert.equal(volumeQuery('값진진주'), 'pgp');
  assert.equal(volumeQuery('진주'), null);
  assert.ok(refMatches('아브 2:18–19', '값진 진주'));
  assert.ok(refMatches('조역 1:3', '값진 진주'));
  assert.ok(!refMatches('창 12:4', '값진 진주'));
  assert.ok(refMatches('모세 1:1–2', '모세서'));
  assert.ok(!refMatches('모사 18:1', '모세서'));
});

test('every scripture book by its full name finds what its abbreviation finds (final review M5)', async () => {
  const { refQuery } = await import('../js/core/aliases.js');
  assert.equal(refQuery('사도행전 17'), '행 17');
  assert.equal(refQuery('제3니파이 11'), '3니 11');
  assert.equal(refQuery('제 4 니파이'), '4니');
  assert.equal(refQuery('창세기 12:1'), '창 12:1');
  assert.equal(refQuery('몰몬의 말씀'), '몰말');
  assert.equal(refQuery('예레미야애가 1'), '애 1');
  // any spacing inside a name (Task 47 review m-5): 예레미야 애가 is not read as 예레미야
  assert.equal(refQuery('예레미야 애가 1'), '애 1');
  assert.equal(refQuery('예레미야 1'), '렘 1');
  assert.equal(refQuery('고린도 전서 13'), '고전 13');
  assert.equal(refQuery('요한 복음 3'), '요 3');
  assert.equal(refQuery('요한일서 1'), '요일 1');
  assert.equal(refQuery('요나'), '욘');
  assert.equal(refQuery('요나단'), '요나단'); // a name that starts like a book is not the book
  assert.ok(refMatches('행 17:1–9', '사도행전 17'));
  assert.ok(refMatches('3니 11:1', '제3니파이'));
  // the abbreviation never runs into a longer one
  assert.ok(refMatches('요 3:16', '요한복음'));
  assert.ok(!refMatches('요일 1:1', '요한복음'));
  assert.ok(!refMatches('고전 15:1', '전도서'));
  assert.ok(!refMatches('몰말 1:3', '몰몬서'));
  assert.ok(refMatches('몰 6:6', '몰몬서'));
});

test('on disk: the former 값진 진주 items are found by book name and sit in 구약, 신약 and 교회 역사', async () => {
  const { loadAllFromDisk } = await import('./helpers.mjs');
  const { withContent } = await import('../js/core/query.js');
  const ds = withContent(loadAllFromDisk('.'));
  const index = buildIndex(ds);
  const q = (query) => searchResults(index, ds, { query, collections: new Set(ds.collections.map(c => c.id)), yearRange: null }, { limit: 200 });
  const has = (query, id, collection) => assert.ok(q(query).some(r => r.id === id && r.collection === collection), `${query} → ${id}`);
  has('아브라함서', 'abraham-shechem', 'ot');
  has('아브라함서', 'ot-abraham', 'ot');
  has('모세서', 'enoch-zion', 'ot');
  has('조마', 'olivet-discourse', 'nt');
  has('조셉 스미스—마태', 'olivet-discourse', 'nt');
  has('조역', 'js-first-vision', 'history');
  has('값진 진주', 'moses-vision-mountain', 'ot');
  has('값진 진주', 'olivet-discourse', 'nt');
  has('값진 진주', 'js-first-vision', 'history');
});

test('hymn numbers: 1985 Korean hymnbook "16장", Hymns—For Home and Church "1009번" (also found as "1009장")', () => {
  assert.equal(hymnNumber({ numbers: { ko: 16 } }), '16장');
  assert.equal(hymnNumber({ numbers: { hfhc: 1009 } }), '1009번');
  assert.equal(hymnNumber({ numbers: {} }), '');
  const d = { ...ds, hymns: [...ds.hymns, { id: 'h9', titleKo: '겟세마네', titleEn: 'Gethsemane', numbers: { hfhc: 1009 }, places: [{ placeId: 'jerusalem', kind: 'setting' }] }] };
  const idx = buildIndex(d);
  const find = (query) => searchResults(idx, d, st({ query })).filter(x => x.type === 'hymn').map(x => x.id);
  assert.deepEqual(find('1009'), ['h9']);
  assert.deepEqual(find('1009번'), ['h9']);
  assert.deepEqual(find('1009장'), ['h9']);
  assert.deepEqual(find('009'), []);
  assert.equal(searchResults(idx, d, st({ query: '1009' })).find(x => x.id === 'h9').meta, '1009번 · Gethsemane · 예루살렘');
});

test('on disk: a place reached only by 함께 보기 is found by its name (Task 47 review m-1)', async () => {
  const { loadAllFromDisk } = await import('./helpers.mjs');
  const d = loadAllFromDisk('.');
  const idx = buildIndex(d);
  const state = { query: '', collections: new Set(d.collections.map(c => c.id)), yearRange: null };
  for (const [q, id] of [['시내 광야', 'wilderness-of-sinai'], ['앗시리아', 'assyria'], ['모압 평지', 'plains-of-moab'], ['비하히롯', 'pi-hahiroth']]) {
    const hits = searchResults(idx, d, { ...state, query: q }).filter(r => r.type === 'place').map(r => r.placeId);
    assert.ok(hits.includes(id), `${q} → ${id}`);
  }
});

// ---------- Task 54: hymn and 「성도들」 results open the card that holds them ----------

const eraDs = {
  places: [place('carthage', '카테지'), place('bethlehem', '베들레헴'), place('st-george', '세인트조지'), place('nauvoo', '나부')],
  events: [
    { id: 'martyrdom', placeId: 'carthage', collection: 'history', year: [1844, 1844], title: '순교' },
    { id: 'birth', placeId: 'bethlehem', collection: 'nt', year: [-5, -5], title: '탄생' },
  ],
  journeys: [],
  saints: [
    { id: 'saints-1-44', volume: 1, chapter: 44, titleKo: '내 마음을 다 바쳐', year: [1844, 1844], placeIds: ['nauvoo', 'carthage'], eventIds: ['martyrdom'] },
    { id: 'saints-9-9', volume: 9, chapter: 9, titleKo: '어디에도 없는 장', year: [1900, 1900], placeIds: [], url: 'https://www.churchofjesuschrist.org/x' },
  ],
  hymns: [
    { id: 'wayfaring', titleKo: '슬픔에 잠긴 나그네', titleEn: 'A Poor Wayfaring Man of Grief', numbers: { ko: 30 }, places: [{ placeId: 'carthage', kind: 'history', eventId: 'martyrdom' }] },
    { id: 'far-away', titleKo: '저 멀리 유대의 넓은 들에', titleEn: 'Far, Far Away on Judea’s Plains', numbers: { ko: 128 }, places: [{ placeId: 'st-george', kind: 'written', era: 'history' }, { placeId: 'bethlehem', kind: 'setting', eventId: 'birth' }] },
    { id: 'adam', titleKo: '아담-온다이-아만', titleEn: 'Adam-ondi-Ahman', numbers: { en: 49 }, places: [{ placeId: 'nauvoo', kind: 'setting', era: 'history' }] },
  ],
};

test('"30장" finds the hymn and opens its event card, scrolled to it, in that event\'s era colour', () => {
  const idx = buildIndex(eraDs);
  const r = searchResults(idx, eraDs, st({ query: '30장' }));
  assert.deepEqual(r.map(x => `${x.type}:${x.id}`), ['hymn:wayfaring']);
  assert.equal(r[0].placeId, 'carthage');
  assert.deepEqual(r[0].focus, { kind: 'hymn', id: 'wayfaring' });
  assert.equal(r[0].collection, 'history');
  assert.equal(r[0].meta, '30장 · A Poor Wayfaring Man of Grief · 카테지 · 순교');
});

test('"N장" / "N번" is a hymn number first: hymns before 「성도들」 "N권 N장"; titles keep the usual order', () => {
  const d = { ...eraDs, saints: [...eraDs.saints, { id: 'saints-2-30', volume: 2, chapter: 30, titleKo: '서른째 장', year: [1844, 1844], placeIds: ['nauvoo'] }] };
  const idx = buildIndex(d);
  const kinds = (query) => searchResults(idx, d, st({ query })).map(x => `${x.type}:${x.id}`);
  assert.deepEqual(kinds('30장'), ['hymn:wayfaring', 'saints:saints-2-30']);
  assert.deepEqual(kinds('2권 30장'), ['saints:saints-2-30']);
});

test('an English-only hymn shows its English number in the row, not its title twice', () => {
  const [r] = searchResults(buildIndex(eraDs), eraDs, st({ query: 'Adam-ondi' }));
  assert.equal(r.meta, '영어 찬송가 49장 (한국어 찬송가에는 없음) · Adam-ondi-Ahman · 나부');
});

test('a hymn result follows the era filter: the first link that shows decides the card', () => {
  const idx = buildIndex(eraDs);
  const hit = (cols) => searchResults(idx, eraDs, st({ query: '128장', collections: new Set(cols) }))[0];
  assert.equal(hit(['ot', 'nt', 'bom', 'history']).placeId, 'st-george');
  assert.equal(hit(['nt']).placeId, 'bethlehem');
  assert.equal(hit(['nt']).collection, 'nt');
  assert.equal(hit(['ot']), undefined);
  // "49장" is a different Korean hymn: the English-only hymn is not found by it, but by its titles
  assert.deepEqual(searchResults(idx, eraDs, st({ query: '49장' })), []);
  assert.deepEqual(searchResults(idx, eraDs, st({ query: 'Adam-ondi' })).map(x => x.id), ['adam']);
});

test('a 「성도들」 result is 교회 역사 and opens its event\'s card; one with no place opens 복음 자료실', () => {
  const idx = buildIndex(eraDs);
  const [c] = searchResults(idx, eraDs, st({ query: '1권 44장' }));
  assert.equal(c.type, 'saints');
  assert.equal(c.placeId, 'carthage'); // the citing event is set at one of its places
  assert.deepEqual(c.focus, { kind: 'saints', id: 'saints-1-44' });
  assert.equal(c.collection, 'history');
  assert.equal(c.meta, '1권 44장 · 카테지 · 순교');
  assert.deepEqual(searchResults(idx, eraDs, st({ query: '1권 44장', collections: new Set(['nt']) })), []);
  const [none] = searchResults(idx, eraDs, st({ query: '어디에도' }));
  assert.equal(none.placeId, null);
  assert.equal(none.focus, undefined);
  assert.ok(none.url);
});

test('on disk: "30장" finds 「슬픔에 잠긴 나그네」 on the Carthage martyrdom card', async () => {
  const { loadAllFromDisk } = await import('./helpers.mjs');
  const d = loadAllFromDisk('.');
  const idx = buildIndex(d);
  const state = { query: '30장', collections: new Set(d.collections.map(c => c.id)), yearRange: null };
  const hymn = searchResults(idx, d, state).find(r => r.type === 'hymn');
  assert.equal(hymn.id, 'a-poor-wayfaring-man-of-grief');
  assert.equal(hymn.placeId, 'carthage-il');
  assert.equal(hymn.collection, 'history');
  for (const r of searchResults(idx, d, { ...state, query: '장' }, { limit: 10000 })) {
    if (r.type === 'hymn' || r.type === 'saints') assert.ok(d.collections.some(c => c.id === r.collection), `${r.id}: ${r.collection}`);
  }
});

test('a place is found by another name scripture gives it; the row says which', () => {
  const d = { ...ds, places: [...ds.places.slice(0, 2), place('gerasenes', '거라사인의 땅', { altNames: [{ name: '가다라', refs: ['마 8:28'] }] })],
    events: [...ds.events, { id: 'e3', placeId: 'gerasenes', collection: 'nt', year: [30, 30], title: '군대 귀신', refs: ['막 5:1–20'] }] };
  const idx = buildIndex(d);
  const r = searchResults(idx, d, st({ query: '가다라' })).filter(x => x.type === 'place');
  assert.deepEqual(r.map(x => [x.id, x.title]), [['gerasenes', '가다라 → 거라사인의 땅']]);
  // by its own name, the row is the plain name
  assert.equal(searchResults(idx, d, st({ query: '거라사' })).find(x => x.id === 'gerasenes').title, '거라사인의 땅');
});

test('an altName shared with another place (with its note) lists both places', () => {
  const jerusalem = { ...ds.places[0], altNames: [{ name: '살렘', refs: ['시 76:2'], note: '매사추세츠주 살렘과 다른 곳' }] };
  const d = { ...ds, places: [jerusalem, ...ds.places.slice(1), place('salem-ma', '살렘')],
    events: [...ds.events, { id: 'e4', placeId: 'salem-ma', collection: 'history', year: [1836, 1836], title: '살렘 방문', refs: ['교성 111'] }] };
  const r = searchResults(buildIndex(d), d, st({ query: '살렘' })).filter(x => x.type === 'place').map(x => x.title);
  assert.deepEqual(r.sort(), ['살렘', '살렘 → 예루살렘']);
});

test('a nearby name (kind "nearby") is found too, marked 근처', () => {
  const d = { ...ds, places: [...ds.places, place('azekah', '아세가', { altNames: [{ name: '소고', refs: ['삼상 17:1–2'], kind: 'nearby' }] })],
    events: [...ds.events, { id: 'e5', placeId: 'azekah', collection: 'ot', year: [-1025, -1025], title: '다윗과 골리앗', refs: ['삼상 17:1–54'] }] };
  const r = searchResults(buildIndex(d), d, st({ query: '소고' })).filter(x => x.type === 'place').map(x => x.title);
  assert.deepEqual(r, ['소고 (근처) → 아세가']);
});

test('one kind of a search: the rows a tab counts, no others, however many there are', () => {
  const idx = buildIndex(ds);
  const q = st({ query: '예루' });
  assert.deepEqual(searchResults(idx, ds, q, { kind: 'journeys' }).map(r => r.id), ['j1', 'j2']);
  assert.deepEqual(searchResults(idx, ds, q, { kind: 'places' }).map(r => r.id), ['jerusalem']);
  assert.deepEqual(searchResults(idx, ds, q, { kind: 'people' }), []);
  assert.deepEqual(searchResults(idx, ds, q, { kind: 'journeys', limit: 1 }).map(r => r.id), ['j1']);
  assert.equal(searchResults(idx, ds, q, { kind: null }).length, 5);
});
