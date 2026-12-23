import test from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PERIODS, spanOf, inSpan, whenText, compareEvents, chronoErrors } from '../js/core/chrono.js';
import { buildIndex, placeItems, visibleJourneys } from '../js/core/query.js';
import { personStops, peopleRows, comparePeople } from '../js/core/people.js';
import { loadAllFromDisk } from './helpers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ds = loadAllFromDisk(root);
const index = buildIndex(ds);
const order = (...events) => [...events].sort(compareEvents).map(e => e.id);
const ev = (id, year, refs, more = {}) => ({ id, collection: 'ot', year, refs, title: id, ...more });

test('events go by the year they begin', () => {
  assert.deepEqual(order(ev('b', [-1000, -990], ['삼하 1:1']), ev('a', [-1050, -900], ['삼하 9:1'])), ['a', 'b']);
});

test('events that begin in one year go by chapter and verse in their book', () => {
  assert.deepEqual(order(ev('endor-after', [-1055, -1055], ['삼상 31:1–6']), ev('endor', [-1055, -1055], ['삼상 28:3–25']), ev('early', [-1055, -1055], ['삼상 28:1'])), ['early', 'endor', 'endor-after']);
});

test('chapters are compared as numbers', () => {
  assert.deepEqual(order(ev('ten', [1, 1], ['행 10:1']), ev('nine', [1, 1], ['행 9:30'])), ['nine', 'ten']);
});

test('`at` names the verse to stand at when the first reference is not the event’s place in the story, in another book too', () => {
  assert.deepEqual(order(ev('rome', [59, 61], ['행 28:14–31'], { at: '행 28:16' }), ev('appii', [59, 59], ['행 28:15'])), ['appii', 'rome']);
  const y = [-1488, -1488];
  assert.deepEqual(order(ev('vision', y, ['모세 1:1–2'], { at: '출 3:11' }), ev('return', y, ['출 4:18']), ev('bush', y, ['출 3:1–10'])), ['bush', 'vision', 'return']);
});

test('the four Gospels are one account: seq orders them across books', () => {
  const g = (id, refs, seq) => ev(id, [33, 33], refs, { collection: 'nt', seq });
  assert.deepEqual(order(g('mite', ['막 12:41–44'], 8023), g('lazarus', ['요 11:1–45'], 7041), g('entry', ['마 21:1–13'], 8006), ev('acts', [33, 33], ['행 1:9'])), ['lazarus', 'entry', 'mite', 'acts']);
});

test('Moses tells the time of Genesis: Enoch comes before the Flood', () => {
  const e = (id, refs, more) => ev(id, null, refs, { period: 'early', ...more });
  assert.deepEqual(order(e('flood', ['창 6:13–22']), e('enoch', ['모세 6:26–37']), e('eden', ['창 2:8–17'])), ['eden', 'enoch', 'flood']);
});

test('an undated event stands where its period begins; one without a period comes last', () => {
  const samson = ev('samson', null, ['삿 13:2'], { period: 'judges' });
  assert.deepEqual(order(ev('job', null, ['욥 1:1']), ev('saul', [-1095, -1095], ['삼상 10:1']), samson, ev('jericho', [-1447, -1447], ['수 6:1'])), ['jericho', 'samson', 'saul', 'job']);
});

test('Church history keeps the order given when only the year is known', () => {
  const h = (id, more) => ev(id, [1830, 1830], ['교성 20'], { collection: 'history', ...more });
  assert.deepEqual(order(h('b'), h('a')), ['b', 'a']);
  assert.deepEqual(order(h('july', { seq: 700 }), h('april', { seq: 406 })), ['april', 'july']);
});

test('the filter takes an undated item by its period, and leaves out one with none', () => {
  const samson = ev('samson', null, [], { period: 'judges' });
  const job = ev('job', null, []);
  assert.equal(inSpan(samson, [-1300, -1200]), true);
  assert.equal(inSpan(samson, [1830, 1850]), false);
  assert.equal(inSpan(samson, null), true);
  assert.equal(inSpan(job, null), true);
  assert.equal(inSpan(job, [1830, 1850]), false);
  assert.equal(inSpan(ev('x', [30, 33], []), [33, 40]), true);
  assert.deepEqual(spanOf(samson), PERIODS.judges.years);
});

test('an undated item says its period instead of a year that no source gives', () => {
  assert.equal(whenText(ev('samson', null, [], { period: 'judges' })), '사사 시대');
  assert.equal(whenText(ev('patmos', null, [], { period: 'apostles' })), '연대 미상');
  assert.equal(whenText(ev('job', null, [])), '연대 미상');
  assert.equal(whenText(ev('x', [-1446, -1446], [], { circa: true })), 'BC 1446년경');
});

