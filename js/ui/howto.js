// F5 「사용법」: when the first-visit guide opens, and the ways back to it. It opens by itself once, on a plain
// first visit (js/core/guide.js shouldAutoShow), and again from 「사용법 다시 보기」 — under the start panel's
// intro on wide screens, a row in the menu list on phones. The guide itself (js/ui/guide.js) comes with its first
// use (dynamic import, as the F2–F4 views); a link whose import failed says so, with 다시 시도.
// Any close (시작하기, 건너뛰기, Esc, Back) marks it seen. The open guide is one Back entry (js/ui/backstack.js).
import { lazyModule } from '../core/load.js';
import { shouldAutoShow, markSeen, isAppHash } from '../core/guide.js';
import { el, moduleNote } from './dom.js';

const storage = () => { try { return localStorage; } catch { return null; } };

/**
 * `map` and `place` ([lng, lat]) for the map step; `onToggle` after it opened or closed (not by Back), for the
 * Back stack; `fallback()` the element the focus goes to when the one it came from is gone.
 * Returns {autoShow, open, link, layer}.
 */
export function mountHowTo({ map, place, onToggle = () => {}, fallback = () => null }) {
  let guide = null; // the open guide
  let waiting = null; // an open asked for while the module is on its way
  const notes = new Map(); // a link's note → what its 다시 시도 opens: {button, before}

  const mod = lazyModule(() => import('./guide.js'), (m) => {
    const w = waiting;
    waiting = null;
    paint();
    if (w) start(m, w);
  }, () => {
    const w = waiting;
    waiting = null;
    paint();
    if (w && w.onFail) w.onFail();
  });

  /** The 「이 기능을 불러오지 못했습니다. 다시 시도」 note under each link while the module failed. */
  function paint() {
    for (const [n, { button, before }] of notes) {
      if (!n.isConnected) continue;
      n.replaceChildren(...(mod.status() === 'failed' ? [moduleNote(mod, () => { before(); waiting = waiting || { returnTo: button }; paint(); })] : []));
    }
  }

  function start(m, { returnTo = null, onEnd = () => {} } = {}) {
    if (guide && guide.isOpen()) return;
    guide = m.openGuide({
      map, place, returnTo, fallback,
      onClose: ({ reason, fromHistory }) => {
        guide = null;
        markSeen(storage());
        if (!fromHistory) onToggle();
        onEnd(reason);
      },
    });
    onToggle();
  }

  /** Opens the guide (once its module is in). `onEnd(reason)` after it closed; `onFail` if it could not load. */
  function open(opts = {}) {
    const m = mod.need();
    if (m) { start(m, opts); return; }
    waiting = opts;
    if (mod.status() === 'failed') { waiting = null; if (opts.onFail) opts.onFail(); }
  }

  return {
    /** Whether this visit opens the guide by itself (a plain first visit). */
    wanted: () => shouldAutoShow(location.hash, storage()),
    /** The first visit's guide; `onEnd` after it (or at once when it cannot open: a link came in meanwhile, the module failed). */
    autoShow(onEnd = () => {}) {
      if (isAppHash(location.hash)) { onEnd(null); return; }
      open({ onEnd, onFail: () => onEnd(null) });
    },
    open,
    /** 「사용법 다시 보기」 (or `label`: the top bar's 「사용법」): a button, with the failure note under it. `before()` runs first (the phone list closes). */
    link(cls, { label = '사용법 다시 보기', arrow = false, before = () => {} } = {}) {
      for (const n of [...notes.keys()]) if (!n.isConnected) notes.delete(n);
      const b = el('button', { class: `howto__b ${cls}__b`, type: 'button' }, [el('span', { text: label }), arrow ? el('span', { 'aria-hidden': 'true', text: '›' }) : null]);
      const note = el('div', { class: 'howto__note' });
      notes.set(note, { button: b, before });
      b.addEventListener('click', () => { before(); open({ returnTo: b }); });
      const wrap = el('div', { class: `howto ${cls}` }, [b, note]);
      if (mod.status() === 'failed') queueMicrotask(paint);
      return wrap;
    },
    /** The Back stack's layer (js/ui/backstack.js setPop): Back closes the guide, as 건너뛰기. */
    layer: {
      isOpen: () => !!(guide && guide.isOpen()),
      close: ({ fromHistory = false } = {}) => { if (guide) guide.close({ reason: 'back', fromHistory }); },
    },
  };
}
