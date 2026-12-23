// F5 the first-visit guide 「사용법」 (js/core/guide.js): when it opens by itself, its copy on wide screens and
// phones, and where its box and leader lines go.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MENU, bodyText, mergeRequests, isTyping, GUIDE_KEY, isAppHash, shouldAutoShow, markSeen, guideSteps, stepAfter, unionRect, placeBox, leaderPath } from '../js/core/guide.js';

const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};
const throwing = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('QuotaExceededError'); } };

test('a plain first visit opens the guide; once seen, it does not', () => {
  assert.equal(shouldAutoShow('', store()), true);
  assert.equal(shouldAutoShow('#', store()), true);
  assert.equal(shouldAutoShow('', store({ [GUIDE_KEY]: '1' })), false);
  const s = store();
  markSeen(s);
  assert.equal(s.m.get(GUIDE_KEY), '1');
  assert.equal(shouldAutoShow('', s), false);
});

test('a first visit on a link shows what it links to, not the guide (and stays unseen)', () => {
  for (const h of ['#place=jerusalem', '#journey=paul-journey-2', '#view=schematic', '#temple=x', '#person=moses', '#hymn=2', '#saints=1-1', '#collections=ot', '#place=bethlehem&hymn=1', '#anything']) {
    assert.equal(isAppHash(h), true, h);
    const s = store();
    assert.equal(shouldAutoShow(h, s), false, h);
    assert.equal(s.m.has(GUIDE_KEY), false, h);
  }
  assert.equal(isAppHash(''), false);
  assert.equal(isAppHash(null), false);
});

test('storage that throws: shown (as a first visit), and marking it seen does not throw', () => {
  assert.equal(shouldAutoShow('', throwing), true);
  assert.equal(shouldAutoShow('', null), true);
  assert.equal(shouldAutoShow('#place=jerusalem', throwing), false);
  assert.doesNotThrow(() => markSeen(throwing));
  assert.doesNotThrow(() => markSeen(null));
});

test('the four steps, word for word (wide screens)', () => {
  const s = guideSteps(false);
  assert.deepEqual(s.map(x => x.title), ['목록과 검색', '연대 눈금자', '지도와 장소 카드', '바탕 지도와 겹쳐 보기']);
  assert.deepEqual(s.map(x => bodyText(x.body)), [
    '검색창에 장소·인물 이름이나 「행 17」 같은 성구, 「침례」 같은 주제를 넣어 찾습니다. 왼쪽 목록에서 여정과 장소를 바로 고를 수도 있습니다.',
    '시대 이름을 누르거나 양 끝을 끌어 좁히면 지도에는 그 시대의 장소와 여정만 남습니다. 막대를 누르면 그 여정이 열립니다.',
    '장소를 누르면 오른쪽에 카드가 열리고, 카드 속 인물 이름을 누르면 그 인물의 사건이 지도에 번호로 표시됩니다. 여정은 「여정 재생」으로 정거장을 차례로 지나며 거리와 고도도 함께 봅니다.',
    '지형과 위성 사진을 바꾸고, 옛 시대 경계와 오늘날의 성전을 겹쳐 봅니다. 몰몬경의 장소는 지도 왼쪽 「미 대륙 · 몰몬경 개략도」에서 봅니다.',
  ]);
  assert.deepEqual(s.map(x => x.points), [['search'], ['handle-start', 'handle-end'], ['place'], ['layers']]);
  assert.deepEqual(s.map(x => x.dashed), [[], [], [], []]);
});

