// The Back stack (core/backstack.js): the one owner of the URL hash and browser history. Every layer —
// the phone list drawer, a place card, a journey, its player, the schematic — has its own entry, so the
// system Back (Android, a browser's ←) closes the innermost one, in the order Esc uses, and the app is
// never left while anything is open. Step changes, place → place and the like rewrite the current entry.
// A deep link (#place, #journey, #view) is put over a bare-map entry, so Back from it stays in the app;
// Forward reopens what Back closed.
import { parseHash, hashFor } from '../core/hash.js';
import { settleInitial } from '../core/surface.js';
import { bridgeFromHistory } from '../core/bridge.js';
import { snapOf, depthOf, sameSnap, planHistory, refitTrail, clampBack, BASE_SNAP } from '../core/backstack.js';

// this page load: entries stamped with another one were made before a reload
const LOAD = Math.random().toString(36).slice(2, 10);

/**
 * `list`: {isOpen(), open({fromHistory}), close({fromHistory})} — the phone drawer (may be set later through
 * the returned `setList`). Returns {sync, setList}: call sync() whenever a layer outside the store opened or
 * closed (the drawer); store changes are followed on their own.
 */
export function mountBackStack({ store, index, sch, ctx }) {
  let list = { isOpen: () => false, open() {}, close() {} };
  const urlFor = (s) => hashFor(s) || `${location.pathname}${location.search}`;
  const entry = (snap, trail, s) => ({ atlas: 1, load: LOAD, n: trail.length - 1, trail, snap, surface: snap.surface, bridge: s.bridge || null });

  let trail = [0];
  let cur = BASE_SNAP;
  let curBridge = null;
  let pending = null; // {at, timer}: stepping back with history.go, waiting for its popstate
  let dirty = false;
  let applying = false;

  const now = () => snapOf(store.get(), list.isOpen());
  function write(op, snap, nextTrail) {
    const s = store.get();
    const st = entry(snap, nextTrail, s);
    if (op === 'push') history.pushState(st, '', urlFor(s));
    else history.replaceState(st, '', urlFor(s));
    trail = nextTrail;
    cur = snap;
    curBridge = s.bridge || null;
  }

  // ---- start: a linked layer sits over a bare-map entry; a reload keeps the trail it had ----
  {
    const snap = now();
    const st = history.state;
    if (st && st.atlas && Array.isArray(st.trail) && st.trail.length) {
      // rebuilt from what the reload actually restored, not from what the old entries remember
      write('replace', snap, refitTrail(st.trail, depthOf(snap)));
    } else if (depthOf(snap) === 0) write('replace', snap, [0]);
    else {
      history.replaceState(entry(BASE_SNAP, [0], { bridge: null }), '', `${location.pathname}${location.search}`);
      write('push', snap, [0, depthOf(snap)]);
    }
  }

  function sync() {
    if (applying) return;
    if (pending) { dirty = true; return; }
    const snap = now();
    const s = store.get();
    const plan = planHistory(trail, cur, snap);
    if (plan.op === 'none') {
      // a landfall began or ended with nothing else changed: this entry must not bring it back
      if ((s.bridge || null) !== curBridge) write('replace', snap, trail);
      return;
    }
    if (plan.op !== 'go') { write(plan.op, snap, plan.trail); return; }
    // step back over the closed layers; the popstate it causes is ours (below), and `next` is written there
    pending = { at: plan.at, timer: setTimeout(settle, 800) };
    history.go(plan.delta);
  }
  /** The step back landed (or never came): write what is open now onto the entry we are on. */
  function settle(st) {
    if (!pending) return;
    clearTimeout(pending.timer);
    const at = st && st.atlas ? st.n : pending.at;
    pending = null;
    // no popstate in time (a slow device): the step went to `at` all the same (review M-5)
    const base = st && st.atlas && Array.isArray(st.trail) ? st.trail.slice(0, at) : trail.slice(0, at);
    const snap = now();
    write('replace', snap, [...base, depthOf(snap)]);
    if (dirty) { dirty = false; sync(); }
  }

  let queued = false;
  const schedule = () => { if (!queued) { queued = true; queueMicrotask(() => { queued = false; sync(); }); } };
  store.subscribe(schedule);

  // ---- Back / Forward ----
  function apply(snap, st) {
    applying = true;
    try {
      if (list.isOpen() && !snap.list) list.close({ fromHistory: true });
      const s = store.get();
      store.set({
        surface: snap.surface,
        selectedPlaceId: snap.place && index.placeById.has(snap.place) ? snap.place : null,
        selectedJourneyId: snap.journey && index.journeyById.has(snap.journey) ? snap.journey : null,
        player: !!snap.player,
        ...(snap.journey !== s.selectedJourneyId ? { step: 0 } : {}),
        bridge: bridgeFromHistory(st, snap.surface, sch),
      });
      const fix = settleInitial(store.get(), ctx);
      if (fix) store.set(fix);
      if (snap.list && !list.isOpen()) list.open({ fromHistory: true });
    } finally { applying = false; }
  }

  addEventListener('popstate', (e) => {
    const st = e.state;
    if (pending) {
      if (st && st.atlas && st.n === pending.at) { settle(st); return; }
      clearTimeout(pending.timer);
      pending = null;
    }
    let snap;
    const fromN = trail.length - 1;
    if (st && st.atlas && st.snap) {
      snap = st.snap;
      if (st.load !== LOAD && st.n < fromN) {
        // Back onto an entry from before a reload: open nothing that is closed now; if that closes nothing
        // either, keep stepping back
        const was = now();
        snap = clampBack(snap, was);
        if (sameSnap(snap, was) && st.n > 0) { trail = st.trail.slice(); history.back(); return; }
      }
      trail = Array.isArray(st.trail) ? st.trail.slice() : [0];
    } else {
      // a hash typed into the address bar, or an entry from before this page: a new entry over ours
      const h = parseHash(location.hash);
      snap = { ...BASE_SNAP, surface: h.surface, journey: h.journeyId, place: h.placeId };
      trail = [...trail, depthOf(snap)];
    }
    apply(snap, st);
    // what actually opened (unknown ids dropped, the view settled): written back when it differs
    const real = now();
    if (!sameSnap(real, snap) || !(st && st.atlas)) {
      write('replace', real, refitTrail(trail, depthOf(real)));
    } else { cur = real; curBridge = store.get().bridge || null; }
  });

  return {
    sync: schedule,
    setList(l) { list = l; },
  };
}
