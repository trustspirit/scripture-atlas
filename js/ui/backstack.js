// The Back stack (core/backstack.js): the one owner of the URL hash and browser history. Every layer —
// the phone list drawer, a place card, a journey, its player, the schematic — has its own entry, so the
// system Back (Android, a browser's ←) closes the innermost one, in the order Esc uses, and the app is
// never left while anything is open. Step changes, place → place and the like rewrite the current entry.
// A deep link (#place, #journey, #view) is put over a bare-map entry, so Back from it stays in the app;
// Forward reopens what Back closed.
import { parseHash, hashFor, linkFilters } from '../core/hash.js';
import { bridgeFromHistory } from '../core/bridge.js';
import { snapOf, depthOf, sameSnap, planHistory, refitTrail, clampBack, settleOp, BASE_SNAP } from '../core/backstack.js';
import { outsidePerson } from '../core/people.js';

// this page load: entries stamped with another one were made before a reload
const LOAD = Math.random().toString(36).slice(2, 10);

/**
 * `list`: {isOpen(), open({fromHistory}), close({fromHistory})} — the phone drawer (may be set later through
 * the returned `setList`); a popover the same way through `setPop` ({isOpen(), close({fromHistory})}). Returns {sync, setList, setPop}: call sync() whenever a layer outside the store opened or
 * closed (the drawer); store changes are followed on their own.
 */