test('phones: the same copy with the menu button\'s list, the sheet and the list\'s 「몰몬경 개략도」', () => {
  const d = guideSteps(false).map(x => bodyText(x.body));
  const steps = guideSteps(true);
  const m = steps.map(x => bodyText(x.body));
  assert.equal(m[0], d[0].replace('왼쪽 목록', '메뉴 목록'));
  assert.equal(m[1], d[1]);
  assert.equal(m[2], d[2].replace('오른쪽에 카드', '아래 시트에 카드'));
  assert.equal(m[3], '지형과 위성 사진을 바꾸고, 옛 시대 경계와 오늘날의 성전을 겹쳐 봅니다. 몰몬경의 장소는 메뉴 목록의 「몰몬경 개략도」에서 봅니다.');
  // the menu is the button's icon in the text (no glyph the font lacks), never a character
  assert.equal(steps[0].body.filter(p => p === MENU).length, 1);
  assert.equal(steps[3].body.filter(p => p === MENU).length, 1);
  assert.ok(steps.every(x => x.body.every(p => p === MENU || typeof p === 'string')));
  assert.ok(guideSteps(false).every(x => !x.body.includes(MENU)));
  assert.deepEqual(steps.map(x => x.title), guideSteps(false).map(x => x.title));
  // the menu button and the search box on the first step; the sheet's place shown dashed on the map step
  assert.deepEqual(steps[0].frames, ['list', 'search']);
  assert.deepEqual(steps[2].dashed, ['sheet']);
  assert.equal(steps[2].side, 'above');
});

test('the labels the copy names are the app\'s own', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('js/ui/browse/journey.js'), /text: '여정 재생'/);
  assert.match(read('js/ui/portal.js'), /'미 대륙 · 몰몬경 개략도'/);
  assert.match(read('js/main.js'), /text: '몰몬경 개략도'/);
  assert.match(read('js/ui/layers.js'), /text: '지형'/);
  assert.match(read('js/ui/layers.js'), /text: '위성'/);
});

test('stepping with the arrow keys stops at either end', () => {
  assert.equal(stepAfter(0, 4, 1), 1);
  assert.equal(stepAfter(3, 4, 1), null);
  assert.equal(stepAfter(0, 4, -1), null);
  assert.equal(stepAfter(2, 4, -1), 1);
});

test('unionRect', () => {
  assert.equal(unionRect([null]), null);
  assert.deepEqual(unionRect([{ left: 10, top: 5, right: 20, bottom: 15 }, null, { left: 0, top: 8, right: 12, bottom: 30 }]), { left: 0, top: 5, right: 20, bottom: 30 });
});

const view = { w: 1440, h: 900 };
const size = { w: 384, h: 200 };

test('placeBox: on the side asked, lined up, inside the view, never over the anchor', () => {
  const search = { left: 520, top: 10, right: 1080, bottom: 50 };
  const b = placeBox(search, size, view, { side: 'below', align: 'start', gap: 28, margin: 12 });
  assert.deepEqual(b, { x: 520, y: 78, side: 'below' });
  const layers = { left: 1355, top: 12, right: 1425, bottom: 46 };
  const l = placeBox(layers, size, view, { side: 'below', align: 'end' });
  assert.equal(l.x + size.w, 1425);
  const place = { left: 913, top: 533, right: 947, bottom: 567 };
  const p = placeBox(place, size, view, { side: 'right' });
  assert.equal(p.side, 'right');
  assert.ok(p.x >= place.right);
  assert.equal(p.y, Math.round(550 - size.h / 2));
});

test('placeBox: the other side when the first does not fit; centred with no side when neither does or no anchor', () => {
  const ruler = { left: 190, top: 780, right: 1420, bottom: 900 };
  const above = placeBox(ruler, size, view, { side: 'below' });
  assert.equal(above.side, 'above');
  assert.ok(above.y + size.h <= ruler.top);
  const nearRight = { left: 1300, top: 400, right: 1330, bottom: 430 };
  assert.equal(placeBox(nearRight, size, view, { side: 'right' }).side, 'left');
  assert.deepEqual(placeBox(null, size, view), { x: 528, y: 350, side: null });
  const huge = { left: 0, top: 100, right: 1440, bottom: 800 };
  assert.equal(placeBox(huge, size, view, { side: 'below' }).side, null);
});

test('placeBox on a phone: the box spans the width, below the top bar or above the sheet', () => {
  const phone = { w: 390, h: 844 };
  const box = { w: 374, h: 240 };
  const top = placeBox({ left: 10, top: 6, right: 380, bottom: 46 }, box, phone, { side: 'below', margin: 8, gap: 22 });
  assert.deepEqual([top.x, top.side], [8, 'below']);
  const ruler = placeBox({ left: 0, top: 730, right: 390, bottom: 844 }, box, phone, { side: 'above', margin: 8, gap: 22 });
  assert.equal(ruler.side, 'above');
  assert.ok(ruler.y + box.h <= 730);
});

