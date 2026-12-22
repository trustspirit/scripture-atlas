import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileQuery, textLevel, wordsMatch, refsMatch, parseRefQuery, nearNames } from '../js/core/match.js';
import { buildIndex, withContent, visiblePlaces } from '../js/core/query.js';
import { searchAll, searchResults } from '../js/core/search.js';
import { loadAllFromDisk } from './helpers.mjs';

const level = (s, q) => textLevel([s], compileQuery(q));
const ref = (q) => { const r = parseRefQuery(q); return r && `${r.book} ${r.from}-${r.to}`; };

test('spaces, hyphens and marks do not matter, on either side', () => {
  assert.equal(level('요단 강', '요단강'), 0);
  assert.equal(level('요단강', '요단 강'), 0);
  assert.equal(level('Beth-shemesh', 'beth shemesh'), 0);
  assert.equal(level('조셉 스미스 일세', '조셉스미스'), 1);
  assert.equal(level('1권 14장 시현과 악몽들', '14장'), 2);
  assert.equal(level('찬송가 116장', '16장'), null);
  assert.equal(level('교리와 성약 119·120편', '120편'), 2);
});

test('the level says how well it fits: exact, starts with, a word starts with, holds', () => {
  assert.deepEqual(['니파이', '니파이인', '큰 니파이', '레이맨니파이', '없음'].map(s => level(s, '니파이')), [0, 1, 2, 3, null]);
});

test('another spelling finds the Church’s, and the Church’s its own', () => {
  for (const [q, s] of [['세례 요한', '침례 요한'], ['십계명', '시내 산에서 열 계명을 받음'], ['오병이어', '오천 명을 먹이심'], ['최후의 만찬', '마지막 만찬'], ['변화산', '변형의 산'],
    ['야곱의 사다리', '야곱의 사닥다리'], ['이집트', '애굽'], ['페르시아', '바사'], ['올리브산', '감람 산'], ['바오로', '바울'], ['모르몬', '몰몬'], ['워싱턴 디시 성전', '워싱턴 디시 성전'], ['워싱턴 DC', '워싱턴 D.C. 성전'], ['아시리아', '앗수르']]) {
    assert.notEqual(level(s, q), null, `${q} → ${s}`);
  }
  assert.equal(level('하와이', '하와'), 1, '하와 is still the start of 하와이');
  assert.notEqual(level('이브', '하와'), null);
});

test('several words: each must be found somewhere, particles aside', () => {
  const m = compileQuery('바울의 에베소 전도');
  assert.ok(wordsMatch(['에베소에서 전도한 바울'], m));
  assert.ok(wordsMatch(['전도 여행', '에베소', '바울'], m));
  assert.ok(!wordsMatch(['에베소에서 전도함'], m));
  assert.ok(!wordsMatch(['바울'], compileQuery('바울')), 'one word is matched as text');
});

test('a reference as people write it', () => {
  for (const q of ['행 17', '행17', '행 17장', '사도행전 17', '사도행전 17장', 'Acts 17', 'acts17']) assert.equal(ref(q), '행 17000-17999', q);
  assert.equal(ref('창 12:3'), '창 12003-12003');
  assert.equal(ref('창세기 12장 3절'), '창 12003-12003');
  assert.equal(ref('창 12:1-5'), '창 12001-12005');
  assert.equal(ref('창 12:1–13:2'), '창 12001-13002');
  assert.equal(ref('앨마 17'), '앨 17000-17999');
  assert.equal(ref('모사이야 18:8'), '모사 18008-18008');
  assert.equal(ref('3니파이 11'), '3니 11000-11999');
  assert.equal(ref('제 3 니파이 11장'), '3니 11000-11999');
  assert.equal(ref('1 Nephi 3:7'), '니전 3007-3007');
  assert.equal(ref('D&C 76'), '교성 76000-76999');
  assert.equal(ref('교리와 성약 76편'), '교성 76000-76999');
  assert.equal(ref('요한복음'), '요 0-999999');
  assert.equal(ref('고린도 전서 13'), '고전 13000-13999');
  for (const q of ['요나단', '모세', '모세 홍해', '앨마', '이더', '30장', '행복', '']) assert.equal(ref(q), null, q);
});

