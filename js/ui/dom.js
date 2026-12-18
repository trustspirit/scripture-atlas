import { scriptureUrl } from '../core/refs.js';
import { retryModules } from '../core/load.js';
// Tiny DOM builder: textContent only (never innerHTML).
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) if (c) node.append(c);
  return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** SVG element builder: attributes (null / undefined / false left out), children appended; never innerHTML. */
export function svgEl(tag, attrs = {}, children = []) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null && v !== false) n.setAttribute(k, String(v));
  for (const c of [].concat(children)) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}

/** A scripture reference: a link to the Korean 복음 자료실 when the book is known, else plain text. */
export function refEl(ref, cls = 'pc-ref') {
  const url = scriptureUrl(ref);
  return url
    ? el('a', { class: `${cls} ${cls}--link`, href: url, target: '_blank', rel: 'noopener', text: ref, title: `${ref} 복음 자료실에서 읽기 (새 창)` })
    : el('span', { class: cls, text: ref });
}

/**
 * The line a card shows while its detail (long text, sources, videos) is still on its way — a hairline
 * loading bar under a quiet note — or, when it failed, the reason with 다시 시도. Null once it is there.
 * `detail` = {status: 'ready' | 'pending' | 'failed', retry}.
 */
export function detailNote(detail, failed = '자세한 내용을 불러오지 못했습니다') {
  if (!detail || detail.status === 'ready') return null;
  if (detail.status === 'failed') {
    const retry = el('button', { class: 'pend__retry', type: 'button', text: '다시 시도' });
    retry.addEventListener('click', () => detail.retry());
    return el('p', { class: 'pend pend--failed', role: 'status' }, [el('span', { text: `${failed}. ` }), retry]);
  }
  return el('p', { class: 'pend', role: 'status' }, [el('span', { text: '자세한 내용을 불러오는 중입니다' }), el('span', { class: 'ph__bar', 'aria-hidden': 'true' })]);
}


/**
 * The note for a view whose module (a dynamic import, core/load.js lazyModule `mod`) is on its way, or did not
 * load: 「이 기능을 불러오지 못했습니다. 다시 시도」, which fetches the modules that failed and then runs `after`
 * (the view drawn again, its note back to 「불러오는 중」).
 */
export const MODULE_FAILED = '이 기능을 불러오지 못했습니다';
export function moduleNote(mod, after = () => {}) {
  const failed = mod.status() === 'failed';
  return detailNote({ status: failed ? 'failed' : 'pending', retry: () => { retryModules(); after(); } }, MODULE_FAILED);
}

/**
 * Keeping the keyboard focus across a view drawn again from scratch (review I1): `focusKey(root)` before, the
 * `data-refocus` key of the control in `root` that has the focus (null when the focus is elsewhere);
 * `refocus(root, keys)` after, focuses the first of `keys` whose control is there and enabled.
 */
export function focusKey(root) {
  const a = document.activeElement;
  return a && a !== root && root.contains(a) && a.dataset ? a.dataset.refocus || null : null;
}

export function refocus(root, keys, { preventScroll = false } = {}) {
  for (const k of keys) {
    const b = k && root.querySelector(`[data-refocus="${CSS.escape(k)}"]`);
    if (b && !b.disabled) { b.focus({ preventScroll }); return b; }
  }
  return null;
}
