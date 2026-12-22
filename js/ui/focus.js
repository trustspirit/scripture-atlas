// Keeps the keyboard focus when the views draw themselves again. Every list, card and strip is built anew when the state
// changes, which drops the focus to the page; this puts it back on the same control, or on what the reader just opened
// or came back to (the rule: core/focus.js). One watcher for the whole page, so a view only names its controls
// (`data-refocus`).
import { openOf, focusPlan } from '../core/focus.js';

const PARTS = {
  card: () => document.querySelector('#drawer h2'),
  detail: () => document.querySelector('.jd .jd__title'),
  player: () => document.querySelector('.pl-play'),
  search: () => document.querySelector('.search__input'),
  map: () => (document.documentElement.dataset.surface === 'schematic' ? document.querySelector('.sch-title') : document.querySelector('.maplibregl-canvas')),
};
const visible = (n) => n.isConnected && !n.disabled && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
const find = (target) => {
  if (PARTS[target]) { const n = PARTS[target](); return n && visible(n) ? n : null; }
  return [...document.querySelectorAll(`[data-refocus="${CSS.escape(target)}"]`)].find(visible) || null;
};

export function mountFocusKeeper(store) {
  let last = null; // the control that had the focus last: {el, key}
  let keyboard = false;
  let was = openOf(store.get());
  const openers = { card: null, detail: null };

  addEventListener('keydown', () => { keyboard = true; }, true);
  addEventListener('pointerdown', () => { keyboard = false; }, true);
  document.addEventListener('focusin', (e) => { last = { el: e.target, key: (e.target.dataset && e.target.dataset.refocus) || null }; });
  // left for the page itself (a tap on nothing), the control still there: nothing to give back
  document.addEventListener('focusout', (e) => {
    const left = e.target;
    setTimeout(() => { if (last && last.el === left && document.activeElement === document.body && visible(left)) last = null; }, 0);
  });

  function check() {
    const now = openOf(store.get());
    const before = was;
    was = now;
    const key = last ? last.key : null;
    for (const k of ['card', 'detail']) {
      if (now[k] && now[k] !== before[k] && (!before[k] || String(key).startsWith('item:'))) openers[k] = key;
    }
    const a = document.activeElement;
    const free = !a || a === document.body || !visible(a);
    const targets = last ? focusPlan({ key, was: before, now, keyboard, lost: free, openers: { ...openers } }) : [];
    for (const k of ['card', 'detail']) if (!now[k]) openers[k] = null;
    if (free && !last) return;
    for (const t of targets) {
      const n = find(t);
      // open, but not drawn yet (its module or text is on the way): it takes the focus when it is, not the map
      if (!n && (t === 'card' || t === 'detail') && now[t]) return;
      if (!n) continue;
      if (!n.hasAttribute('tabindex') && /^H\d$/.test(n.tagName)) n.setAttribute('tabindex', '-1');
      // the same control is where the reader left it; a row come back to may be out of sight
      n.focus({ preventScroll: t === key || !t.includes(':') });
      return;
    }
  }
  // after every view has drawn and the page has laid out
  let queued = false;
  store.subscribe(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; check(); }); } });
}
