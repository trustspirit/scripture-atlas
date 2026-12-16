// The Back stack (UI audit, finding 2 / UX 1): one browser-history entry per open layer — the list drawer
// (phones), the place card, the journey, the player, and the schematic under them — so the system Back
// closes the innermost layer in the same order Esc does, and never leaves the app while a layer is open.
// Pure, no DOM: js/ui/backstack.js reads the store and talks to `history`.
//
// Each entry carries the depths of the entries below it (`trail`, entry 0 = the bare map). The trail
// only ever rises, so stepping back always closes something, and the first entry is always the bare map.

/** What is open, as one entry remembers it. `list`: the phone list drawer. */
export function snapOf(state, list = false) {
  const journey = state.selectedJourneyId || null;
  const player = !!(journey && state.player);
  return {
    surface: state.surface === 'schematic' ? 'schematic' : 'map',
    journey,
    player,
    // while the player is up a selected place is its stop, not a card (layout.js layoutOf)
    place: player ? null : state.selectedPlaceId || null,
    list: !!list,
  };
}

export const BASE_SNAP = Object.freeze({ surface: 'map', journey: null, player: false, place: null, list: false });

/** How many layers are open: the schematic, a journey, its player, a card, the drawer — one each. */
export function depthOf(snap) {
  if (!snap) return 0;
  return (snap.surface === 'schematic' ? 1 : 0) + (snap.journey ? 1 : 0) + (snap.player ? 1 : 0) + (snap.place ? 1 : 0) + (snap.list ? 1 : 0);
}

export function sameSnap(a, b) {
  return !!a && !!b && a.surface === b.surface && a.journey === b.journey && a.player === b.player && a.place === b.place && a.list === b.list;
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
