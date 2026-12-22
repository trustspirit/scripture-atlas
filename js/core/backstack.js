// The Back stack (UI audit, finding 2 / UX 1): one browser-history entry per open layer — the list drawer
// (phones), the place card, the journey, the player, and the schematic under them — so the system Back
// closes the innermost layer in the same order Esc does, and never leaves the app while a layer is open.
// Pure, no DOM: js/ui/backstack.js reads the store and talks to `history`.
//
// Each entry carries the depths of the entries below it (`trail`, entry 0 = the bare map). The trail
// only ever rises, so stepping back always closes something, and the first entry is always the bare map.

/** What is open, as one entry remembers it. `list`: the phone list drawer; `pop`: a popover over a card (F1). */
export function snapOf(state, list = false, pop = false) {
  const journey = state.selectedJourneyId || null;
  const player = !!(journey && state.player);
  return {
    surface: state.surface === 'schematic' ? 'schematic' : 'map',
    journey,
    player,
    // the stop played: a reload or Back comes back to it
    step: player ? state.step || 0 : 0,
    // while the player is up a selected place is its stop, not a card (layout.js layoutOf)
    place: player ? null : state.selectedPlaceId || null,
    // F4: a temple card is a card layer of its own
    temple: player ? null : state.selectedTempleId || null,
    // F3: a person is a layer as a journey is (never both open), at its step; one opened over a card or a
    // person it replaced (a name tapped, a journey from a person card) is `stacked`: the depth of what it
    // replaced, counted as layers under it, so it is always deeper and Back returns there — a name tapped
    // in a stacked person's card stacks again (B over a card, C over B, …)
    person: journey ? null : state.selectedPersonId || null,
    pstep: !journey && state.selectedPersonId ? state.personStep || 0 : 0,
    stacked: journey || state.selectedPersonId ? Number(state.stacked) || 0 : 0,
    list: !!list,
    pop: !!pop,
  };
}

export const BASE_SNAP = Object.freeze({ surface: 'map', journey: null, player: false, step: 0, place: null, temple: null, person: null, pstep: 0, stacked: 0, list: false, pop: false });

/** How many layers are open: the schematic, a journey or a person, its player, a card (place or temple), the drawer, a popover — one each. */
export function depthOf(snap) {
  if (!snap) return 0;
  return (snap.surface === 'schematic' ? 1 : 0) + (snap.journey || snap.person ? 1 : 0) + (Number(snap.stacked) || 0) + (snap.player ? 1 : 0) + (snap.place || snap.temple ? 1 : 0) + (snap.list ? 1 : 0) + (snap.pop ? 1 : 0);
}

/**
 * Whether Escape's next close (core/actions.js closeInnermost: a card, then the player, then the journey or
 * person) is a stacked person or journey's: that steps Back one entry instead, to what it was opened over
 * (closing it would drop that too).
 */
export function closesStacked(state) {
  if (!state.stacked || state.player || state.selectedTempleId || state.selectedPlaceId) return false;
  return !!(state.selectedJourneyId || state.selectedPersonId);
}

export function sameSnap(a, b) {
  return !!a && !!b && a.surface === b.surface && a.journey === b.journey && a.player === b.player && (a.step || 0) === (b.step || 0) && a.place === b.place
    && (a.temple || null) === (b.temple || null) && (a.person || null) === (b.person || null)
    && (a.pstep || 0) === (b.pstep || 0) && (Number(a.stacked) || 0) === (Number(b.stacked) || 0) && a.list === b.list && !!a.pop === !!b.pop;
}

/**
 * After a reload only some layers come back (not the player, not the drawer), but the entries the page
 * made before it still remember them. `trail` is lowered so it rises to `depth` at its top again: entries
 * left deeper than the ones above them read as the floor, so closing a layer steps back past them.
 */
export function refitTrail(trail, depth) {
  const t = trail.length ? trail.slice() : [0];
  t[t.length - 1] = depth;
  for (let i = t.length - 2; i >= 0; i--) t[i] = Math.max(0, Math.min(t[i], t[i + 1] - 1));
  t[0] = 0;
  return t;
}

/**
 * Back onto an entry from an earlier page load (before a reload): it may remember a layer that is no
 * longer open — the player, the drawer. Back never opens anything, so such layers are dropped; the result
 * equal to `cur` means the entry closes nothing, and the caller steps back once more.
 */
export function clampBack(target, cur) {
  return {
    surface: cur.surface === 'schematic' ? target.surface : 'map',
    journey: cur.journey ? target.journey : null,
    player: !!(cur.player && target.player),
    step: cur.player && target.player ? target.step || 0 : 0,
    place: cur.place ? target.place : null,
    temple: cur.temple ? target.temple || null : null,
    person: cur.person ? target.person || null : null,
    pstep: cur.person ? target.pstep || 0 : 0,
    stacked: cur.stacked && target.stacked ? Number(target.stacked) || 0 : 0,
    list: !!(cur.list && target.list),
    pop: !!(cur.pop && target.pop),
  };
}

/**
 * What to do with history when the open layers change from `cur` (the current entry, index trail.length-1)
 * to `next`:
 * - {op: 'none'} nothing changed;
 * - {op: 'push'} a layer opened over the others (deeper than the current entry);
 * - {op: 'replace'} as deep as before (place A → place B, the player → a stop's card): the entry is reused;
 * - {op: 'go', delta, at} shallower: step back to entry `at` (`delta` < 0) and write `next` there, so the
 *   entries left above are the ones the reader closed (Forward reopens them).
 * `trail` is the new trail in every case but 'none'.
 */
export function planHistory(trail, cur, next) {
  if (sameSnap(cur, next)) return { op: 'none' };
  const n = trail.length - 1;
  const d = depthOf(next);
  if (n < 0) return { op: 'replace', trail: [d] };
  if (d > trail[n]) return { op: 'push', trail: [...trail, d] };
  if (d === trail[n] || n === 0) return { op: 'replace', trail: [...trail.slice(0, n), d] };
  // shallower: the lowest entry of the run at the top that is at least as deep as `next`
  let at = n;
  while (at > 0 && trail[at - 1] >= d) at--;
  if (at === n) return { op: 'replace', trail: [...trail.slice(0, n), d] };
  return { op: 'go', delta: at - n, at, trail: [...trail.slice(0, at), d] };
}

/**
 * A step back (history.go) has landed on an entry of depth `landed`; `now` is what is open by then. Something
 * opened while the step was on its way (a popover closed by the tap that opened the guide, F5) and goes deeper
 * than that entry: it is pushed over it ('push'), so Back returns there. Otherwise the entry is rewritten with
 * what is open ('replace'). `landed` null (no entry of ours, or the step never came): 'replace'.
 */
export function settleOp(landed, now) {
  return Number.isFinite(landed) && depthOf(now) > landed ? 'push' : 'replace';
}
