// F5 the guide's coachmarks (d1 「동판 지도책」): a paper box with the cartouche's double ink rule, its target
// framed in ink and a thin leader line to it, over the live UI — no scrim, and nothing in the app changes (no
// card opens, the hash stays): it only points. Loaded on first use by js/ui/howto.js (dynamic import).
// The steps, their copy and the geometry are js/core/guide.js; this module reads the targets' boxes off the
// page (and the sample place's point off the map, through the facade) and draws.
// Keyboard: the focus moves into the box and Tab stays there, ←/→ step, Esc closes (as 건너뛰기); on close
// the focus goes back where it was. A step change is said politely.
import { guideSteps, isTyping, stepAfter, unionRect, placeBox, leaderPath } from '../core/guide.js';
import { screenPoint, onMapMove } from '../map/facade.js';
import { el, svgEl } from './dom.js';
import { mapPadding } from './layout.js';
import { isMobile } from '../env.js';
import { LIST_ICON } from './topbar.js';

const FOCUSABLE = 'button:not([disabled]):not([hidden])';
const $ = (sel) => document.querySelector(sel);
/** The page's parts a step points at (js/core/guide.js target names). */
const TARGETS = {
  search: () => $('#topbar .search'),
  list: () => $('#topbar .list-btn'),
  ruler: () => $('#ruler .r-body'),
  'handle-start': () => $('#ruler .r-handle--start'),
  'handle-end': () => $('#ruler .r-handle--end'),
  layers: () => $('.layers__btn'),
  sheet: () => $('#sheet'),
};
const RING = { place: 17, 'handle-start': 11, 'handle-end': 11 };

/** The part's box on screen, cut to the view; null when it is not shown (hidden, inert-less but off screen, empty). */
function boxOf(node) {
  if (!node || !node.isConnected || node.closest('[hidden]') || !node.getClientRects().length) return null;
  if (getComputedStyle(node).visibility === 'hidden') return null;
  const r = node.getBoundingClientRect();
  const W = innerWidth;
  const H = innerHeight;
  const b = { left: Math.max(0, r.left), top: Math.max(0, r.top), right: Math.min(W, r.right), bottom: Math.min(H, r.bottom) };
  return b.right - b.left >= 4 && b.bottom - b.top >= 4 ? b : null;
}

const ring = (x, y, r) => ({ left: x - r, top: y - r, right: x + r, bottom: y + r, ring: r, x, y });
// grown by `d`, kept 1px inside the view (a frame round the menu button at the screen's edge stays whole)
const grow = (b, d) => ({ left: Math.max(1, b.left - d), top: Math.max(1, b.top - d), right: Math.min(innerWidth - 1, b.right + d), bottom: Math.min(innerHeight - 1, b.bottom + d) });

/**
 * Opens the guide. `map` (the place step's point), `place` = [lng, lat] of the sample place; `returnTo`: the
 * element the focus goes back to when it was in the box (else `fallback()`, when that one is gone); `focus`:
 * move the focus into the box (false: the reader is typing somewhere, it stays there);
 * `onClose({reason, fromHistory})` once it closed: reason 'finish' | 'skip' | 'back'.
 * Returns {close({reason, fromHistory}), isOpen()}.
 */
