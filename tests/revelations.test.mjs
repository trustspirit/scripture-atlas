import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isReceivedRef, revelationLabel, revelationsAt, isSectionEvent, narrativeEvents } from '../js/core/revelations.js';
import { validate } from '../js/core/validate.js';
import { buildIndex } from '../js/core/query.js';
import { searchResults } from '../js/core/search.js';
import { loadAllFromDisk } from './helpers.mjs';

const GL = 'https://www.churchofjesuschrist.org/study/scriptures/dc-testament';

test('isReceivedRef and revelationLabel: whole sections 1–138 and Official Declarations 1–2 only', () => {
  for (const r of ['교성 1', '교성 76', '교성 138', '공식 선언 1', '공식 선언 2']) assert.ok(isReceivedRef(r), r);
  for (const r of ['교성 0', '교성 139', '교성 76:1', '공식 선언 3', '공식선언 1', '눅 2', '', null]) assert.ok(!isReceivedRef(r), String(r));
  assert.equal(revelationLabel('교성 76'), '교리와 성약 76편');
  assert.equal(revelationLabel('공식 선언 2'), '공식 선언 2');
});

test('revelationsAt: one row per section at the place, in section order, declarations last', () => {
  const evs = [
    { id: 'a', placeId: 'k', received: [{ ref: '교성 110', date: '1836년 4월 3일', where: '성전' }] },
    { id: 'b', placeId: 'k', received: [{ ref: '공식 선언 1', date: 'd' }, { ref: '교성 9', date: '1829년 4월' }] },
    { id: 'c', placeId: 'k', received: [{ ref: '교성 9', date: 'dup' }] },
    { id: 'd', placeId: 'h', received: [{ ref: '교성 76', date: 'x' }] },
    { id: 'e', placeId: null, received: [{ ref: '교성 87', date: 'x' }] },
    { id: 'f', placeId: 'k', refs: ['교성 4'] },
    { id: 'g', placeId: 'k', received: [{ ref: '교성 4:1', date: 'bad' }] },
  ];
  const rows = revelationsAt(evs, 'k');
  assert.deepEqual(rows.map(r => r.ref), ['교성 9', '교성 110', '공식 선언 1']);
  const { event, ...plain } = rows[0];
  assert.deepEqual(plain, { ref: '교성 9', label: '교리와 성약 9편', date: '1829년 4월', where: '', note: '', url: `${GL}/dc/9?lang=kor`, eventId: 'b', own: false });
  assert.equal(event, evs[1]);
  assert.equal(rows[2].url, `${GL}/od/1?lang=kor`);
  assert.deepEqual(revelationsAt(evs, null), []);
  assert.deepEqual(revelationsAt(undefined, 'k'), []);
});

test('validate checks received: shape, a matching ref, and no `where` on an unplaced event', () => {
  const src = [{ label: 's', url: 'https://example.com' }];
  const ds = (e) => ({
    collections: [{ id: 'history', nameKo: '교회 역사', color: '#7B2D8E' }],
    places: [{ id: 'p1', nameKo: '가', nameEn: 'A', kind: 'city', coord: [35, 31], certainty: 'known', summary: '', background: '', photos: [], sources: src }],
    events: [{ id: 'e1', placeId: 'p1', collection: 'history', year: [1831, 1831], title: 't', text: '', refs: ['교성 37:3'], sources: src, ...e }],
    journeys: [], hymns: [], saints: [],
  });
  assert.deepEqual(validate(ds({ received: [{ ref: '교성 37', date: '1830년 12월', where: '뉴욕 주 페이에트 근처' }] })), []);
  assert.ok(validate(ds({ received: [] })).includes('invalid received: e1'));
  assert.ok(validate(ds({ received: [{ ref: '교성 37:3', date: 'x' }] })).includes('invalid received: e1'));
  assert.ok(validate(ds({ received: [{ ref: '교성 37' }] })).includes('invalid received: e1'));
  assert.ok(validate(ds({ received: [{ ref: '교성 38', date: 'x' }] })).includes('received not in refs: 교성 38 in e1'));
  assert.ok(validate(ds({ placeId: null, received: [{ ref: '교성 37', date: 'x', where: 'y' }] })).includes('received where on unplaced event: e1'));
  assert.ok(validate(ds({ received: [{ ref: '교성 37', date: 'x' }] })).includes('received needs where: 교성 37 in e1'));
  assert.ok(validate(ds({ received: [{ ref: '교성 37', date: 'x', where: 'y', note: '' }] })).includes('invalid received: e1'));
  assert.deepEqual(validate(ds({ received: [{ ref: '교성 37', date: 'x', where: 'y', note: '편지' }] })), []);
  // a section is received in one place only, across every event
  const two = ds({ received: [{ ref: '교성 37', date: 'x', where: 'y' }] });
  two.events.push({ ...two.events[0], id: 'e2' });
  assert.ok(validate(two).includes('received ref twice: 교성 37 in e1 and e2'));
});

