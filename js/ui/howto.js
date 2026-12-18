// F5 「사용법」: when the first-visit guide opens, and the ways back to it. It opens by itself once, on a plain
// first visit (js/core/guide.js shouldAutoShow), and again from 「사용법 다시 보기」 — under the start panel's
// intro and as 「사용법」 in the top bar on wide screens, a row in the menu list on phones. The guide itself
// (js/ui/guide.js) comes with its first use (dynamic import, as the F2–F4 views); a link whose import failed
// says so under it, with 다시 시도 (only the link that asked: the first visit's own try fails quietly).
// Any close (시작하기, 건너뛰기, Esc, Back) marks it seen. The open guide is one Back entry (js/ui/backstack.js).
import { lazyModule } from '../core/load.js';
import { shouldAutoShow, markSeen, isAppHash, mergeRequests, isTyping } from '../core/guide.js';
import { el, moduleNote } from './dom.js';

const storage = () => { try { return localStorage; } catch { return null; } };
const AUTO_WAIT = 6000; // the first visit's guide gives up when its module is not in by then

/**
 * `map` and `place` ([lng, lat]) for the map step; `onToggle` after it opened or closed (not by Back), for the
 * Back stack; `onOpen` just before it opens (another layer in its Back slot closes); `fallback()` the element
 * the focus goes to when the one it came from is gone.
 * Returns {wanted, autoShow, open, link, layer}.
 */
export function mountHowTo({ map, place, onToggle = () => {}, onOpen = () => {}, fallback = () => null }) {
  let guide = null; // the open guide
  let requests = []; // opens asked for while the module is on its way (core/guide.js mergeRequests)
  const notes = new Map(); // a link's note → {button, before, asked}: its 다시 시도 opens it again

  const mod = lazyModule(() => import('./guide.js'), (m) => {
    const asked = mergeRequests(requests);
    requests = [];
    paint();
    if (asked) start(m, asked);
  }, () => {
    const was = requests;
    requests = [];
    for (const r of was) if (r.live !== false && r.onFail) r.onFail();
    paint();
  });

  /** The 「이 기능을 불러오지 못했습니다. 다시 시도」 note, under the links that asked while the module failed. */
  function paint() {
    const failed = mod.status() === 'failed';
    for (const [n, info] of notes) {
      if (!n.isConnected) continue;
      if (!failed) info.asked = false;
      n.replaceChildren(...(failed && info.asked ? [moduleNote(mod, () => {
        requests.push({ returnTo: info.button, before: info.before, onFail: () => { info.asked = true; } });
        paint();
      })] : []));
    }
  }

  function start(m, { returnTo = null, before = null, ends = [], focus = true } = {}) {
    if (guide && guide.isOpen()) return;
    if (before) before();
    onOpen();
    guide = m.openGuide({
      map, place, returnTo, fallback, focus,
      onClose: ({ reason, fromHistory }) => {
        guide = null;
        markSeen(storage());
        if (!fromHistory) onToggle();
        for (const end of ends) end(reason);
      },
    });
    onToggle();
  }

  /** Opens the guide once its module is in: `request` {returnTo, before, onEnd, onFail, focus}. */
  function open(request = {}) {
    const m = mod.need();
    if (m) { start(m, mergeRequests([request])); return request; }
    if (mod.status() === 'failed') { if (request.onFail) request.onFail(); paint(); return request; }
    requests.push(request);
    return request;
  }

  return {
    /** Whether this visit opens the guide by itself (a plain first visit). */
    wanted: () => shouldAutoShow(location.hash, storage()),
    /**
     * The first visit's guide; `onEnd` after it, or instead of it when it cannot open (a link came in meanwhile,
     * the module failed or is not in within AUTO_WAIT). The focus the reader had is where it returns, and a
     * field being typed in keeps it.
     */
    autoShow(onEnd = () => {}) {
      if (isAppHash(location.hash)) { onEnd(null); return; }
      let ended = false;
      const once = (reason) => { if (!ended) { ended = true; onEnd(reason); } };
      const a = document.activeElement;
      const returnTo = a && a !== document.body ? a : null;
      const req = open({ auto: true, returnTo, focus: !isTyping(a), onEnd: once, onFail: () => once(null) });
      setTimeout(() => {
        if (req.live === false || !requests.includes(req)) return;
        req.live = false; // still waiting: the first visit goes on without it
        once(null);
      }, AUTO_WAIT);
    },
    open,
    /** 「사용법 다시 보기」 (or `label`: the top bar's 「사용법」): a button, with the failure note under it. `before()` runs as the guide opens (the phone list closes then, so a failure stays in view). */
    link(cls, { label = '사용법 다시 보기', arrow = false, before = null } = {}) {
      for (const n of [...notes.keys()]) if (!n.isConnected) notes.delete(n);
      const b = el('button', { class: `howto__b ${cls}__b`, type: 'button' }, [el('span', { text: label }), arrow ? el('span', { 'aria-hidden': 'true', text: '›' }) : null]);
      const note = el('div', { class: 'howto__note' });
      const info = { button: b, before, asked: false };
      notes.set(note, info);
      b.addEventListener('click', () => open({ returnTo: b, before, onFail: () => { info.asked = true; } }));
      return el('div', { class: `howto ${cls}` }, [b, note]);
    },
    /** The Back stack's layer (js/ui/backstack.js setPop): Back closes the guide, as 건너뛰기. */
    layer: {
      isOpen: () => !!(guide && guide.isOpen()),
      close: ({ fromHistory = false, reason = 'back' } = {}) => { if (guide) guide.close({ reason, fromHistory }); },
    },
  };
}