export function openGuide({ map, place, returnTo = null, fallback = () => null, focus = true, onClose = () => {} }) {
  let i = 0;
  let open = true;
  let mobile = isMobile();
  let steps = guideSteps(mobile);

  const cells = steps.map(() => el('i'));
  const count = el('span', { class: 'guide__n num' });
  const title = el('h2', { class: 'guide__t', id: 'guide-title' });
  const body = el('p', { class: 'guide__b', id: 'guide-body' });
  const live = el('p', { class: 'sr-only', 'aria-live': 'polite' });
  const skip = el('button', { class: 'guide__skip', type: 'button', text: '건너뛰기' });
  const prev = el('button', { class: 'guide__prev', type: 'button', text: '이전' });
  const nextLabel = el('span');
  const nextArrow = el('span', { class: 'guide__arrow', 'aria-hidden': 'true', text: '→' });
  const next = el('button', { class: 'guide__next', type: 'button' }, [nextLabel, nextArrow]);
  const box = el('div', { class: 'guide', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'guide-title', 'aria-describedby': 'guide-body', tabindex: '-1' }, [
    el('div', { class: 'guide__head' }, [
      el('span', { class: 'guide__k', text: '사용법' }),
      el('span', { class: 'guide__prog', 'aria-hidden': 'true' }, [el('span', { class: 'guide__bar' }, cells), count]),
    ]),
    title, body,
    el('div', { class: 'guide__foot' }, [
      skip, el('kbd', { class: 'guide__kbd', 'aria-hidden': 'true', text: 'Esc' }), el('span', { class: 'guide__sp' }), prev, next,
    ]),
    live,
  ]);
  const marks = svgEl('svg', { class: 'guide-marks', 'aria-hidden': 'true' });
  document.body.append(marks, box);

  // ---------- drawing ----------
  function targetBox(name) {
    if (name === 'place') {
      if (!map || !place) return null;
      const p = screenPoint(map, place);
      if (!p) return null;
      // inside the map the panels leave free (a point under the side list or the sheet is not shown)
      const m = map.getContainer().getBoundingClientRect();
      const pad = mapPadding(0);
      if (p.x < m.left + pad.left || p.x > m.right - pad.right || p.y < m.top + pad.top || p.y > m.bottom - pad.bottom) return null;
      return ring(p.x, p.y, RING.place);
    }
    const b = boxOf(TARGETS[name] && TARGETS[name]());
    if (!b) return null;
    // a ruler handle: its head, at the top of the ruler
    if (RING[name]) return ring((b.left + b.right) / 2, b.top + 9, RING[name]);
    return grow(b, 3);
  }

  function draw(s, pos, size) {
    const W = innerWidth;
    const H = innerHeight;
    marks.setAttribute('viewBox', `0 0 ${W} ${H}`);
    marks.setAttribute('width', W);
    marks.setAttribute('height', H);
    const parts = [];
    // under-strokes in paper first, so the ink reads over the map and the panels
    const line = (pts, cls) => svgEl('polyline', { class: cls, points: pts.map(p => p.join(',')).join(' ') });
    const rect = (b, cls) => svgEl('rect', { class: cls, x: b.left, y: b.top, width: b.right - b.left, height: b.bottom - b.top });
    for (const name of s.dashed) { const b = targetBox(name); if (b) parts.push(rect(grow(b, -2), 'guide-marks__dash')); }
    const frames = s.frames.map(targetBox).filter(Boolean);
    for (const b of frames) parts.push(rect(b, 'guide-marks__under'), rect(b, 'guide-marks__frame'));
    const points = s.points.map(targetBox).filter(Boolean);
    for (const b of points) {
      if (!b.ring) continue;
      parts.push(svgEl('circle', { class: 'guide-marks__under', cx: b.x, cy: b.y, r: b.ring }), svgEl('circle', { class: 'guide-marks__frame', cx: b.x, cy: b.y, r: b.ring }));
      if (b.ring >= RING.place) {
        // cross ticks round the place's ring, as a plate marks a point
        const r = b.ring;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          parts.push(line([[b.x + dx * (r + 3), b.y + dy * (r + 3)], [b.x + dx * (r + 9), b.y + dy * (r + 9)]], 'guide-marks__tick'));
        }
      }
    }
    if (pos.side) {
      const frame = { x: pos.x, y: pos.y, w: size.w, h: size.h };
      for (const b of points) {
        const pts = leaderPath(frame, pos.side, b);
        parts.push(line(pts, 'guide-marks__under guide-marks__lead'), line(pts, 'guide-marks__line'));
        const [ex, ey] = pts[pts.length - 1];
        parts.push(svgEl('rect', { class: 'guide-marks__node', x: ex - 2.5, y: ey - 2.5, width: 5, height: 5 }));
      }
    }
    marks.replaceChildren(...parts);
  }

  function fill() {
    const s = steps[i];
    const last = i === steps.length - 1;
    title.textContent = s.title;
    // the menu button as its own icon in the text (the text font has no menu glyph), read 「메뉴」
    body.replaceChildren(...s.body.map(p => (typeof p === 'string' ? p
      : el('span', { class: 'guide__ic' }, [LIST_ICON(), el('span', { class: 'sr-only', text: p.text })]))));
    count.textContent = `${i + 1} / ${steps.length}`;
    cells.forEach((c, k) => c.classList.toggle('is-on', k <= i));
    prev.hidden = i === 0;
    nextLabel.textContent = last ? '시작하기' : '다음';
    nextArrow.hidden = last;
    box.dataset.step = s.id;
  }

  function layout() {
    raf = 0;
    if (!open) return;
    const nowMobile = isMobile();
    if (nowMobile !== mobile) { mobile = nowMobile; steps = guideSteps(mobile); fill(); }
    const s = steps[i];
    box.classList.toggle('guide--mobile', mobile);
    const size = { w: box.offsetWidth, h: box.offsetHeight };
    const anchor = unionRect([...s.frames, ...s.points].map(targetBox));
    const pos = placeBox(anchor, size, { w: innerWidth, h: innerHeight }, { side: s.side, align: s.align, gap: mobile ? 22 : s.side === 'right' ? 64 : 40, margin: mobile ? 8 : 12 });
    box.style.left = `${pos.x}px`;
    box.style.top = `${pos.y}px`;
    box.dataset.side = pos.side || 'none';
    draw(s, pos, size);
  }
  let raf = 0;
  const schedule = () => { if (open && !raf) raf = requestAnimationFrame(layout); };

  function go(to) {
    if (to === null || to === i) return;
    const hadFocus = box.contains(document.activeElement);
    i = to;
    fill();
    layout();
    live.textContent = `${i + 1} / ${steps.length} 단계, ${steps[i].title}`;
    // the 이전 button hides on the first step: the focus moves on to 다음
    if (hadFocus && (!box.contains(document.activeElement) || document.activeElement.hidden)) next.focus({ preventScroll: true });
  }

  // ---------- keys, events ----------
  function onKey(e) {
    if (!open) return;
    const a = document.activeElement;
    const inBox = box.contains(a);
    // Esc closes the guide, and only the guide (not the card under it), wherever the focus is — the page, the
    // map's canvas — except in a field being typed in (the search box clears itself) or in another open dialog
    // or popover (the menu list, a name's popover, the layers panel close first)
    const elsewhere = !inBox && a && (isTyping(a) || !!a.closest('[role="dialog"], .layers'));
    if (e.key === 'Escape' && !elsewhere) { e.preventDefault(); e.stopPropagation(); close({ reason: 'skip' }); return; }
    if (!inBox) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      go(stepAfter(i, steps.length, e.key === 'ArrowRight' ? 1 : -1));
    } else if (e.key === 'Tab') {
      const items = [...box.querySelectorAll(FOCUSABLE)].filter(n => !n.hidden);
      if (!items.length) return;
      const at = items.indexOf(document.activeElement);
      const to = e.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at < 0 || at === items.length - 1 ? 0 : at + 1);
      e.preventDefault();
      items[to].focus();
    }
  }
  skip.addEventListener('click', () => close({ reason: 'skip' }));
  prev.addEventListener('click', () => go(stepAfter(i, steps.length, -1)));
  next.addEventListener('click', () => (i === steps.length - 1 ? close({ reason: 'finish' }) : go(i + 1)));
  addEventListener('keydown', onKey, true);
  addEventListener('resize', schedule);
  addEventListener('orientationchange', schedule);
  addEventListener('sheet:snap', schedule);
  const stopMove = map ? onMapMove(map, schedule) : () => {};
  const watch = new ResizeObserver(schedule);
  watch.observe(document.documentElement);
  watch.observe(box);
  if (document.fonts) document.fonts.ready.then(schedule);

  function close({ reason = 'skip', fromHistory = false } = {}) {
    if (!open) return;
    open = false;
    if (raf) cancelAnimationFrame(raf);
    removeEventListener('keydown', onKey, true);
    removeEventListener('resize', schedule);
    removeEventListener('orientationchange', schedule);
    removeEventListener('sheet:snap', schedule);
    stopMove();
    watch.disconnect();
    const inside = box.contains(document.activeElement);
    box.remove();
    marks.remove();
    // the focus was in the box: back where it was, a control still there and usable, else the fallback (the
    // menu button when the guide was opened from the closed list); focus anywhere else is left there
    if (inside) {
      const usable = (n) => n && n.isConnected && n !== document.body && !n.closest('[inert]') && n.getClientRects().length > 0;
      const to = usable(returnTo) ? returnTo : fallback();
      if (usable(to)) to.focus({ preventScroll: true });
    }
    onClose({ reason, fromHistory });
  }

  fill();
  layout();
  if (focus) next.focus({ preventScroll: true });
  return { close, isOpen: () => open };
}
