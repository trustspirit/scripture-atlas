import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isReceivedRef, revelationLabel, revelationsAt } from '../js/core/revelations.js';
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
  assert.deepEqual(rows[0], { ref: '교성 9', label: '교리와 성약 9편', date: '1829년 4월', where: '', url: `${GL}/dc/9?lang=kor`, eventId: 'b' });
  assert.equal(rows[2].url, `${GL}/od/1?lang=kor`);
  assert.deepEqual(revelationsAt(evs, null), []);
  assert.deepEqual(revelationsAt(undefined, 'k'), []);
});

test('validate checks received: shape, a matching ref, and no `where` on an unplaced event', () => {
  const src = [{ label: 's', url: 'https://example.com' }];
  const ds = (e) => ({
    collections: [{ id: 'history', nameKo: '교회 역사', color: '#A8205E' }],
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
  assert.equal(at('kirtland-oh').length, 44);
});

test('search: "교성 76" and "교리와 성약 76편" find the Hiram event', () => {
  const ds = loadAllFromDisk('.');
  const index = buildIndex(ds);
  const state = (query) => ({ query, collections: new Set(ds.collections.map(c => c.id)), yearRange: null });
  for (const q of ['교성 76', '교리와 성약 76편', '교성 76편']) {
    const ids = searchResults(index, ds, state(q)).filter(r => r.type === 'event').map(r => r.id);
    assert.ok(ids.includes('dc-hiram-revelations'), q);
    assert.ok(!ids.some(id => id === 'dc-section-7'), q);
  }
  const od = searchResults(index, ds, state('공식 선언 2')).filter(r => r.type === 'event').map(r => r.id);
  assert.ok(od.includes('dc-priesthood-revelation-1978'));
});
