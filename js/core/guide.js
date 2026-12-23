// F5 the first-visit guide (「사용법」): four coachmarks over the live UI, shown once on a plain first visit
// and again from 「사용법 다시 보기」. Pure, no DOM: whether it shows by itself, its steps and their copy per
// layout, and where its box and leader lines go. js/ui/guide.js draws it; js/ui/howto.js starts it.

/** localStorage key: '1' once the guide was finished, skipped or closed. */
export const GUIDE_KEY = 'atlas.guide.seen';

/** Any app hash (#place=, #journey=, #view=, #temple=, #person=, #hymn=, #saints=, collections=, …). */
export const isAppHash = (hash) => String(hash || '').replace(/^#/, '').trim() !== '';

/**
 * Whether the guide opens by itself: a first visit with nothing linked. A visit that arrives on a link
 * shows what it links to (and is not marked seen, so a later plain visit still shows the guide); storage
 * that cannot be read counts as a first visit (shown once in this page, as the start panel is).
 */
export function shouldAutoShow(hash, storage) {
  if (isAppHash(hash)) return false;
  try {
    return !storage || storage.getItem(GUIDE_KEY) !== '1';
  } catch {
    return true;
  }
}

/** Remembers the guide as seen; storage that cannot be written is left alone (it only shows again next visit). */
export function markSeen(storage) {
  try { if (storage) storage.setItem(GUIDE_KEY, '1'); } catch { /* private mode, storage full */ }
}

/**
 * The steps, for wide screens or phones (`mobile`). Each: `title`, `body` (the copy: text runs and MENU), `frames` (targets
 * framed with a 2px ink line), `points` (targets the leader lines run to; 'place' is the map's sample place,
 * marked with a ring and cross ticks), `dashed` (framed with a dashed line: where something will open),
 * `side` / `align` (where the box goes, js/core/guide.js placeBox). Target names are read by js/ui/guide.js.
 */
export function guideSteps(mobile) {
  // phones name the list by the top bar's menu button: drawn as that button's icon (js/ui/guide.js), read 「메뉴」
  const list = mobile ? [MENU, ' 목록'] : ['왼쪽 목록'];
  return [
    {
      id: 'find',
      title: '목록과 검색',
      body: ['검색창에 장소·인물 이름이나 「행 17」 같은 성구, 「침례」 같은 주제를 넣어 찾습니다. ', ...list, '에서 여정과 장소를 바로 고를 수도 있습니다.'],
      frames: mobile ? ['list', 'search'] : ['search'],
      points: mobile ? ['list', 'search'] : ['search'],
      side: 'below', align: mobile ? 'center' : 'start',
    },
    {
      id: 'ruler',
      title: '연대 눈금자',
      body: ['시대 이름을 누르거나 양 끝을 끌어 좁히면 지도에는 그 시대의 장소와 여정만 남습니다. 막대를 누르면 그 여정이 열립니다.'],
      frames: ['ruler'],
      points: ['handle-start', 'handle-end'],
      side: 'above', align: 'center',
    },
    {
      id: 'map',
      title: '지도와 장소 카드',
      body: [`장소를 누르면 ${mobile ? '아래 시트에' : '오른쪽에'} 카드가 열리고, 카드 속 인물 이름을 누르면 그 인물의 사건이 지도에 번호로 표시됩니다. 여정은 「여정 재생」으로 정거장을 차례로 지나며 거리와 고도도 함께 봅니다.`],
      frames: [],
      points: ['place'],
      dashed: mobile ? ['sheet'] : [],
      side: mobile ? 'above' : 'right', align: 'center',
    },
    {
      id: 'layers',
      title: '바탕 지도와 겹쳐 보기',
      body: ['지형과 위성 사진을 바꾸고, 옛 시대 경계와 오늘날의 성전을 겹쳐 봅니다. 몰몬경의 장소는 ', ...(mobile ? [MENU, ' 목록의 「몰몬경 개략도」'] : ['지도 왼쪽 「미 대륙 · 몰몬경 개략도」']), '에서 봅니다.'],
      frames: ['layers'],
      points: ['layers'],
      side: 'below', align: mobile ? 'center' : 'end',
    },
  ].map(s => ({ dashed: [], ...s }));
}

/** In a step's `body` (a list of text runs): the top bar's menu button, drawn as its icon and read 「메뉴」. */
export const MENU = Object.freeze({ icon: 'menu', text: '메뉴' });

/** A step's body as plain text (the menu button read as 「메뉴」). */
export const bodyText = (body) => body.map(p => (typeof p === 'string' ? p : p.text)).join('');

/** The step after `i` for a key (ArrowRight / ArrowLeft), or null at either end. */
export function stepAfter(i, n, dir) {
  const j = i + dir;
  return j >= 0 && j < n ? j : null;
}

/** The smallest rect holding all of `rects` ({left, top, right, bottom}); null for none. */
export function unionRect(rects) {
  const rs = rects.filter(Boolean);
  if (!rs.length) return null;
  return {
    left: Math.min(...rs.map(r => r.left)), top: Math.min(...rs.map(r => r.top)),
    right: Math.max(...rs.map(r => r.right)), bottom: Math.max(...rs.map(r => r.bottom)),
  };
}

const OPPOSITE = { below: 'above', above: 'below', right: 'left', left: 'right' };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Where the box (`size` {w, h}) goes beside `anchor` (the rect of what it points at) in a view `view` {w, h}:
 * on `side`, else the opposite side, `gap` px off it and `margin` px inside the view, never over the anchor.
 * `align` ('start' | 'center' | 'end') lines it up with the anchor along that side. No anchor, or no side
 * where it fits: centred in the view, `side` null. Returns {x, y, side}.
 */
export function placeBox(anchor, size, view, { side = 'below', align = 'center', gap = 28, margin = 12 } = {}) {
  const centre = { x: Math.round((view.w - size.w) / 2), y: Math.round((view.h - size.h) / 2), side: null };
  if (!anchor) return centre;
  for (const s of [side, OPPOSITE[side]]) {
    const vertical = s === 'below' || s === 'above';
    if (vertical) {
      const y = s === 'below' ? anchor.bottom + gap : anchor.top - gap - size.h;
      if (y < margin || y + size.h > view.h - margin) continue;
      const x0 = align === 'start' ? anchor.left : align === 'end' ? anchor.right - size.w : (anchor.left + anchor.right - size.w) / 2;
      return { x: Math.round(clamp(x0, margin, view.w - margin - size.w)), y: Math.round(y), side: s };
    }
    const x = s === 'right' ? anchor.right + gap : anchor.left - gap - size.w;
    if (x < margin || x + size.w > view.w - margin) continue;
    const y0 = align === 'start' ? anchor.top : align === 'end' ? anchor.bottom - size.h : (anchor.top + anchor.bottom - size.h) / 2;
    return { x: Math.round(x), y: Math.round(clamp(y0, margin, view.h - margin - size.h)), side: s };
  }
  return centre;
}

/**
 * A leader line from the box (`box` {x, y, w, h}, on `side` of its targets) to `target` (a rect): points
 * [x, y] of an orthogonal line — straight when the target lies across from the box, else with two bends
 * halfway between them. It leaves the box `inset` px in from its corners and ends on the target's near edge.
 */
export function leaderPath(box, side, target, { inset = 18 } = {}) {
  const cx = (target.left + target.right) / 2;
  const cy = (target.top + target.bottom) / 2;
  if (side === 'below' || side === 'above') {
    const y0 = side === 'below' ? box.y : box.y + box.h;
    const y1 = side === 'below' ? target.bottom : target.top;
    const x0 = clamp(cx, box.x + inset, box.x + box.w - inset);
    if (Math.abs(x0 - cx) < 1) return [[cx, y0], [cx, y1]];
    const mid = (y0 + y1) / 2;
    return [[x0, y0], [x0, mid], [cx, mid], [cx, y1]];
  }
  const x0 = side === 'right' ? box.x : box.x + box.w;
  const x1 = side === 'right' ? target.right : target.left;
  const y0 = clamp(cy, box.y + inset, box.y + box.h - inset);
  if (Math.abs(y0 - cy) < 1) return [[x0, cy], [x1, cy]];
  const mid = (x0 + x1) / 2;
  return [[x0, y0], [mid, y0], [mid, cy], [x1, cy]];
}

/**
 * The guide asked to open while its module is on its way, perhaps more than once (the first visit's own, then
 * a 「사용법 다시 보기」 tap): `requests` [{auto, returnTo, before, onEnd, live}], oldest first. What opens once
 * it is in: the latest live request's focus target and `before` (the phone list closes only then), and every
 * live request's `onEnd` (the first visit's deferred start list is not lost to a later tap). Null: none is live.
 */
export function mergeRequests(requests) {
  const live = requests.filter(r => r && r.live !== false);
  if (!live.length) return null;
  const last = live[live.length - 1];
  return { returnTo: last.returnTo || null, before: last.before || null, ends: live.map(r => r.onEnd).filter(Boolean), focus: last.focus !== false };
}

/** Whether `node` ({tagName, isContentEditable, type}) is a field being typed in: the guide then leaves the focus there. */
export function isTyping(node) {
  if (!node) return false;
  if (node.isContentEditable) return true;
  const tag = String(node.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag !== 'INPUT') return false;
  return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'file', 'color', 'image'].includes(String(node.type || 'text').toLowerCase());
}
