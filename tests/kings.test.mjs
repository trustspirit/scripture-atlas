import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { kingStrip, stripKind, kingsErrors, yearLabel, spanLabel, spreadDots, namesIn, personEvents, etherGroups, eventAction, KINGS_FILE } from '../js/core/kings.js';
import { loadAllFromDisk } from './helpers.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const real = JSON.parse(readFileSync(`${root}${KINGS_FILE}`, 'utf8'));
const ev = (collection, y, patch = {}) => ({ id: 'e', collection, year: y === null ? null : [y, y], circa: true, refs: [], ...patch });
const src = { label: '교회 · 테스트', url: 'https://example.org/' };
const E = (id, row, from, to, more = {}) => ({ id, row, nameKo: id, from, to, refs: ['왕상 1:1'], source: src, ...more });
const mini = (entries) => ({
  sets: [{
    id: 'ot', collection: 'ot', mode: 'time', titleKo: 't', basisKo: 'b', sources: [src],
    rows: [{ id: 'k', labelKo: '왕', kind: 'king' }, { id: 'p', labelKo: '선지자', kind: 'prophet' }],
    entries,
  }],
});
const seg = (m, row, id) => m.rows.find(r => r.id === row).segments.find(s => s.id === id);

test('kings.json: valid, every set present', () => {
  assert.deepEqual(kingsErrors(real), []);
  assert.deepEqual(real.sets.map(s => s.id), ['ot', 'bom', 'jaredite']);
});

test('stripKind: OT only in the divided kingdom, BoM dated → bom, Ether undated → jaredite', () => {
  assert.equal(stripKind(ev('ot', -910)), 'ot');
  assert.equal(stripKind(ev('ot', -975)), 'ot');
  assert.equal(stripKind(ev('ot', -586)), 'ot');
  assert.equal(stripKind(ev('ot', -1015)), null);
  assert.equal(stripKind(ev('ot', -538)), null);
  assert.equal(stripKind(ev('ot', null)), null);
  assert.equal(stripKind(ev('nt', 30)), null);
  assert.equal(stripKind(ev('bom', -91)), 'bom');
  assert.equal(stripKind(ev('bom', null, { refs: ['이더 13:13–31'] })), 'jaredite');
  assert.equal(stripKind(ev('bom', null, { refs: ['니전 1:1'] })), null);
  assert.equal(stripKind(null), null);
});

test('elijah-carmel (약 BC 910): 아합 · 여호사밧 · 엘리야 now, window BC 935–875', () => {
  const m = kingStrip(ev('ot', -910), real);
  assert.equal(m.mode, 'time');
  assert.deepEqual(m.window, [-935, -875]);
  assert.equal(m.nowLabel, '약 BC 910');
  assert.deepEqual(m.current, { israel: ['ahab'], judah: ['jehoshaphat'], prophets: ['elijah'] });
  assert.deepEqual(m.ticks.map(t => t.label), ['BC 935', '920', '905', '890', '875']);
  assert.ok(Math.abs(m.nowX - 25 / 60) < 1e-9);
  // 아하시야 (BC 898–897) is a dot; 엘리사 sits beside 엘리야 in the same lane (no overlap)
  assert.equal(seg(m, 'israel', 'ahaziah-israel').dot, true);
  assert.equal(seg(m, 'israel', 'ahab').dot, false);
});

test('a Judah event under Hezekiah', () => {
  const m = kingStrip(ev('ot', -713), real); // 산헤립의 침공
  assert.deepEqual(m.current.judah, ['hezekiah']);
  assert.deepEqual(m.current.israel, []); // the northern kingdom fell in BC 721
  assert.ok(m.current.prophets.includes('isaiah') && m.current.prophets.includes('micah'));
  const p = m.rows.find(r => r.id === 'prophets');
  assert.ok(p.lanes >= 2, 'overlapping prophets take separate lanes');
  assert.notEqual(seg(m, 'prophets', 'isaiah').lane, seg(m, 'prophets', 'micah').lane);
});

