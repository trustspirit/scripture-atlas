// Task 62: one expand/collapse rule for every item list in a card (owner 12-18). Every item is a row whose
// summary (title, date, colour mark, a meta line) is always shown; a list of 3 or fewer shows every row open, a
// longer one the first 3 open and the rest folded, each opened by pressing its summary. Native <details> /
// <summary>: a button to the keyboard and screen readers, Enter / Space toggle it, its open state announced.
// Nothing is hidden behind a 「더 보기」 toggle. A fresh card draws the rule afresh (nothing is remembered).
import { el } from './dom.js';

/** Rows open on a fresh card: all of a list of OPEN_FIRST or fewer, else its first OPEN_FIRST. */
export const OPEN_FIRST = 3;

/** Whether row `i` of `n` starts open. */
export const openByDefault = (i, n) => n <= OPEN_FIRST || i < OPEN_FIRST;

/**
 * One row: `<tag class="pc-row …" data-focus style="--c"> <details> <summary>…</summary> <div>body</div>`.
 * `title`: the row's name (text); `date`: right-aligned (text, may be empty); `meta`: the line under it (nodes or
 * text); `color`: its collection colour (the title's underline and the meta's swatch); `body`: nodes shown when
 * open; `focus`: the `data-focus` key a search pick or a deep link scrolls to (main.js cardFocus); `heading`: a
 * level (e.g. 4) for a row whose title is a heading of the card (an event), so screen readers still list it.
 */
export function collapsibleRow({ title, date = '', meta = null, color = null, swatch = false, body = [], focus = null, open = true, cls = '', tag = 'li', heading = 0 }) {
  const metaKids = [].concat(meta || []).filter(Boolean);
  const t = el('span', { class: 'pc-row__t', text: title });
  const summary = el('summary', { class: 'pc-row__s' }, [
    heading ? el(`h${heading}`, { class: 'pc-row__h' }, [t]) : t,
    date ? el('span', { class: 'pc-row__d num', text: date }) : null,
    metaKids.length || swatch ? el('span', { class: 'pc-row__k' }, [
      swatch && color ? el('span', { class: 'sw', style: `--c:${color}`, 'aria-hidden': 'true' }) : null,
      ...metaKids,
    ]) : null,
  ]);
  const details = el('details', { class: 'pc-row__x' }, [summary, el('div', { class: 'pc-row__b' }, [].concat(body).filter(Boolean))]);
  details.open = !!open;
  return el(tag, {
    class: `pc-row${cls ? ` ${cls}` : ''}`,
    ...(focus ? { 'data-focus': focus } : {}),
    ...(color ? { style: `--c:${color}` } : {}),
  }, [details]);
}

/**
 * A whole list under the rule: `make(item, i)` returns collapsibleRow's options (minus `open`), the list is an
 * `<ol class="pc-rows">` of every item. `offset` / `total`: a list continuing another of the same section (the
 * D&C section rows split under a sub-heading) counts its rows on from there.
 */
export function collapsibleList(items, make, { offset = 0, total = items.length, cls = '' } = {}) {
  return el('ol', { class: `pc-rows${cls ? ` ${cls}` : ''}` }, items.map((it, i) => collapsibleRow({ ...make(it, i), open: openByDefault(offset + i, total) })));
}

/**
 * A search pick or deep link to `target` (a row, or anything inside one): its own row and every row holding it
 * open; the other rows keep their state.
 */
export function openRowTo(target) {
  const own = target && [...(target.children || [])].find(c => c.tagName === 'DETAILS');
  if (own) own.open = true;
  for (let n = target && target.parentElement; n; n = n.parentElement) if (n.tagName === 'DETAILS') n.open = true;
}

// ---------- the rows' open state across a redraw of the same card (its detail arriving) ----------
// a row is known by its focus key, else its summary's text (the redraw builds new nodes)
const rowKey = (d) => {
  const host = d.parentElement && d.parentElement.dataset ? d.parentElement.dataset.focus : null;
  const s = [...d.children].find(c => c.tagName === 'SUMMARY');
  return host || (s ? s.textContent.trim() : null);
};

/** The open / folded state of `root`'s rows, as the reader left them: Map key → open. */
export function rowStates(root) {
  const m = new Map();
  for (const d of root.querySelectorAll('details')) { const k = rowKey(d); if (k && !m.has(k)) m.set(k, d.open); }
  return m;
}

/** Puts `states` (rowStates of the card drawn before) back on the rows of `root` that have one. */
export function restoreRows(root, states) {
  if (!states || !states.size) return;
  for (const d of root.querySelectorAll('details')) { const k = rowKey(d); if (k && states.has(k)) d.open = states.get(k); }
}
