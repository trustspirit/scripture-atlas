// The notes over the map (the tile note, js/ui/offline.js; the person view's 「지도에 표시할 장소가 없는
// 사건입니다」, js/ui/person.js): ink on paper, centred in the part of the map the panels leave free, and
// stacked one under the other in one column when more than one shows (review M2), so they never overlap.
import { el } from './dom.js';
import { mapPadding } from './layout.js';

const stacks = new WeakMap();

/** The column on `stage` (made once), kept in the free map area as panels open and close. */
function stackOn(stage) {
  let s = stacks.get(stage);
  if (s) return s;
  const box = el('div', { class: 'map-notes' });
  stage.append(box);
  const place = () => {
    const pad = mapPadding(0);
    box.style.left = `${pad.left}px`;
    box.style.right = `${pad.right}px`;
    box.style.top = `${pad.top + 12}px`;
  };
  // panels open and close after a note is shown (a deep-linked card, the phone sheet): follow them, so the
  // notes always sit in the free map area and never under a panel
  let pending = 0;
  const shown = () => [...box.children].some(n => !n.hidden);
  const follow = () => {
    if (pending || !shown()) return;
    pending = requestAnimationFrame(() => { pending = 0; place(); });
  };
  const ro = new ResizeObserver(follow);
  for (const id of ['stage', 'index', 'drawer', 'sheet', 'player', 'ruler']) {
    const n = document.getElementById(id);
    if (n) ro.observe(n);
  }
  new MutationObserver(follow).observe(document.documentElement, { attributes: true });
  addEventListener('sheet:snap', follow);
  s = { box, place };
  stacks.set(stage, s);
  return s;
}

/**
 * A note in the column on `stage` (`cls`: its own class besides `map-note`; `order`: its place in the column,
 * lower first). Returns {el, show(text?), hide()}; hidden at first.
 */
export function mapNote(stage, { cls = '', order = 0, text = '' } = {}) {
  const { box, place } = stackOn(stage);
  const note = el('p', { class: `map-note${cls ? ` ${cls}` : ''}`, role: 'status', style: `order:${order}`, text });
  note.hidden = true;
  box.append(note);
  return {
    el: note,
    show(t) {
      if (t !== undefined) note.textContent = t;
      if (!note.hidden) return;
      note.hidden = false;
      place();
      requestAnimationFrame(place); // again once the panels the same change moves have settled
    },
    hide() { note.hidden = true; },
  };
}