test('a reign boundary year belongs to the successor; a one-year reign holds its own year', () => {
  const m = kingStrip(ev('ot', -897), real); // 엘리야가 하늘로 올라감
  assert.deepEqual(m.current.israel, ['jehoram-israel']);
  assert.deepEqual(kingStrip(ev('ot', -898), real).current.israel, ['ahaziah-israel']);
  // a prophet keeps his last year: 엘리야 at his translation (BC 897)
  assert.ok(m.current.prophets.includes('elijah') && m.current.prophets.includes('elisha'));
});

test('the last of a line keeps his last year: 호세아 at the fall of Samaria, 시드기야 at the fall of Jerusalem', () => {
  assert.deepEqual(kingStrip(ev('ot', -721, { id: 'fall-of-samaria' }), real).current.israel, ['hoshea-king']);
  assert.deepEqual(kingStrip(ev('ot', -587, { id: 'jerusalem-fall' }), real).current.judah, ['zedekiah']);
  assert.deepEqual(kingStrip(ev('ot', -587, { id: 'jeremiah-dungeon' }), real).current.judah, ['zedekiah']);
});

test('same-year successions follow the per-event overrides in the data', () => {
  const at = (id, y) => kingStrip(ev('ot', y, { id }), real);
  assert.deepEqual(at('josiah-megiddo', -609).current.judah, ['josiah']);
  assert.deepEqual(at('jerusalem-deportation', -598).current.judah, ['jehoiachin']);
  assert.deepEqual(at('exile-babylon', -598).current.judah, ['jehoiachin']);
  // with no override the year's successor holds it (여호야김 from BC 609)
  assert.deepEqual(at('other', -609).current.judah, ['jehoiakim']);
  // 이사야의 부름: the event's year (BC 740) follows another chronology; the strip sits at 웃시야's death (BC 758)
  const isa = at('isaiah-called', -740);
  assert.equal(isa.now, -758);
  assert.equal(isa.nowLabel, '약 BC 758');
  assert.deepEqual(isa.current.judah, ['uzziah']);
  assert.ok(isa.current.prophets.includes('isaiah'));
  assert.match(isa.nowNote, /BC 740/);
  assert.equal(at('josiah-megiddo', -609).nowNote, null, 'a note only when the year moved');
  // every override names an event that exists and entries of its own set
  const ds = loadAllFromDisk(root);
  const ids = new Set(ds.events.map(e => e.id));
  for (const set of real.sets) for (const o of set.overrides || []) assert.ok(ids.has(o.event), `${set.id}: no event ${o.event}`);
});

test('kingsErrors checks overrides', () => {
  const d = mini([E('a', 'k', -900, -850)]);
  d.sets[0].overrides = [{ event: 'x', current: ['nope'], refs: ['왕상 1:1'] }, { event: 'y', now: 0, refs: [] }];
  const errs = kingsErrors(d);
  assert.ok(errs.some(e => e.includes('unknown entry')));
  assert.ok(errs.some(e => e.includes('bad now')));
  assert.ok(errs.some(e => e.includes('bad refs')));
});

test('short reigns are dots; the window clamps at both ends of the data', () => {
  // toy reigns in BC 900–810 (inside the OT range): a, a one-year reign, b; one prophet in a single year
  const shift = (y) => y - 800;
  const d2 = mini([E('a', 'k', shift(-100), shift(-60)), E('short', 'k', shift(-60), shift(-59)), E('b', 'k', shift(-59), shift(-10)), E('pr', 'p', shift(-80), shift(-80))]);
  const start = kingStrip(ev('ot', shift(-98)), d2);
  assert.deepEqual(start.window, [shift(-100), shift(-40)], 'clamped to the first entry');
  const last = kingStrip(ev('ot', shift(-12)), d2);
  assert.deepEqual(last.window, [shift(-70), shift(-10)], 'clamped to the last entry');
  assert.equal(seg(start, 'k', 'short').dot, true);
  assert.equal(seg(start, 'p', 'pr').dot, true);
  assert.equal(seg(start, 'k', 'a').clipStart, false);
  // a reign running past the window's edge is clipped there
  assert.equal(seg(start, 'k', 'b').clipEnd, true);
  assert.equal(seg(start, 'k', 'b').x1, 1);
  assert.equal(seg(start, 'k', 'a').clipEnd, false);
  assert.equal(seg(last, 'k', 'a').clipStart, true);
  assert.equal(seg(last, 'k', 'a').x0, 0);
  assert.equal(kingStrip(ev('ot', shift(-5)), d2), null, 'after the last entry → null');
  assert.equal(kingStrip(ev('ot', shift(-120)), d2), null, 'before the first entry → null');
});