test('validate: ids are unique across every kind, not only within one', () => {
  const src = [{ label: 's', url: 'https://example.com' }];
  const errs = validate({
    collections: [{ id: 'history', nameKo: '교회 역사', color: '#7B2D8E' }],
    places: [{ id: 'same', nameKo: '가', nameEn: 'A', kind: 'city', coord: [35, 31], certainty: 'known', summary: '', background: '', photos: [], sources: src }],
    events: [{ id: 'same', placeId: 'same', collection: 'history', year: [1831, 1831], title: 't', text: '', refs: ['교성 1'], sources: src }],
    journeys: [], hymns: [], saints: [],
  });
  assert.ok(errs.includes('duplicate id: same'));
});

test('per-section events leave the event list; narrative events with received stay', () => {
  assert.ok(isSectionEvent({ id: 'dc-section-4', received: [{ ref: '교성 4', date: 'x' }] }));
  assert.ok(isSectionEvent({ id: 'dc-sections-24-26', received: [{ ref: '교성 24', date: 'x' }] }));
  assert.ok(!isSectionEvent({ id: 'dc-liberty-jail', received: [{ ref: '교성 121', date: 'x' }] }));
  assert.ok(!isSectionEvent({ id: 'dc-section-4' })); // no received: not one of ours
  const ds = loadAllFromDisk('.');
  const at = (id) => ds.events.filter(e => e.placeId === id);
  // Kirtland's 경전 사건 is back to its narrative events (7, + the Twelve's 1835 organization from Task 34, + Emma's hymnbook, Eliza R. Snow and Mary Fielding's marriage from Task 35, + the 1835 papyri and the 2024 temple transfer from Task 45, + the 1835 Doctrine and Covenants from Task 50); Harmony 3 (+ Emma's birth, Task 35, + the Melchizedek Priesthood, Task 45), Hiram 2, Fayette 4 (+ the Three Witnesses, Task 45, + Mary Whitmer seeing the plates, Task 56, + her taking in Thankful Pratt and Mary Elizabeth Rollins reading the Book of Mormon at Kirtland, step 3)
  // (Task 66: the four temple events moved to the 커틀랜드 성전 place, where they happened)
  assert.deepEqual(narrativeEvents(at('kirtland-oh')).map(e => e.id).sort(), [
    'dc-abraham-papyri-1835', 'dc-doctrine-covenants-1835', 'dc-kirtland-headquarters', 'dc-kirtland-safety-society',
    'dc-lamanite-kirtland', 'dc-school-of-prophets', 'eaw-kirtland-1831', 'eliza-kirtland', 'emma-hymnbook-kirtland', 'jss-patriarch-kirtland', 'ls-kirtland-baptism-1836',
    'mer-kirtland-book-of-mormon', 'mfs-kirtland-marriage', 'st-seventy-organized-1835', 'st-tippets-loan-kirtland-1834', 'twelve-organized-1835']); // st-: 「성도들」 1권 19장
  assert.deepEqual(narrativeEvents(at('kirtland-temple')).map(e => e.id).sort(), [
    'dc-kirtland-temple-dedication', 'dc-kirtland-temple-keys', 'dc-kirtland-temple-transfer-2024', 'dc-kirtland-temple-vision-137']);
  // (+ Kim Ho Jik's baptism in the Susquehanna, 1951)
  for (const [id, n] of [['harmony-pa', 6], ['hiram-oh', 2], ['fayette-ny', 7]]) assert.equal(narrativeEvents(at(id)).length, n, id);
  // every per-section event is the `own` event of each row it records, and nowhere else
  const sectionEvents = ds.events.filter(isSectionEvent);
  assert.equal(sectionEvents.length, 103);
  for (const e of sectionEvents.filter(x => x.placeId)) {
    const rows = revelationsAt(ds.events, e.placeId).filter(r => r.eventId === e.id);
    assert.deepEqual(rows.map(r => r.ref), e.received.map(r => r.ref), e.id);
    assert.ok(rows.every(r => r.own && r.event === e), e.id);
  }
});

test('on disk: non-revelation sections and the Official Declarations carry a neutral note', () => {
  const ds = loadAllFromDisk('.');
  const notes = Object.fromEntries(ds.events.flatMap(e => (e.received || []).filter(r => r.note).map(r => [r.ref, r.note])));
  assert.equal(notes['교성 135'], '순교 기록');
  assert.equal(notes['교성 102'], '회의록');
  assert.equal(notes['공식 선언 1'], '대회에서 받아들임');
  assert.equal(notes['공식 선언 2'], '대회에서 받아들임');
  assert.equal(notes['교성 76'], undefined);
  assert.equal(Object.keys(notes).length, 16);
  const slc = revelationsAt(ds.events, 'salt-lake-valley');
  assert.deepEqual(slc.filter(r => !r.note).map(r => r.ref), ['교성 138']);
  assert.deepEqual(slc.filter(r => r.note).map(r => `${r.ref} ${r.date}`), ['공식 선언 1 1890년 10월 6일', '공식 선언 2 1978년 9월 30일']);
});

