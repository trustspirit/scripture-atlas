// Phone bottom sheet (core/sheet.js MOBILE_MQ): drag the handle or the head to resize it freely; it settles on peek / half /
// full (core/sheet.js decides which, from where and how fast it was let go). Dragging down on the content
// at its top shrinks the sheet instead of scrolling. The handle is a button that cycles the snaps; Escape
// on it folds the sheet to peek. Each context (list, journey, player, place card) keeps its last snap.
import { SHORT_SCREEN, SNAPS, SNAP_KO, snapHeights, dragHeight, resolveSnap, nextSnap, dragOwner, snapFor } from '../core/sheet.js';
import { scrollEdges } from '../core/lanes.js';
import { isMobile, onMobileChange, reducedMotion } from '../env.js';

const html = document.documentElement;
export function getSheet() {
  return html.dataset.sheet || 'half';
}

let api = null;
/** Moves the sheet to `level` (no-op on wide screens). */
export function setSheet(level) {
  if (api) api.snapTo(level);
  else if (SNAPS.includes(level)) html.dataset.sheet = level;
}

/** Which part of the app the sheet is showing (each remembers its own snap). */
function contextOf() {
  const d = html.dataset;
  return d.place ? 'place' : d.player ? 'player' : d.journey ? 'journey' : 'index';
}

const MEMO_KEY = 'scripture-atlas.sheet.v1';
const memo = (() => { try { return JSON.parse(sessionStorage.getItem(MEMO_KEY)) || {}; } catch { return {}; } })();
const saveMemo = () => { try { sessionStorage.setItem(MEMO_KEY, JSON.stringify(memo)); } catch { /* private mode */ } };

/**
 * `sheet` = #sheet, `grab` = its handle button, `topbar` = the bar the full sheet stops under.
 * Dispatches `sheet:snap` on window ({detail: {snap}}) once the sheet has settled on a snap.
 */
