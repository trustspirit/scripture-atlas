import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildIndex, visiblePlaces, visibleJourneys } from '../js/core/query.js';
import { searchResults } from '../js/core/search.js';
import { ALIASES, normalizeQuery } from '../js/core/aliases.js';

// Known wrong forms of the Church's official Korean terms (see the 공식 표기 rules); they must not return.
const WRONG = [
  [/첫 번째 시현/, '첫번째 시현'],
  [/모르몬/, '몰몬'],
  [/제니프/, '지니프'],
  [/솔트레이크 ?계곡/, '솔트레이크밸리'],
  [/포트 ?래러미/, '래러미 요새'],
  [/제 ?[34]니파이|제[34] 니파이/, '제 3 니파이 / 제 4 니파이'],
  [/후기성도/, '후기 성도'],
  [/마운틴메도스/, '마운틴 메도스'],
  [/봉헌/, '헌납'],
  [/Global Histories/, '세계사'],
  [/Church History Topics/, '교회 역사 주제'],
  [/감람산/, '감람 산'],
  [/더블유/, '더블류'],
  [/[가-힣] F\. 스미스/, '조셉 에프 스미스'],
  [/에마 스미스/, '에머 스미스'],
  [/히버 킴볼/, '히버 시 킴볼'],
  [/뉴얼 휘트니/, '뉴얼 케이 휘트니'],
];

// Exact strings allowed to contain a flagged form. Each needs a source comment; keep it tiny.
const ALLOWED = [
  // Official title of a gospel-topics essay (churchofjesuschrist.org/study/manual/gospel-topics-essays/first-vision-accounts)
  '첫 번째 시현 기록',
  // Exact YouTube titles on the Church's Korean channel (@MormonMessagesKOR), checked by oEmbed: FPulNGOTGWE, bz_1i9VN5aw
  '[시즌4, 1편] 예수 그리스도께서 고대 미대륙 백성들에게 나타나시다 | 제3 니파이 8장 ~ 11장',
  '[시즌 4, 5편]예수 그리스도와 천사들이 연민을 가지고 성역을 베푸시다 | 제3 니파이 17장',
  '예수 그리스도께서 어둠 속에서 백성들에게 말씀하시다 | 제3 니파이 8장 5절 ~ 10장 6절',
  // Task 51 (oEmbed-checked, channel 예수 그리스도 교회): x2ixkg4jeAc, auq00KP2hug, fXmHHgpCoTc
  '예수 그리스도께서 그를 기리는 떡을 축복하시다 | 제3 니파이 18장 1 ~7절',
  '[시즌4, 6편] 예수 그리스도께서 성찬을 소개하시다 | 제3 니파이 18장',
  '예수 그리스도께서 성찬을 집행하시다 | 제3 니파이 20장 1 ~ 8절',
];

function* files(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(json|js|html)$/.test(n)) yield p;
  }
}

test('no known wrong Korean term forms in data, UI copy or index.html', () => {
  const targets = [...files('data'), ...files('js/ui'), 'index.html'];
  const hits = [];
  for (const f of targets) {
    let text = readFileSync(f, 'utf8');
    for (const a of ALLOWED) text = text.split(a).join('');
    for (const [re, official] of WRONG) {
      const m = text.match(re);
      if (m) hits.push(`${f}: "${m[0]}" → ${official}`);
    }
  }
  assert.deepEqual(hits, []);
});