test('on disk: every D&C section and both Official Declarations are received exactly once', () => {
  const ds = loadAllFromDisk('.');
  const all = ds.events.flatMap(e => (e.received || []).map(r => r.ref));
  const want = [...Array.from({ length: 138 }, (_, i) => `교성 ${i + 1}`), '공식 선언 1', '공식 선언 2'];
  assert.deepEqual([...all].sort(), [...want].sort());
  for (const e of ds.events) if (e.received) assert.equal(e.collection, 'history', e.id);
  // the six headings that name no place are unplaced events
  const unplaced = ds.events.filter(e => e.received && e.placeId === null).flatMap(e => e.received.map(r => r.ref)).sort();
  assert.deepEqual(unplaced, ['교성 104', '교성 113', '교성 20', '교성 31', '교성 32', '교성 87']);
});

test('on disk: the place cards list what was received there', () => {
  const ds = loadAllFromDisk('.');
  const at = (id) => revelationsAt(ds.events, id).map(r => r.ref);
  assert.deepEqual(at('liberty-mo'), ['교성 121', '교성 122', '교성 123']);
  assert.deepEqual(at('hiram-oh').slice(0, 3), ['교성 1', '교성 65', '교성 67']);
  assert.ok(at('hiram-oh').includes('교성 76'));
  assert.equal(at('harmony-pa').length, 15);
  assert.deepEqual(at('salt-lake-valley'), ['교성 138', '공식 선언 1', '공식 선언 2']);
  // the sections received in the temple are on the 커틀랜드 성전 card (Task 66)
  assert.equal(at('kirtland-oh').length, 41);
  assert.deepEqual(at('kirtland-temple'), ['교성 109', '교성 110', '교성 137']);
});

test('search: "교성 76" and "교리와 성약 76편" find the Hiram event', () => {
  const ds = loadAllFromDisk('.');
  const index = buildIndex(ds);
  const state = (query) => ({ query, collections: new Set(ds.collections.map(c => c.id)), yearRange: null });
  for (const q of ['교성 76', '교리와 성약 76편', '교성 76편']) {
    const ids = searchResults(index, ds, state(q)).filter(r => r.type === 'event').map(r => r.id);
    assert.ok(ids.includes('dc-hiram-revelations'), q);
    assert.ok(!ids.includes('dc-section-7'), q);
  }
  // the boundary the other way: "교성 7" is section 7 only — not 70–79 (Hiram holds 76), not 107, 117, 137
  const seven = searchResults(index, ds, state('교성 7')).filter(r => r.type === 'event').map(r => r.id);
  assert.deepEqual(seven, ['dc-section-7']);
  const seven2 = searchResults(index, ds, state('교리와 성약 7편')).filter(r => r.type === 'event').map(r => r.id);
  assert.deepEqual(seven2, ['dc-section-7']);
  const od = searchResults(index, ds, state('공식 선언 2')).filter(r => r.type === 'event').map(r => r.id);
  assert.ok(od.includes('dc-priesthood-revelation-1978'));
});

test('on disk: the Aaronic Priesthood restoration is one Church-history event carrying D&C 13 (Task 41)', () => {
  const ds = loadAllFromDisk('.');
  const ev = new Map(ds.events.map(e => [e.id, e]));
  const ap = ev.get('js-aaronic-priesthood');
  assert.equal(ap.collection, 'history');
  assert.equal(ap.placeId, 'harmony-pa');
  assert.deepEqual(ap.refs, ['조역 1:68–72', '교성 13']);
  assert.deepEqual(ap.received.map(r => r.ref), ['교성 13']);
  assert.equal(ds.events.filter(e => e.title === '아론 신권의 회복').length, 1);
  // the Harmony revelations event keeps its other part only
  const hr = ev.get('dc-harmony-revelations');
  assert.deepEqual(hr.refs, ['교성 3']);
  assert.deepEqual(hr.received.map(r => r.ref), ['교성 3']);
  // the card's "이곳에서 받은 계시" row for 13편 belongs to the merged event
  const row = revelationsAt(ds.events, 'harmony-pa').find(r => r.ref === '교성 13');
  assert.equal(row.eventId, 'js-aaronic-priesthood');
  assert.equal(row.date, '1829년 5월 15일');
  // search finds it by either scripture
  const index = buildIndex(ds);
  const state = (query) => ({ query, collections: new Set(ds.collections.map(c => c.id)), yearRange: null });
  for (const q of ['교성 13', '교리와 성약 13편', '조역 1:68']) {
    const hit = searchResults(index, ds, state(q)).find(r => r.id === 'js-aaronic-priesthood');
    assert.equal(hit && hit.collection, 'history', q);
  }
});
