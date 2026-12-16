// Phones (core/sheet.js MOBILE_MQ): the list — 여정/장소 tabs, collection filters, the lists with 위치 미상,
// 후기의 선지자 and 여성들의 이야기, and search results — lives in a drawer from the left, over a full-screen
// map. The top bar's 「목록」 button opens it; the scrim, a swipe to the left, Esc or a pick close it. While it
// is open the rest of the stage is inert and Tab cycles through the top bar and the drawer; focus goes back
// where it was on close. Closed, it is only moved off screen and hidden, so the list keeps its scroll.
// It is an overlay: it never takes part in the map's free area (layout.js mapPadding) or moves the camera.
import { swipeOwner, swipeShift, swipeCloses, trapStep } from '../core/drawer.js';
import { el } from './dom.js';
import { isMobile, onMobileChange } from './sheet.js';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, summary, [tabindex]:not([tabindex="-1"])';
const visible = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';

/**
 * `stage` holds the drawer; `topbar` stays usable while it is open (search, 목록); `button` = 「목록」.
 * `head` = nodes for the drawer's head row (the 여정/장소 tabs); `onPick` runs after a pick closed it.
 * Returns {drawer, body, open, close, isOpen}.
 */
export function mountListDrawer({ stage, topbar, button, head = [], store, search, onPick = () => {} }) {
  const close = el('button', { class: 'ldr__close', type: 'button', 'aria-label': '목록 닫기' }, [el('span', { text: '닫기' })]);
  const body = el('div', { class: 'ldr__body' });
  const drawer = el('aside', { id: 'listdrawer', class: 'ldr', role: 'dialog', 'aria-label': '여정과 장소 목록', tabindex: '-1' }, [
    el('div', { class: 'ldr__head' }, [...head, close]),
    body,
  ]);
  const scrim = el('div', { class: 'ldr-scrim', 'aria-hidden': 'true' });
  stage.append(scrim, drawer);
  button.setAttribute('aria-controls', 'listdrawer');
  button.setAttribute('aria-expanded', 'false');
  drawer.inert = true;

  let isOpen = false;
  let openedBy = null; // 'button' | 'search'
  let returnTo = null;
  let inerted = [];

  function setInert(on) {
    for (const n of inerted) n.inert = false;
    inerted = [];
    if (!on) return;
    for (const n of stage.children) if (n !== drawer && n !== scrim && !n.inert) { n.inert = true; inerted.push(n); }
  }

  function open({ by = 'button', focus = true } = {}) {
    if (!isMobile()) return;
    if (isOpen) { if (by === 'button') openedBy = 'button'; return; }
    isOpen = true;
    openedBy = by;
    returnTo = document.activeElement && document.activeElement !== document.body ? document.activeElement : button;
    drawer.inert = false;
    drawer.style.transform = '';
    document.documentElement.dataset.list = 'open';
    button.setAttribute('aria-expanded', 'true');
    setInert(true);
    if (focus) drawer.focus({ preventScroll: true });
    // one history entry for this layer (same URL): system Back closes the drawer
    if (!entry) { history.pushState({ ...(history.state || {}), list: true }, '', location.href); entry = true; entryHref = location.href; }
  }

  // ---- history: the drawer is one layer of the Back stack ----
  // `entry`: the drawer's own entry is the current one. Closing by Back consumes it; closing otherwise steps
  // back over it (that pop is swallowed), except for a pick: the entry then becomes the entry of what the
  // pick opened (the card or journey writes its hash onto it), so Back from there returns to before.
  let entry = false;
  let entryHref = '';
  let swallow = 0;
  addEventListener('popstate', (e) => {
    if (swallow) { swallow--; e.stopImmediatePropagation(); return; }
    if (entry && !(e.state && e.state.list)) {
      entry = false;
      e.stopImmediatePropagation(); // the layer under it (selection, surface) is unchanged
      shut({ fromHistory: true });
    }
  });
  function leaveEntry(keep) {
    if (!entry) return;
    entry = false;
    // the URL changed meanwhile (a search left the open journey): stepping back would bring the old one back
    if (keep || location.href !== entryHref) {
      const { list, ...st } = history.state || {};
      history.replaceState(st, '', location.href);
    } else { swallow++; history.back(); }
  }

  /**
   * `restore`: put focus back where it was (default), or on 「목록」 when the drawer closed for a pick.
   * `pick`: 'store' (the pick changed the selection: its history entry stays) or 'again' (a row already
   * selected). A drawer the search box opened is dismissed (scrim, swipe, 닫기) without focusing the box
   * again, which would bring the phone keyboard back: the bar folds and focus goes to 「목록」.
   */
  function shut({ restore = true, pick = false, fromHistory = false, dismiss = false } = {}) {
    if (!isOpen) return;
    const bySearch = openedBy === 'search';
    if (!fromHistory) leaveEntry(pick === 'store');
    isOpen = false;
    openedBy = null;
    delete document.documentElement.dataset.list;
    button.setAttribute('aria-expanded', 'false');
    drawer.style.transform = '';
    setInert(false);
    const inside = drawer.contains(document.activeElement);
    drawer.inert = true;
    if (pick || (dismiss && bySearch)) { onPick(); button.focus({ preventScroll: true }); }
    else if (restore || inside) {
      const to = returnTo && returnTo.isConnected && visible(returnTo) ? returnTo : button;
      to.focus({ preventScroll: true });
    }
    returnTo = null;
  }

  button.addEventListener('click', () => (isOpen ? shut() : open()));
  close.addEventListener('click', () => shut({ dismiss: true }));
  scrim.addEventListener('click', () => shut({ dismiss: true }));

  // Tab stays in the top bar and the drawer while it is open.
  document.addEventListener('keydown', (e) => {
    if (!isOpen || e.key !== 'Tab') return;
    const items = [...topbar.querySelectorAll(FOCUSABLE), ...drawer.querySelectorAll(FOCUSABLE)].filter(visible);
    const active = document.activeElement;
    // focus on the drawer itself (just opened): forward, the browser moves on into it
    if (active === drawer) {
      if (e.shiftKey && items.length) { e.preventDefault(); items[items.length - 1].focus(); }
      return;
    }
    const to = trapStep(items.indexOf(active), items.length, e.shiftKey);
    if (to === null) return;
    e.preventDefault();
    items[to].focus();
  });

  // A row picked again (already the selection) changes nothing in the store, but still closes the drawer.
  const PICKS = '.item, .sr__r, .prophet__chip, .feat__b, .ldr__sch';
  body.addEventListener('click', (e) => {
    if (!e.target.closest(PICKS)) return;
    setTimeout(() => { if (isOpen) shut({ pick: 'again' }); }, 0);
  });

  // Swipe left closes; vertical drags stay the list's own scroll; sideways scrollers inside keep theirs.
  let sw = null;
  const scrollsSideways = (t) => {
    for (let n = t; n && n !== drawer; n = n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowX)) return true;
    }
    return false;
  };
  drawer.addEventListener('touchstart', (e) => {
    if (!isOpen || e.touches.length !== 1 || scrollsSideways(e.target)) { sw = null; return; }
    const t = e.touches[0];
    sw = { x0: t.clientX, y0: t.clientY, owner: null, samples: [[performance.now(), t.clientX]], width: drawer.offsetWidth };
  }, { passive: true });
  drawer.addEventListener('touchmove', (e) => {
    if (!sw) return;
    const t = e.touches[0];
    const dx = t.clientX - sw.x0;
    if (!sw.owner) {
      sw.owner = swipeOwner({ dx, dy: t.clientY - sw.y0 });
      if (!sw.owner) return;
      if (sw.owner === 'scroll') { sw = null; return; }
      drawer.classList.add('is-dragging');
    }
    e.preventDefault();
    sw.samples.push([performance.now(), t.clientX]);
    if (sw.samples.length > 6) sw.samples.shift();
    drawer.style.transform = `translateX(${swipeShift(dx, sw.width)}px)`;
  }, { passive: false });
  const touchEnd = (e) => {
    if (!sw || sw.owner !== 'drawer') { sw = null; return; }
    const t = e.changedTouches && e.changedTouches[0];
    const dx = t ? t.clientX - sw.x0 : 0;
    const [t0, x0] = sw.samples[0];
    const [t1, x1] = sw.samples[sw.samples.length - 1];
    const velocity = t1 > t0 ? (x1 - x0) / (t1 - t0) : 0;
    drawer.classList.remove('is-dragging');
    const closes = swipeCloses({ dx, width: sw.width, velocity });
    sw = null;
    if (closes) shut({ dismiss: true }); else drawer.style.transform = '';
  };
  drawer.addEventListener('touchend', touchEnd);
  drawer.addEventListener('touchcancel', touchEnd);

  // A pick (a journey or place chosen) closes the drawer: the card or the journey opens in the sheet.
  // Typing a search opens it with the results; clearing a search it opened closes it again.
  let prev = store.get();
  store.subscribe((s) => {
    const p = prev;
    prev = s;
    if (!isMobile()) return;
    const picked = (s.selectedPlaceId && s.selectedPlaceId !== p.selectedPlaceId) || (s.selectedJourneyId && s.selectedJourneyId !== p.selectedJourneyId)
      || (s.surface !== p.surface);
    if (isOpen && picked) { shut({ pick: 'store' }); return; }
    const q = (s.query || '').trim();
    if (q && q !== (p.query || '').trim() && !isOpen && document.activeElement === search) open({ by: 'search', focus: false });
    else if (!q && (p.query || '').trim() && isOpen && openedBy === 'search') shut({ restore: false });
  });

  onMobileChange(() => { if (!isMobile()) shut({ restore: false }); });

  return { drawer, body, open, close: shut, isOpen: () => isOpen };
}