test('leaderPath: straight across when it can, two bends halfway when not', () => {
  const box = { x: 520, y: 78, w: 384, h: 200 };
  // a target over the box: one straight line up to its bottom edge
  assert.deepEqual(leaderPath(box, 'below', { left: 600, top: 10, right: 700, bottom: 50 }), [[650, 78], [650, 50]]);
  // off to one side: leaves the box 18px in from its corner, bends halfway
  assert.deepEqual(leaderPath(box, 'below', { left: 1300, top: 10, right: 1340, bottom: 50 }), [[886, 78], [886, 64], [1320, 64], [1320, 50]]);
  // box above a ruler handle: from the box's bottom down to the handle's top
  const up = { x: 500, y: 500, w: 400, h: 200 };
  assert.deepEqual(leaderPath(up, 'above', { left: 189, top: 780, right: 211, bottom: 802 }), [[518, 700], [518, 740], [200, 740], [200, 780]]);
  // box right of a place: from its left edge to the ring's right side
  const right = { x: 1000, y: 450, w: 384, h: 200 };
  assert.deepEqual(leaderPath(right, 'right', { left: 913, top: 533, right: 947, bottom: 567 }), [[1000, 550], [947, 550]]);
});

test('wide screens: 「사용법」 in the top bar, just left of the layers button; phones leave it to the menu list', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('js/ui/topbar.js'), /el\('div', \{ class: 'top__r' \}, \[howtoSlot, layersSlot\]\)/);
  assert.match(read('js/main.js'), /top\.howtoSlot\.append\(howto\.link\('top__howto', \{ label: '사용법' \}\)\)/);
  const css = read('css/guide.css');
  const PHONE = '@media (max-width: 600px), (max-height: 500px) and (pointer: coarse) {';
  assert.ok(css.indexOf(PHONE) > 0);
  assert.match(css.slice(css.indexOf(PHONE)), /\.start__howto, \.top__howto \{ display: none; \}/);
  // the 「지도 설정·기호」 button's height and ink rule
  assert.match(css, /\.top__howto__b \{[^}]*height: 36px;[^}]*border: 1px solid var\(--ink\)/);
  assert.match(read('css/map.css'), /\.layers__btn \{[^}]*height: 36px;[^}]*border: 1px solid var\(--ink\)/);
});

test('mergeRequests: a tap while the first visit\'s guide is on its way keeps the first visit\'s end', () => {
  const ended = [];
  const auto = { auto: true, returnTo: null, onEnd: (r) => ended.push(['auto', r]) };
  const tap = { returnTo: 'row', before: 'close-list', onEnd: (r) => ended.push(['tap', r]) };
  const m = mergeRequests([auto, tap]);
  assert.equal(m.returnTo, 'row');
  assert.equal(m.before, 'close-list'); // the phone list closes only as the guide opens
  for (const end of m.ends) end('finish');
  assert.deepEqual(ended, [['auto', 'finish'], ['tap', 'finish']]);
  // the first visit gave up waiting (its start list opened): only the tap is left
  auto.live = false;
  assert.equal(mergeRequests([auto, tap]).ends.length, 1);
  assert.equal(mergeRequests([auto]), null);
  assert.equal(mergeRequests([]), null);
  // the first visit's own: no focus move while the reader types
  assert.equal(mergeRequests([{ focus: false }]).focus, false);
  assert.equal(mergeRequests([{}]).focus, true);
});

test('isTyping: text fields keep the focus, buttons and the page do not', () => {
  for (const n of [{ tagName: 'INPUT', type: 'search' }, { tagName: 'input' }, { tagName: 'TEXTAREA' }, { tagName: 'DIV', isContentEditable: true }]) assert.equal(isTyping(n), true, JSON.stringify(n));
  for (const n of [null, { tagName: 'BODY' }, { tagName: 'BUTTON' }, { tagName: 'INPUT', type: 'checkbox' }, { tagName: 'INPUT', type: 'range' }]) assert.equal(isTyping(n), false, JSON.stringify(n));
});