test('aliases map old spellings to official forms and never to themselves', () => {
  for (const [from, to] of ALIASES) assert.notEqual(from, to);
  assert.equal(normalizeQuery('  모르몬 트레일 '), '몰몬 트레일');
  assert.equal(normalizeQuery('Global Histories'), '세계사');
  assert.equal(normalizeQuery('예루살렘'), '예루살렘');
  assert.equal(normalizeQuery(undefined), '');
  // other biblical names for a mapped place (Task 45 #40)
  assert.equal(normalizeQuery('긴네렛 바다'), '갈릴리 바다');
  assert.equal(normalizeQuery('엘라 골짜기'), '아세가');
  assert.equal(normalizeQuery('에스드랠론'), '이스르엘');
  // other spellings in Church materials (Task 20 review M5 / §4, Task 45 review M9)
  assert.equal(normalizeQuery('예르바부에나'), '여바부에나');
  assert.equal(normalizeQuery('후안 페르난데스 제도'), '후안페르난데스 제도');
  assert.equal(normalizeQuery('디윗'), '드윗');
  assert.equal(normalizeQuery('턴브릿지'), '턴브리지');
  // Book of Mormon women as the Korean Book of Mormon spells them (Task 55)
  assert.equal(normalizeQuery('사라이아'), '새라이아');
  assert.equal(normalizeQuery('아비시'), '에이비시');
  assert.equal(normalizeQuery('사라이아의 간증'), '새라이아의 간증');
});

const ds = {
  places: [
    { id: 'fl', nameKo: '래러미 요새', nameEn: 'Fort Laramie', coord: [1, 1] },
    { id: 'sl', nameKo: '솔트레이크밸리', nameEn: 'Salt Lake Valley', coord: [2, 2] },
  ],
  events: [{ id: 'e1', placeId: 'sl', collection: 'history', year: [1847, 1847], title: '개척자들이 솔트레이크밸리에 도착하다' }],
  journeys: [{ id: 'j1', collection: 'history', year: [1847, 1847], title: '몰몬 트레일', summary: '', stops: [{ placeId: 'fl' }, { placeId: 'sl' }] }],
  hymns: [], saints: [],
};
const state = (query) => ({ collections: new Set(['history']), yearRange: null, query });

test('search still finds places, journeys and events by an old spelling', () => {
  const idx = buildIndex(ds);
  assert.deepEqual(visiblePlaces(idx, ds, state('포트래러미')).mapped.map(p => p.id), ['fl']);
  assert.deepEqual(visiblePlaces(idx, ds, state('솔트레이크 계곡')).mapped.map(p => p.id), ['sl']);
  assert.deepEqual(visibleJourneys(idx, ds, state('모르몬 트레일')).map(j => j.id), ['j1']);
  const r = searchResults(idx, ds, state('솔트레이크 계곡'));
  assert.deepEqual(r.map(x => `${x.type}:${x.id}`), ['place:sl', 'event:e1']);
});

test('every alias is normalised, and a place named by its official form is found by it', () => {
  for (const [from, to] of ALIASES) {
    assert.equal(normalizeQuery(from), normalizeQuery(to), from);
    const d = { ...ds, places: [{ id: 'x', nameKo: `옛 ${to} 터`, nameEn: 'x', coord: [1, 1] }], events: [{ id: 'ex', placeId: 'x', collection: 'history', year: [1850, 1850], title: 't' }], journeys: [] };
    const q = state(from);
    assert.deepEqual(visiblePlaces(buildIndex(d), d, q).mapped.map(p => p.id), ['x'], from);
    assert.deepEqual(searchResults(buildIndex(d), d, q).map(r => r.id), ['x'], from);
  }
});

test('on disk: the old spellings 사라이아 and 아비시 find the Book of Mormon events of 새라이아 and 에이비시 (Task 55)', async () => {
  const { loadAllFromDisk } = await import('./helpers.mjs');
  const real = loadAllFromDisk('.');
  const idx = buildIndex(real);
  const bom = q => ({ collections: new Set(['bom']), yearRange: null, query: q });
  const ids = q => searchResults(idx, real, bom(q)).filter(r => r.type === 'event').map(r => r.id);
  assert.ok(ids('사라이아').includes('bom-sariah'), ids('사라이아').join());
  assert.ok(ids('아비시').includes('bom-lamoni-converted'), ids('아비시').join());
  assert.deepEqual(ids('사라이아'), ids('새라이아'));
});