export function mountSheet({ sheet, grab, topbar }) {
  let snap = getSheet();
  let heights = null;
  let ctx = contextOf();
  let settleTimer = 0;

  /** Scrolling boxes between `n` and the sheet (the card, the journey detail, the player). */
  function scrollersOf(n) {
    const out = [];
    for (let p = n.parentElement; p && p !== sheet; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(p).overflowY)) out.push(p);
    return out;
  }
  /** Peek = down to the end of the head (`.peek-end`), measured as laid out — not as currently scrolled. */
  function measurePeek() {
    const top = sheet.getBoundingClientRect().top;
    const end = [...sheet.querySelectorAll('.peek-end')].find(n => n.offsetParent !== null && n.getClientRects().length);
    if (!end) return 96;
    const scrolled = scrollersOf(end).reduce((a, p) => a + p.scrollTop, 0);
    return Math.round(end.getBoundingClientRect().bottom + scrolled - top + 10);
  }
  /** Folding to peek brings the head back into view: its scrolling boxes go back to the top. */
  function headToTop() {
    const end = [...sheet.querySelectorAll('.peek-end')].find(n => n.offsetParent !== null && n.getClientRects().length);
    if (end) for (const p of scrollersOf(end)) p.scrollTop = 0;
  }
  // With nothing open the sheet holds only the era ruler under the full-screen map (the list is in the
  // drawer): one height, the ruler's, no handle and no resizing.
  const fixed = () => ctx === 'index';
  function measure() {
    const topH = topbar.getBoundingClientRect().bottom;
    if (fixed()) {
      const end = [...sheet.querySelectorAll('.peek-end')].find(n => n.getClientRects().length);
      const h = end ? Math.round(end.getBoundingClientRect().bottom - sheet.getBoundingClientRect().top) : 113;
      heights = { peek: h, half: h, full: h };
      return;
    }
    // the sheet stands on the stage's foot, above the home indicator of an installed iPhone app: measured from there,
    // so the full sheet stops under the top bar and not behind it
    const foot = sheet.parentElement.getBoundingClientRect().bottom || window.innerHeight;
    heights = snapHeights({ viewport: Math.round(foot), top: Math.round(topH), peek: measurePeek() });
  }
  function apply(h, animate) {
    sheet.classList.toggle('is-snapping', !!animate && !reducedMotion());
    sheet.style.height = `${h}px`;
    html.style.setProperty('--sheet-h', `${Math.min(h, heights ? heights.full : h)}px`);
  }
  function label() {
    const to = { peek: '최소로', half: '절반으로', full: '전체로' }[nextSnap(snap)];
    grab.setAttribute('aria-label', `패널 높이: ${SNAP_KO[snap]} — 눌러서 ${to}`);
  }
  function snapTo(level, { animate = true, remember = true } = {}) {
    if (!SNAPS.includes(level)) return;
    snap = level;
    html.dataset.sheet = level;
    label();
    if (!isMobile()) return;
    if (level === 'peek') headToTop();
    measure();
    apply(heights[level], animate);
    if (remember) { memo[ctx] = level; saveMemo(); }
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      sheet.classList.remove('is-snapping');
      window.dispatchEvent(new CustomEvent('sheet:snap', { detail: { snap } }));
    }, animate && !reducedMotion() ? 260 : 0);
  }
  api = { snapTo };
  // the ruler-only sheet grew or shrank (the range line, ruler.js): its one height follows
  addEventListener('sheet:remeasure', () => { if (isMobile() && fixed()) requestAnimationFrame(() => snapTo(snap, { animate: false, remember: false })); });

  // ---- drag ----
  let drag = null; // {y0, h0, samples: [[t, y]], owner, scroller, pointerId}
  const curH = () => sheet.getBoundingClientRect().height;
  function begin(y, x, scroller) {
    measure();
    drag = { y0: y, x0: x, h0: curH(), samples: [[performance.now(), y]], owner: null, scroller };
  }
  function move(y) {
    drag.samples.push([performance.now(), y]);
    if (drag.samples.length > 6) drag.samples.shift();
    sheet.classList.remove('is-snapping');
    apply(dragHeight(drag.h0 - (y - drag.y0), heights), false);
  }
  function end() {
    const s = drag.samples;
    const [t0, y0] = s[0];
    const [t1, y1] = s[s.length - 1];
    const v = t1 > t0 ? -(y1 - y0) / (t1 - t0) : 0; // px/ms, + = growing
    drag = null;
    snapTo(resolveSnap(curH(), v, heights));
  }

  // Head (handle, card bar and title): pointer drag; a short press stays a click.
  const isHead = (t) => t.closest('.sheet__grab, .sheet-drag') && !t.closest('a, input, button:not(.sheet__grab), [role="slider"]');
  sheet.addEventListener('pointerdown', (e) => {
    if (!isMobile() || fixed() || e.button > 0 || !isHead(e.target)) return;
    begin(e.clientY, e.clientX, null);
    drag.pointerId = e.pointerId;
    drag.head = true;
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!drag || !drag.head || e.pointerId !== drag.pointerId) return;
    if (!drag.owner) {
      if (Math.abs(e.clientY - drag.y0) < 5) return;
      drag.owner = 'sheet';
      sheet.setPointerCapture(e.pointerId);
      grab.dataset.dragged = '1';
    }
    move(e.clientY);
  });
  const up = (e) => {
    if (!drag || !drag.head || e.pointerId !== drag.pointerId) return;
    if (drag.owner) end(); else drag = null;
    // a drag that ends on the handle is not a click on it; a click (if any) comes right after this
    setTimeout(() => { delete grab.dataset.dragged; }, 0);
  };
  sheet.addEventListener('pointerup', up);
  sheet.addEventListener('pointercancel', up);

  // Content: touch, so native scrolling stays native until the sheet takes the drag over.
  function scrollerOf(t) {
    for (let n = t; n && n !== sheet; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return null;
  }
  sheet.addEventListener('touchstart', (e) => {
    if (!isMobile() || fixed() || e.touches.length !== 1 || isHead(e.target) || e.target.closest('[role="slider"], .strip-box, .snav__row')) return;
    // anywhere on the ruler, vertical drags belong to its lane box (ruler.js scrolls it from the bands
    // and the axis); sideways drags still pan the ruler (dragOwner leaves them alone)
    const strip = e.target.closest('.r-scroll');
    const lanes = strip && strip.querySelector('.r-lanes');
    const t = e.touches[0];
    begin(t.clientY, t.clientX, lanes ? (scrollEdges(lanes).overflow ? lanes : null) : scrollerOf(e.target));
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (!drag || drag.head) return;
    const t = e.touches[0];
    if (!drag.owner) {
      const sc = drag.scroller;
      // scrollers marked data-handover="ends" also give an upward drag at their end to the sheet
      const atEnd = !!sc && sc.dataset.handover === 'ends' && scrollEdges(sc).atEnd;
      const owner = dragOwner({ dy: t.clientY - drag.y0, dx: t.clientX - drag.x0, scrollTop: sc ? sc.scrollTop : 0, snap, atEnd });
      if (!owner) return;
      drag.owner = owner === 'scroll' && !drag.scroller ? 'sheet' : owner;
      if (drag.owner === 'scroll') { drag = null; return; }
      drag.y0 = t.clientY; drag.h0 = curH(); // start from here: no jump
    }
    e.preventDefault();
    move(t.clientY);
  }, { passive: false });
  const touchEnd = () => { if (drag && !drag.head) { if (drag.owner === 'sheet') end(); else drag = null; } };
  sheet.addEventListener('touchend', touchEnd);
  sheet.addEventListener('touchcancel', touchEnd);

  // ---- handle button ----
  grab.addEventListener('click', () => {
    if (grab.dataset.dragged) { delete grab.dataset.dragged; return; }
    snapTo(nextSnap(snap));
  });
  grab.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && snap !== 'peek') { e.preventDefault(); e.stopPropagation(); snapTo('peek'); }
  });

  // ---- context and size changes ----
  const onContext = () => {
    const c = contextOf();
    if (c === ctx) return;
    ctx = c;
    // the new content lays out first, then the peek is measured
    requestAnimationFrame(() => snapTo(snapFor(ctx, memo, window.innerHeight <= SHORT_SCREEN), { remember: false }));
  };
  new MutationObserver(onContext).observe(html, { attributes: true, attributeFilter: ['data-place', 'data-player', 'data-journey'] });
  window.addEventListener('resize', () => { if (isMobile()) snapTo(snap, { animate: false, remember: false }); });
  onMobileChange(() => {
    if (isMobile()) requestAnimationFrame(() => snapTo(snapFor(ctx, memo, window.innerHeight <= SHORT_SCREEN), { animate: false, remember: false }));
    else { sheet.style.height = ''; html.style.removeProperty('--sheet-h'); }
  });
  label();
  requestAnimationFrame(() => snapTo(snapFor(ctx, memo, window.innerHeight <= SHORT_SCREEN), { animate: false, remember: false }));
  return { snapTo, get snap() { return snap; }, measure };
}
