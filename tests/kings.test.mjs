import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { kingStrip, stripKind, kingsErrors, yearLabel, spanLabel, KINGS_FILE } from '../js/core/kings.js';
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
  assert.equal(seg(m, 'israel', 'ahab').link.type, 'range');
  assert.deepEqual(seg(m, 'israel', 'ahab').link.yearRange, [-918, -898]);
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
  const mid = kingStrip(ev('ot', shift(-30)), d2);
  assert.equal(seg(mid, 'k', 'b').clipEnd, false);
  assert.equal(seg(mid, 'k', 'b').x1 <= 1, true);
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
  assert.equal(seg(m, 'rulers', 'nephihah').link.collection, 'bom');
});

test('BoM: kings give way to judges about BC 91', () => {
  assert.deepEqual(kingStrip(ev('bom', -92), real).current.rulers, ['mosiah-2']);
  assert.deepEqual(kingStrip(ev('bom', -91), real).current.rulers, ['alma-judge']);
  // Lehi leaves Jerusalem: the window starts at the first entry
  const lehi = kingStrip(ev('bom', -600), real);
  assert.equal(lehi.window[0], -600);
  assert.equal(lehi.nowX, 0);
  // the axis crosses into AD without a year 0
  const sign = kingStrip(ev('bom', 1), real);
  assert.ok(sign.ticks.some(t => t.label.startsWith('AD')) && sign.ticks.some(t => t.label.startsWith('BC')));
});

test('Jaredites: sequence only, the king of the chapter is current', () => {
  const war = kingStrip(ev('bom', null, { refs: ['이더 13:13–31', '이더 14:1–31'] }), real);
  assert.equal(war.mode, 'sequence');
  assert.deepEqual(war.current.kings, ['coriantumr']);
  assert.equal(war.rows[0].segments.length, 7);
  assert.equal(war.moreAfter, 0);
  assert.ok(war.moreBefore > 0);
  assert.equal(war.rows[0].segments.at(-1).current, true);
  assert.deepEqual(war.rows[0].segments.at(-1).link, { type: 'query', collection: 'bom', query: '코리앤투머' });
  const babel = kingStrip(ev('bom', null, { refs: ['이더 1:33–37'] }), real);
  assert.deepEqual(babel.current.kings, ['jared']);
  assert.equal(babel.moreBefore, 0);
  const shelem = kingStrip(ev('bom', null, { refs: ['이더 3:1–6'] }), real);
  assert.deepEqual(shelem.current.kings, ['jared']);
  // a king with no event of his own is shown but not linked
  assert.equal(babel.rows[0].segments.find(s => s.id === 'orihah').link, null);
});

test('every event the strip applies to gets a model with a current entry in some row', () => {
  const ds = loadAllFromDisk(root);
  let n = 0;
  for (const e of ds.events) {
    if (!stripKind(e)) continue;
    const m = kingStrip(e, real);
    assert.ok(m, `${e.id}: no strip`);
    assert.ok(Object.values(m.current).some(ids => ids.length), `${e.id}: nobody current`);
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