test('chronoErrors: a period is known and only for undated items; seq is a whole number; at is a reference', () => {
  assert.deepEqual(chronoErrors('event a', { year: null, period: 'judges', seq: 3 }), []);
  assert.equal(chronoErrors('event a', { year: null, period: 'nope' }).length, 1);
  assert.equal(chronoErrors('event a', { year: [1, 1], period: 'judges' }).length, 1);
  assert.equal(chronoErrors('event a', { year: [1, 1], seq: 1.5 }).length, 1);
  assert.deepEqual(chronoErrors('event a', { year: [1, 1], at: '행 28:16' }), []);
  assert.equal(chronoErrors('event a', { year: [1, 1], at: '없는책 1:1' }).length, 1);
});

// ---------- the atlas itself ----------
const steps = (id) => personStops(ds.people.find(p => p.id === id), index, ds.schematics[0]).map(s => s.event.id);
const before = (list, a, b) => { assert.ok(list.includes(a) && list.includes(b), `${a}, ${b}`); assert.ok(list.indexOf(a) < list.indexOf(b), `${a} before ${b}`); };

test('on disk: the Savior’s life in the order of the Church’s harmony of the Gospels', () => {
  const s = steps('jesus-christ');
  const life = ['jesus-birth', 'shepherds-bethlehem', 'presentation-simeon-anna', 'wise-men', 'flight-to-egypt', 'return-to-nazareth', 'jesus-temple-age-twelve',
    'baptism-of-jesus', 'temptation-in-wilderness', 'first-disciples-bethabara', 'water-into-wine', 'nicodemus', 'samaritan-woman', 'noblemans-son', 'rejected-at-nazareth',
    'calling-fishermen', 'twelve-called', 'sermon-on-the-mount', 'widow-of-nain', 'mary-magdalene-galilee', 'calming-the-storm', 'gerasene-demoniac', 'jairus-daughter',
    'feeding-five-thousand', 'walking-on-water', 'bread-of-life', 'syrophoenician-woman', 'peters-testimony', 'transfiguration', 'seventy-sent', 'feast-of-tabernacles',
    'healing-at-siloam', 'mary-and-martha', 'solomons-porch', 'lazarus-raised', 'ten-lepers', 'rich-young-ruler', 'bartimaeus', 'zacchaeus', 'anointing-at-bethany', 'triumphal-entry',
    'widows-mite', 'olivet-discourse', 'last-supper', 'gethsemane-prayer', 'jesus-before-caiaphas', 'jesus-before-pilate', 'crucifixion', 'jesus-burial', 'resurrection',
    'road-to-emmaus', 'risen-lord-sea-of-tiberias', 'great-commission', 'ascension'];
  for (let i = 1; i < life.length; i++) before(s, life[i - 1], life[i]);
});

test('on disk: births come before deaths, and what the text tells first comes first', () => {
  before(steps('samuel'), 'samuel-born-ramah', 'samuel-called-shiloh');
  before(steps('samuel'), 'samuel-called-shiloh', 'saul-chosen-mizpeh');
  before(steps('saul-king'), 'saul-endor', 'saul-gilboa');
  before(steps('enoch'), 'enoch-called', 'cainan-land-of-promise');
  before(steps('zedekiah'), 'jeremiah-dungeon', 'zedekiah-riblah');
  before(steps('zedekiah'), 'zedekiah-consults-jeremiah', 'zedekiah-riblah');
  before(steps('paul'), 'epistle-to-titus', 'second-epistle-to-timothy');
  before(steps('moses'), 'moses-burning-bush', 'moses-vision-mountain');
  before(steps('paul'), 'paul-in-arabia', 'paul-flees-damascus');
  before(steps('paul'), 'epistle-to-galatians', 'epistle-to-romans');
  before(steps('paul'), 'epistle-to-colossians', 'epistle-to-ephesians');
  before(steps('abraham'), 'abraham-jershon-altar', 'abraham-shechem');
  before(steps('abraham'), 'abraham-urim-stars', 'abraham-egypt');
  before(steps('david'), 'davids-lament', 'david-hebron');
  before(steps('peter'), 'twelve-called', 'transfiguration');
  before(steps('joseph-smith'), 'dc-king-follett-discourse', 'dc-carthage-martyrdom');
  before(steps('brigham-young'), 'dc-pioneers-fort-laramie', 'dc-salt-lake-arrival');
});