export function mountBackStack({ store, index, sch, ctx, collectionIds = null }) {
  const { act } = store;
  let list = { isOpen: () => false, open() {}, close() {} };
  // a popover over a card (F1 「그때의 왕과 선지자」): one entry, closed by Back, never reopened by Forward
  let pop = { isOpen: () => false, close() {} };
  const urlFor = (s) => hashFor(s) || `${location.pathname}${location.search}`;
  const entry = (snap, trail, s) => ({ atlas: 1, load: LOAD, n: trail.length - 1, trail, snap, surface: snap.surface, bridge: s.bridge || null });

  let trail = [0];
  let cur = BASE_SNAP;
  let curBridge = null;
  let curDup = false; // the current entry is a remade copy of the one below it (see remake)
  let pending = null; // {at, timer, push?}: stepping back with history.go, waiting for its popstate
  let dirty = false;
  let applying = false;
  // Forward entries left by a Back: the highest entry index this page wrote (review 43b M-2)
  let top = 0;
  // The entry under the current one, when the current one was pushed with no user activation (a deep link
  // at boot, the start drawer opened by itself): Chrome lets Back skip such an entry and leave the app, so
  // it is made again on the reader's first tap or key (review 43b M-4; see remake).
  let unactivated = null;

  const now = () => snapOf(store.get(), list.isOpen(), pop.isOpen());
  const activeNow = () => !(typeof navigator !== 'undefined' && navigator.userActivation) || navigator.userActivation.isActive;
  function write(op, snap, nextTrail) {
    const s = store.get();
    const st = entry(snap, nextTrail, s);
    if (op === 'push') {
      unactivated = activeNow() ? null : { snap: cur, bridge: curBridge };
      history.pushState(st, '', urlFor(s));
    } else history.replaceState(st, '', urlFor(s));
    trail = nextTrail;
    top = op === 'push' ? nextTrail.length - 1 : Math.max(top, nextTrail.length - 1);
    cur = snap;
    curBridge = s.bridge || null;
    curDup = false;
  }
  const snapUrl = (snap) => hashFor({ surface: snap.surface, selectedJourneyId: snap.journey, player: snap.player, step: snap.step, personStep: snap.pstep, selectedPlaceId: snap.place, selectedTempleId: snap.temple || null, selectedPersonId: snap.person || null })
    || `${location.pathname}${location.search}`;

  /**
   * The reader's first tap or key: an entry pushed with no user activation is pushed again, now with it.
   * The entry it stood on is rewritten as a copy of the one below (`dup`), so the stack reads
   * [below, below (copy), current]; Back from the copy steps over the original (popstate below).
   */
  function remake() {
    if (!unactivated || pending || applying || !activeNow()) return;
    const n = trail.length - 1;
    const below = unactivated;
    unactivated = null;
    if (n < 1) return;
    const s = store.get();
    history.replaceState({ ...entry(below.snap, trail.slice(0, n), { bridge: below.bridge }), dup: true }, '', snapUrl(below.snap));
    history.pushState(entry(cur, trail, s), '', urlFor(s));
  }
  for (const type of ['pointerup', 'touchend', 'keydown']) {
    addEventListener(type, (e) => { if (e.isTrusted && !(type === 'keydown' && e.key === 'Escape')) remake(); }, { capture: true });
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
    const n = trail.length - 1;
    if (plan.op === 'replace' && n > 0 && n < top) {
      // entries ahead (Forward) remember what this entry used to be: step back one and push over it instead,
      // which drops them (review 43b M-2: Back, then another journey, then Forward reopened the old one)
      pending = { at: n - 1, push: true, timer: setTimeout(settle, 800) };
      history.go(-1);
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
    const push = !!pending.push;
    pending = null;
    // no popstate in time (a slow device): the step went to `at` all the same (review M-5)
    const base = st && st.atlas && Array.isArray(st.trail) ? st.trail.slice(0, at + (push ? 1 : 0)) : trail.slice(0, at + (push ? 1 : 0));
    const snap = now();
    if (push) {
      // back on the entry below: keep it, and put what is open now over it (Forward entries dropped)
      if (st && st.atlas && st.snap) { cur = st.snap; curBridge = st.bridge || null; }
      trail = base;
      write('push', snap, [...base, depthOf(snap)]);
    } else if (st && st.atlas && st.snap && Array.isArray(st.trail) && settleOp(st.trail[at], snap) === 'push') {
      // something opened while stepping back (F5: the tap that closed a popover opened the guide): the entry
      // landed on keeps what it was, and what is open now goes over it
      cur = st.snap; curBridge = st.bridge || null; trail = st.trail.slice(0, at + 1);
      write('push', snap, [...trail, depthOf(snap)]);
    } else write('replace', snap, [...base, depthOf(snap)]);
    if (dirty) { dirty = false; sync(); }
  }

  let queued = false;
  const schedule = () => { if (!queued) { queued = true; queueMicrotask(() => { queued = false; sync(); }); } };
  store.subscribe(schedule);

  // ---- Back / Forward ----
  function apply(snap, st) {
    applying = true;
    try {
      if (pop.isOpen() && !snap.pop) pop.close({ fromHistory: true });
      if (list.isOpen() && !snap.list) list.close({ fromHistory: true });
      act.restoreHistory(snap, {
        placeId: snap.place && index.placeById.has(snap.place) ? snap.place : null,
        journeyId: snap.journey && index.journeyById.has(snap.journey) ? snap.journey : null,
        // a temple id unknown to the file is dropped by the card once the file is in (main.js)
        templeId: snap.temple && !snap.place ? snap.temple : null,
        // F3 likewise a person id unknown to data/people.json (ui/person.js)
        personId: snap.person && !snap.journey && index.personIds.has(snap.person) ? snap.person : null,
        bridge: bridgeFromHistory(st, snap.surface, sch),
      });
      // an entry of ours keeps the view it remembers (a person stepped onto the schematic, review I2); a typed
      // link settles as at startup
      act.settleView(ctx, { fromHistory: !!(st && st.atlas) });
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
    let linked = null;
    let linkedFilters = null;
    const fromN = trail.length - 1;
    const leftDup = curDup;
    curDup = !!(st && st.dup);
    unactivated = null;
    // Back from a remade copy onto the entry it copies (remake): nothing changes, so it is one Back more
    if (leftDup && st && st.atlas && st.snap && st.n === fromN && sameSnap(st.snap, cur)) { history.back(); return; }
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
      // an old #hymn= / #saints= / collections= link (Task 54) opens the card that holds it, scrolled to it,
      // with the eras and years it needs switched on (as at startup: ui/surface.js stateFromHash)
      // a link that closes an open person is read against the filters the reader had before it (the person
      // view's are set aside), and its own filters are applied after the close, which puts those back: the
      // link's win (review M1)
      const person = h.journeyId ? null : h.personId;
      const base = person ? store.get() : outsidePerson(store.get());
      const found = linkFilters(h.placeId ? { ...h, hymnId: null, saintsId: null } : h, index, base, collectionIds);
      linked = found.link;
      linkedFilters = found.filters;
      const place = h.placeId || (linked ? linked.placeId : null);
      snap = { ...BASE_SNAP, surface: h.surface, journey: h.journeyId, place, temple: place ? null : h.templeId, person,
        player: !!(h.journeyId && h.stop), step: h.journeyId && h.stop ? h.stop - 1 : 0, pstep: person && h.stop ? h.stop - 1 : 0 };
      trail = [...trail, depthOf(snap)];
    }
    apply(snap, st);
    if (linkedFilters) act.filtersFromLink(linkedFilters);
    if (linked) act.focusSection(linked.focus);
    // what actually opened (unknown ids dropped, the view settled): written back when it differs
    const real = now();
    if (!sameSnap(real, snap) || !(st && st.atlas)) {
      write('replace', real, refitTrail(trail, depthOf(real)));
    } else { cur = real; curBridge = store.get().bridge || null; }
    top = Math.max(top, fromN);
  });

  return {
    sync: schedule,
    /** One step Back, as the browser's (a stacked person's close, Esc over it); false when there is no entry to step back to. */
    back() {
      if (pending || trail.length < 2) return false;
      history.back();
      return true;
    },
    setList(l) { list = l; },
    setPop(p) { pop = p; },
  };
}