test('outside every set → null', () => {
  assert.equal(kingStrip(ev('ot', -1047), real), null);
  assert.equal(kingStrip(ev('nt', 30), real), null);
  assert.equal(kingStrip(ev('history', 1830), real), null);
  assert.equal(kingStrip(ev('ot', -910), null), null);
  assert.equal(kingStrip(ev('bom', null, { refs: ['모사 2:1'] }), real), null);
});

test('BoM under the judges: 대판사 니파이하, 앨마 이세 and 앰율레크, 기록은 앨마 이세', () => {
  const m = kingStrip(ev('bom', -82), real); // 앨마와 앰율레크가 앰몬아이하에서 가르침
  assert.equal(m.mode, 'time');
  assert.deepEqual(m.current.rulers, ['nephihah']);
  assert.ok(m.current.prophets.includes('alma-younger') && m.current.prophets.includes('amulek'));
  assert.deepEqual(m.current.keepers, ['keeper-alma']);
});

test('BoM: kings give way to judges about BC 91', () => {
  assert.deepEqual(kingStrip(ev('bom', -92), real).current.rulers, ['mosiah-2']);
  assert.deepEqual(kingStrip(ev('bom', -91), real).current.rulers, ['alma-judge']);
  // Lehi leaves Jerusalem: the window starts at the first entry
  const lehi = kingStrip(ev('bom', -600), real);
  assert.equal(lehi.window[0], -600);
  assert.equal(lehi.nowX, 0);
  // the axis crosses into AD without a year 0: BC 1 and AD 1 are one year apart
  const sign = kingStrip(ev('bom', 1), real);
  assert.ok(sign.ticks.some(t => t.label.startsWith('AD')) && sign.ticks.some(t => t.label.startsWith('BC')));
  assert.ok(sign.ticks.every(t => t.year !== 0));
  assert.deepEqual(sign.window, [-25, 36]);
  assert.deepEqual(sign.ticks.map(t => t.year), [-25, -10, 6, 21, 36]);
  assert.ok(Math.abs(sign.nowX - 25 / 60) < 1e-9, 'AD 1 is 25 years after BC 25, not 26');
});

test('Jaredites: sequence only, the king of the chapter is current', () => {
  const war = kingStrip(ev('bom', null, { refs: ['이더 13:13–31', '이더 14:1–31'] }), real);
  assert.equal(war.mode, 'sequence');
  assert.deepEqual(war.current.kings, ['coriantumr']);
  assert.equal(war.rows[0].segments.length, 5);
  assert.equal(war.moreAfter, 0);
  assert.ok(war.moreBefore > 0);
  assert.equal(war.rows[0].segments.at(-1).current, true);
  const babel = kingStrip(ev('bom', null, { refs: ['이더 1:33–37'] }), real);
  assert.deepEqual(babel.current.kings, ['jared']);
  assert.equal(babel.moreBefore, 0);
  const shelem = kingStrip(ev('bom', null, { refs: ['이더 3:1–6'] }), real);
  assert.deepEqual(shelem.current.kings, ['jared']);
  // a king in the middle: two before, two after, his own cell twice as wide
  const set = real.sets.find(s => s.id === 'jaredite');
  const mid = set.entries[10];
  const m = kingStrip(ev('bom', null, { refs: [mid.at] }), real);
  assert.deepEqual(m.current.kings, [mid.id]);
  assert.equal(m.rows[0].segments[2].id, mid.id);
  assert.equal(m.moreBefore, 8);
  assert.equal(m.moreAfter, set.entries.length - 13);
  const w = m.rows[0].segments.map(s => s.x1 - s.x0);
  assert.ok(Math.abs(w[2] - 2 * w[0]) < 1e-9);
  assert.ok(Math.abs(m.nowX - 0.5) < 1e-9);
});