test('on disk: within one book no event that begins later in the text comes first in the same year', () => {
  const pos = (e) => { const m = /^(\S+) (\d+)(?::(\d+))?/.exec((e.refs || [])[0] || ''); return m && { book: m[1], at: Number(m[2]) * 1000 + Number(m[3] || 0) }; };
  const wrong = [];
  for (const p of ds.people) {
    const s = personStops(p, index, ds.schematics[0]).map(x => x.event).filter(e => e.collection !== 'history');
    for (let i = 1; i < s.length; i++) {
      const [a, b] = [s[i - 1], s[i]];
      const [pa, pb] = [pos(a), pos(b)];
      if (a.seq !== undefined || b.seq !== undefined || a.at || b.at || !pa || !pb || pa.book !== pb.book) continue;
      if (spanOf(a) && spanOf(b) && spanOf(a)[0] === spanOf(b)[0] && pa.at > pb.at) wrong.push(`${p.id}: ${a.id} → ${b.id}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('on disk: every Gospel event has its row in the harmony', () => {
  const missing = ds.events.filter(e => e.collection === 'nt' && /^(마|막|눅|요) /.test((e.refs || [])[0] || '') && !Number.isInteger(e.seq)).map(e => e.id);
  assert.deepEqual(missing, []);
});

test('on disk: place cards follow the same order', () => {
  const st = { collections: new Set(ds.collections.map(c => c.id)), yearRange: null, query: '' };
  const at = (id) => placeItems(index, id, st).events.map(e => e.id);
  before(at('bethany'), 'lazarus-raised', 'anointing-at-bethany');
  before(at('shiloh'), 'hannah-prays-shiloh', 'ark-from-shiloh');
  before(at('babylon'), 'writing-on-the-wall', 'return-decree');
});

test('on disk: the 인물 tab begins with Adam, and the Judges stand before the kings', () => {
  const ot = peopleRows(ds.people, new Set(['ot']), ['ot'], comparePeople(index))[0].items.map(p => p.id);
  for (const [a, b] of [['adam', 'enoch'], ['enoch', 'noah'], ['noah', 'abraham'], ['joshua', 'deborah'], ['deborah', 'gideon'], ['gideon', 'samson'], ['samson', 'ruth'], ['ruth', 'hannah'], ['hannah', 'saul-king'], ['saul-king', 'solomon']]) before(ot, a, b);
  assert.equal(ot[0], 'adam');
});

test('on disk: nothing of the Judges or of John’s Revelation shows in the Restoration, and only Job is without a period', () => {
  const late = ds.events.filter(e => !e.year && inSpan(e, [1830, 2026])).map(e => e.id);
  assert.deepEqual(late, []);
  const st = { collections: new Set(ds.collections.map(c => c.id)), yearRange: [1900, 2000], query: '' };
  assert.deepEqual(visibleJourneys(index, ds, st).filter(j => !j.year).map(j => j.id), []);
  assert.deepEqual([...ds.events, ...ds.journeys].filter(x => !x.year && !x.period).map(x => x.id), ['job-uz']);
});

test('on disk: no occurrence is told twice (same title, place and years)', () => {
  const seen = new Map();
  for (const e of ds.events) {
    const k = [e.title, e.placeId, e.year].join('|');
    assert.ok(!seen.has(k), `${seen.get(k)} and ${e.id}`);
    seen.set(k, e.id);
  }
});

test('on disk: Church history events of one year on one list all have a day (seq), or none has', () => {
  const lists = [...ds.people.map(p => [p.id, p.eventIds.map(id => index.eventById.get(id))]), ...index.eventsByPlace];
  for (const [name, list] of lists) {
    const years = new Map();
    for (const e of list) if (e.collection === 'history' && e.year) years.set(e.year[0], [...(years.get(e.year[0]) || []), e]);
    for (const [y, es] of years) {
      const without = es.filter(e => e.seq === undefined).map(e => e.id);
      assert.ok(!without.length || without.length === es.length, `${name} ${y}: no seq on ${without}`);
    }
  }
});

test('on disk: the journeys of each list stand in time order, the undated ones in their period', () => {
  const st = { collections: new Set(ds.collections.map(c => c.id)), yearRange: null, query: '' };
  const all = visibleJourneys(index, ds, st);
  assert.equal(all.length, ds.journeys.length);
  for (const c of ds.collections) {
    const starts = all.filter(j => j.collection === c.id && whenText(j) !== '연대 미상').map(j => spanOf(j)[0]);
    assert.deepEqual(starts, [...starts].sort((a, b) => a - b), c.id);
  }
  const ids = all.map(j => j.id);
  // within the one period of the Judges, the order the text tells them in: 사사기, 룻기, 사무엘상
  const judges = ['ot-gideon', 'ot-ruth', 'ot-ark-journey', 'ot-samuel-circuit'];
  assert.deepEqual(ids.filter(id => judges.includes(id)), judges);
  // one of no known date is not set among those that have theirs
  assert.ok(ids.includes('paul-to-rome') && ids.indexOf('nt-seven-churches') > ids.indexOf('paul-to-rome'), 'after Paul, before the century is out');
  // a place's card lists its journeys the same way
  const card = placeItems(index, 'jerusalem', st).journeys.map(j => ids.indexOf(j.id));
  assert.ok(card.length > 5);
  assert.deepEqual(card, [...card].sort((a, b) => a - b));
});