test('a reference is found inside a longer one, in its own book only', () => {
  assert.ok(refsMatch(['창 12:1–5'], compileQuery('창 12:3')));
  assert.ok(!refsMatch(['창 12:1–5'], compileQuery('창 12:6')));
  assert.ok(refsMatch(['삼상 6:21–7:2'], compileQuery('삼상 7')));
  assert.ok(!refsMatch(['요일 1:1'], compileQuery('요 1')));
  assert.ok(refsMatch(['조역 1:3'], compileQuery('값진 진주')));
  assert.ok(refsMatch(['공식 선언 2'], compileQuery('공식 선언 2')));
});

test('nearNames: a slip of one letter finds the name', () => {
  const names = ['에베소', '예루살렘', '안디옥(수리아)', '느부갓네살'];
  assert.deepEqual(nearNames('에배소', names), ['에베소']);
  assert.deepEqual(nearNames('예루살램', names), ['예루살렘']);
  assert.deepEqual(nearNames('느부갓내살', names), ['느부갓네살']);
  assert.deepEqual(nearNames('서울', names), []);
});

// ---------- the atlas ----------
const ds = withContent(loadAllFromDisk('.'));
const index = buildIndex(ds);
const temples = JSON.parse(readFileSync('data/temples.json', 'utf8'));
const study = JSON.parse(readFileSync('data/study.json', 'utf8'));
const state = (query, more = {}) => ({ query, queryLive: true, collections: new Set(ds.collections.map(c => c.id)), yearRange: null, ...more });
const docs = { temples, people: ds.people, study };
const all = (q, more) => searchAll(index, ds, state(q, more), docs);
const first = (q) => searchResults(index, ds, state(q), docs)[0];

test('on disk: what found nothing before finds its item', () => {
  const finds = {
    '요단강': 'jordan-river', '시내산': 'mount-sinai', '조셉스미스': 'joseph-smith', '브리검영': 'brigham-young', '서울성전': 'seoul-korea', '침례요한': 'john-the-baptist', '세례 요한': 'john-the-baptist',
    '밧모섬': 'patmos', '갈멜산': 'mount-carmel', '행17': 'paul2-athens', '행 17장': 'paul2-athens', '창세기 12장': 'abraham-shechem', '창 12:3': 'abraham-haran', '앨마 17': 'bom-land-of-ishmael',
    '다윗 골리앗': 'david-goliath', '조셉 스미스 순교': 'dc-carthage-martyrdom', '바울 에베소': 'paul3-ephesus', '십계명': 'exodus-sinai', '오병이어': 'feeding-five-thousand', '변화산': 'mount-of-transfiguration',
    '최후의 만찬': 'last-supper', '페르시아': null, '올리브산': 'mount-of-olives', '워싱턴 디시 성전': 'washington-dc', '러셀 넬슨': 'russell-m-nelson',
  };
  for (const [q, id] of Object.entries(finds)) {
    const rows = all(q).rows;
    assert.ok(rows.length, `${q}: nothing`);
    if (id) assert.ok(rows.some(r => r.id === id), `${q}: no ${id} in ${rows.slice(0, 5).map(r => r.id)}`);
  }
});

test('on disk: every place, person, journey and temple is found by its own name, spaces or none', () => {
  const missing = [];
  const check = (type, id, name) => { for (const q of [name, name.replace(/\s/g, '')]) if (!all(q).rows.some(r => r.type === type && r.id === id)) missing.push(`${type} ${id}: ${q}`); };
  const st = state('');
  const listed = new Set([...visiblePlaces(index, ds, st).mapped, ...visiblePlaces(index, ds, st).unmapped].map(p => p.id));
  for (const p of ds.places) if (listed.has(p.id)) check('place', p.id, p.nameKo);
  for (const p of ds.people) check('person', p.id, p.nameKo);
  for (const j of ds.journeys) check('journey', j.id, j.title);
  for (const t of temples.temples) check('temple', t.id, t.nameKo);
  assert.deepEqual(missing, []);
});

test('on disk: the best answer comes first', () => {
  assert.notEqual(first('니파이').id, 'nephi-ut', 'a place only now called 니파이 does not lead');
  assert.equal(first('니파이').type, 'person');
  assert.equal(first('바울').id, 'paul');
  assert.equal(first('예루살렘').id, 'jerusalem');
  assert.equal(first('앨마서').type, 'event');
  assert.ok(ds.events.find(e => e.id === first('앨마서').id).refs[0].startsWith('앨 '));
  assert.ok(ds.events.find(e => e.id === first('행 17').id).refs[0].startsWith('행 17'));
  assert.equal(first('다윗 골리앗').id, 'david-goliath');
});