test('every event the strip applies to gets a model with a current entry in some row', () => {
  const ds = loadAllFromDisk(root);
  let n = 0;
  for (const e of ds.events) {
    if (!stripKind(e)) continue;
    const m = kingStrip(e, real);
    assert.ok(m, `${e.id}: no strip`);
    assert.ok(Object.values(m.current).some(ids => ids.length), `${e.id}: nobody current`);
    const y = Array.isArray(e.year) ? e.year[0] : null;
    // a king row is never empty inside its dynasty's years
    if (m.setId === 'ot') {
      if (y <= -587) assert.equal(m.current.judah.length, 1, `${e.id}: no king of Judah`);
      if (y <= -721) assert.equal(m.current.israel.length, 1, `${e.id}: no king of Israel`);
    }
    if (m.setId === 'bom') {
      if (y >= -544 && y <= -92) assert.equal(m.current.rulers.length, 1, `${e.id}: no Nephite king`);
      // the record names no chief judge for BC 26–23 and BC 21–AD 1
      if (y >= -91 && y <= -26) assert.equal(m.current.rulers.length, 1, `${e.id}: no chief judge`);
      if (y <= 421) assert.equal(m.current.keepers.length, 1, `${e.id}: no record keeper`);
    }
    if (m.setId === 'jaredite') assert.equal(m.current.kings.length, 1);
    n++;
  }
  assert.ok(n > 60, `strips for ${n} events`);
});

test('labels', () => {
  assert.equal(yearLabel(-910), 'BC 910');
  assert.equal(yearLabel(34), 'AD 34');
  assert.equal(spanLabel(-918, -898), '약 BC 918–898');
  assert.equal(spanLabel(-929, -929), '약 BC 929');
  assert.equal(spanLabel(-6, 1), '약 BC 6–AD 1');
});

test('kingsErrors catches bad entries', () => {
  const bad = mini([E('a', 'k', -10, -20), E('a', 'zz', -10, -5, { refs: ['없는책 1:1'] }), { ...E('c', 'k', -5, -1), source: { label: 'x', url: 'y' } }]);
  const errs = kingsErrors(bad);
  assert.ok(errs.some(e => e.includes('bad years')));
  assert.ok(errs.some(e => e.includes('duplicate id')));
  assert.ok(errs.some(e => e.includes('unknown row')));
  assert.ok(errs.some(e => e.includes('bad refs')));
  assert.ok(errs.some(e => e.includes('bad source')));
});

test('dots closer than a tap target are spread apart, in order, inside the track', () => {
  assert.deepEqual(spreadDots([0.2, 0.5], 0.1), [0.2, 0.5]);
  const [a, b] = spreadDots([0.40, 0.42], 0.1);
  assert.ok(Math.abs((b - a) - 0.1) < 1e-9 && a < b);
  assert.ok(Math.abs((a + b) / 2 - 0.41) < 1e-9, 'around their middle');
  const edge = spreadDots([0.99, 1], 0.1);
  assert.ok(edge[1] <= 0.95 + 1e-9 && Math.abs(edge[1] - edge[0] - 0.1) < 1e-9, 'kept a half target inside');
  assert.deepEqual(spreadDots([0, 1], 0.1), [0.05, 0.95]);
  // 엘라 (BC 930–929) and 시므리 (BC 929): two dots, a target apart
  const m = kingStrip(ev('ot', -929), real);
  const ela = seg(m, 'israel', 'elah'), zimri = seg(m, 'israel', 'zimri');
  assert.ok(ela.dot && zimri.dot);
  assert.ok(zimri.x - ela.x >= 0.095 - 1e-9);
  // 오므리 (from BC 929) keeps its name clear of 시므리's dot; 바아사 (to BC 930) of 엘라's
  const omri = seg(m, 'israel', 'omri');
  assert.ok(omri.padStart > 0 && omri.x0 + omri.padStart >= zimri.x + 0.095 * 0.4 - 1e-9);
  const baasha = seg(m, 'israel', 'baasha');
  assert.ok(baasha.padEnd > 0 && baasha.x1 - baasha.padEnd <= ela.x - 0.095 * 0.4 + 1e-9);
  assert.equal(seg(m, 'israel', 'ahab').padStart, 0);
  // 스가랴 and 살룸 (BC 773–772)
  const z = kingStrip(ev('ot', -772), real);
  assert.ok(Math.abs(seg(z, 'israel', 'zechariah-israel').x - seg(z, 'israel', 'shallum').x) >= 0.095 - 1e-9);
});

test('prophets beyond two lanes fold into "+n"; the current ones always show', () => {
  const crowd = mini([E('k1', 'k', -900, -800), E('p1', 'p', -880, -830), E('p2', 'p', -878, -830), E('p3', 'p', -870, -870), E('p4', 'p', -868, -868), E('p5', 'p', -850, -850)]);
  const m = kingStrip(ev('ot', -850), crowd);
  const row = m.rows.find(r => r.id === 'p');
  assert.ok(row.lanes <= 3);
  assert.ok(row.segments.some(s => s.id === 'p5'), 'the current dot is shown');
  assert.ok(row.more.length > 0);
  assert.deepEqual(m.current.p.slice().sort(), ['p1', 'p2', 'p5']);
  const shown = new Set(row.segments.map(s => s.id));
  assert.ok(row.more.every(s => !shown.has(s.id)));
  // a name at the right edge is set to end there
  const edge = kingStrip(ev('ot', -805), mini([E('k1', 'k', -900, -800), E('긴이름의선지자', 'p', -802, -801)]));
  assert.equal(seg(edge, 'p', '긴이름의선지자').nameEnd, true);
});

test('namesIn: a name as a word, with its particles, not inside another name', () => {
  assert.ok(namesIn('아합이 갈멜 산에서', '아합'));
  assert.ok(namesIn('아합 왕의 군대', '아합'));
  assert.ok(namesIn('엘리야가 바알의 선지자들과', '엘리야'));
  assert.ok(!namesIn('아사랴가 왕이 되어', '아사', ['아사랴']));
  assert.ok(!namesIn('여호람의 아들', '람'));
  assert.ok(!namesIn('', '아합'));
});

test('personEvents: the same collection in the span, plus events that name the person', () => {
  const ot = real.sets.find(s => s.id === 'ot');
  const ds = loadAllFromDisk(root);
  const ahab = personEvents(ot, 'ahab', ds.events);
  assert.ok(ahab.length > 0);
  assert.ok(ahab.every(e => e.collection === 'ot'));
  assert.ok(ahab.some(e => e.id === 'elijah-carmel'));
  const ys = ahab.map(e => e.year[0]);
  assert.deepEqual(ys, ys.slice().sort((a, b) => a - b), 'in time order');
  // an event outside the span is listed only when it names him (아합의 죽음 at Ramoth-gilead, BC 897)
  for (const e of ahab) {
    const inSpan = e.year[0] >= -918 && e.year[0] <= -898;
    assert.ok(inSpan || namesIn(`${e.title} ${e.text || ''}`, '아합'), e.id);
  }
  // a span with nothing in it, and a name in no event: empty
  const toy = { ...ot, entries: [E('x', 'k', -1200, -1190, { nameKo: '없는왕' })] };
  assert.deepEqual(personEvents(toy, 'x', ds.events), []);
  assert.deepEqual(personEvents(ot, 'no-such-id', ds.events), []);
});