test('on disk: a reference is not also read as loose words', () => {
  const midian = ds.journeys.find(j => j.title.startsWith('모세의 미디안')).id;
  for (const q of ['행 17', '모세 7']) assert.ok(!all(q).rows.some(r => r.id === midian), q);
  assert.ok(!wordsMatch(['행하신 일 17가지'], compileQuery('행 17')));
});

test('on disk: a topic lists its events after the titles that name it', () => {
  const rows = all('침례').rows.filter(r => r.type === 'event');
  const topic = rows.filter(r => r.topic);
  assert.ok(topic.length > 5, `${topic.length} by topic`);
  assert.ok(topic.some(r => r.id === 'ethiopian-eunuch'));
  assert.ok(rows.findIndex(r => r.topic) > rows.findLastIndex(r => !r.topic), 'titles first');
  assert.match(topic[0].meta, /^주제 침례/);
  assert.ok(all('회개').rows.some(r => r.topic));
});

test('on disk: how many there are, and how many the filters hide', () => {
  const a = all('성전');
  assert.equal(a.total, a.rows.length);
  assert.ok(a.total > 40);
  assert.equal(a.hidden, 0);
  assert.equal(searchResults(index, ds, state('성전'), docs).length, 40);
  const h = all('갈릴리', { collections: new Set(['history']) });
  assert.ok(h.hidden > 0);
  assert.equal(h.hidden, all('갈릴리').total - h.total);
  const y = all('갈릴리', { yearRange: [1830, 1850] });
  assert.ok(y.hidden > 0);
});

test('on disk: one search counts for the tabs, the list and the map', () => {
  const a = all('예루살렘');
  assert.deepEqual(a.counts, { journeys: a.rows.filter(r => r.type === 'journey').length, places: a.rows.filter(r => r.type === 'place').length, people: a.rows.filter(r => r.type === 'person').length });
});

test('on disk: nothing found suggests the nearest names', () => {
  const a = all('예루살램');
  assert.equal(a.total, 0);
  assert.ok(a.near.includes('예루살렘'), String(a.near));
});

test('a name another spelling begins with is found as it is typed (올리브, before 산)', () => {
  assert.equal(level('올리브 산', '올리브'), 1);
  assert.equal(level('엘라 골짜기', '엘라'), 1);
  assert.equal(level('감람 산', '올리브산'), 0);
  for (const [q, id] of [['올리브', 'mount-of-olives'], ['올리브', 'gethsemane']]) assert.ok(all(q).rows.some(r => r.id === id), `${q} → ${id}`);
  for (const q of ['앗시리', '바빌', '긴네렛', '갈보']) assert.ok(all(q).total, q);
});

test('a match never runs from the middle of one word into the next', () => {
  assert.equal(level('한나가 사무엘을 드림', '가사'), null);
  assert.equal(level('막달라 마리아', '라마'), null);
  assert.equal(level('나라가 나뉨', '가나'), null);
  assert.equal(level('레이맨니파이', '니파이'), 3, 'inside one word it is still a match');
  assert.equal(level('요단 강 건너편', '요단강'), 1, 'and from the start of a word it may go on');
  assert.ok(!wordsMatch(['한나가 사무엘을 드림'], compileQuery('가사 드림')));
});

test('on disk: the map shows the places of what the list shows', () => {
  for (const q of ['구브로섬', '에돔땅', '신앙', '바울', '행 17', '예루살렘']) {
    const s = state(q);
    const a = searchAll(index, ds, s, docs);
    const listed = new Set(a.rows.filter(r => r.placeId).map(r => r.placeId));
    const v = visiblePlaces(index, ds, s, a);
    const shown = new Set([...v.mapped, ...v.unmapped].map(p => p.id));
    assert.deepEqual([...listed].filter(id => !shown.has(id)), [], `${q}: listed, not on the map`);
    assert.deepEqual([...shown].filter(id => !listed.has(id)), [], `${q}: on the map, not listed`);
  }
});

test('a reference by the Gospel’s short name, and a run of chapters', () => {
  assert.equal(ref('요한 3:16'), '요 3016-3016');
  assert.equal(ref('마태 5'), '마 5000-5999');
  assert.equal(ref('누가 2장'), '눅 2000-2999');
  assert.equal(ref('창 12–13장'), '창 12000-13999');
  assert.equal(ref('앨마 17-19'), '앨 17000-19999');
  for (const q of ['요한', '마가', '누가 1']) assert.equal(ref(q) === null, q !== '누가 1', q);
});