test('etherGroups: the events told in Ether, king by king in the book\'s order', () => {
  const set = real.sets.find(s => s.id === 'jaredite');
  const ds = loadAllFromDisk(root);
  const groups = etherGroups(set, ds.events);
  assert.ok(groups.length >= 2);
  const order = set.entries.map(e => e.id);
  const idx = groups.map(g => order.indexOf(g.entry.id));
  assert.deepEqual(idx, idx.slice().sort((a, b) => a - b));
  assert.equal(groups[0].entry.id, 'jared');
  assert.equal(groups.at(-1).entry.id, 'coriantumr');
  assert.ok(groups.every(g => g.events.length && g.events.every(e => (e.refs || []).some(r => r.startsWith('이더')))));
});

test('eventAction: a place is a #place link (pushed like 함께 보기); no place → its first ref', () => {
  assert.deepEqual(eventAction({ placeId: 'samaria' }), { href: '#place=samaria' });
  assert.deepEqual(eventAction({ placeId: 'land-of-melek' }), { href: '#place=land-of-melek' });
  const out = eventAction({ placeId: null, refs: ['왕하 17:6'] });
  assert.ok(out.url && out.url.startsWith('https://'));
  assert.equal(eventAction({ refs: [] }), null);
});

test('every dot and short bar of every strip has a 24px target clear of its neighbours\'', () => {
  const ds = loadAllFromDisk(root);
  const gap = 0.095;
  let rows = 0, targets = 0;
  for (const e of ds.events) {
    if (!stripKind(e)) continue;
    const m = kingStrip(e, real);
    if (!m || m.mode !== 'time') continue;
    for (const row of m.rows) {
      if (row.kind === 'prophet') continue;
      rows++;
      const t = row.segments.filter(s => s.hit !== null);
      assert.ok(row.segments.every(s => !(s.dot || s.x1 - s.x0 < 2 * gap) || s.hit !== null), `${e.id}/${row.id}: a short one without a target`);
      // each has its own target, inside the track
      for (const s of t) {
        assert.ok(Number.isFinite(s.hit), `${e.id}/${s.id}: no target`);
        assert.ok(s.hit >= gap / 2 - 1e-9 && s.hit <= 1 - gap / 2 + 1e-9, `${e.id}/${s.id}: target cut at the edge`);
        targets++;
      }
      // no two targets overlap
      const hs = t.map(s => s.hit).sort((a, b) => a - b);
      hs.forEach((h, i) => { if (i) assert.ok(h - hs[i - 1] >= gap - 1e-9, `${e.id}/${row.id}: targets overlap`); });
      // a longer bar keeps a target's width that no target covers
      for (const s of row.segments.filter(x => !t.includes(x))) {
        const cuts = hs.map(h => [h - gap / 2, h + gap / 2]).filter(([a, b]) => b > s.x0 && a < s.x1)
          .map(([a, b]) => [Math.max(a, s.x0), Math.min(b, s.x1)]).sort((p, q) => p[0] - q[0]);
        let free = 0, at = s.x0;
        for (const [a, b] of cuts) { free = Math.max(free, a - at); at = Math.max(at, b); }
        free = Math.max(free, s.x1 - at);
        assert.ok(free >= gap - 1e-9, `${e.id}/${s.id}: covered by its neighbours' targets`);
      }
    }
  }
  assert.ok(rows > 100 && targets > 50, `${rows} rows, ${targets} targets`);
  // Carmel: 바아사 (cut by the window to a short bar) and 엘라's dot each keep their own target
  const carmel = kingStrip(ev('ot', -910), real);
  const baasha = seg(carmel, 'israel', 'baasha'), ela = seg(carmel, 'israel', 'elah');
  assert.ok(baasha.hit !== null && Math.abs(ela.hit - baasha.hit) >= gap - 1e-9);
});
