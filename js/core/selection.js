// Selected-place emphasis as feature-state (no DOM / no MapLibre).
// Selecting a place must not change any layer filter or layout property: either one makes MapLibre
// re-lay out every symbol of the source and re-run collision, so neighbouring names drop out and fade
// back in, and the selected name jumps to another side. Only feature-state (paint) changes here.

/** Feature-state for a place that is not selected. */
export const UNSELECTED = Object.freeze({ selected: false, fallback: false });

/**
 * Feature-state updates for a selection change from `prev` to `next` (ids or null), as [id, state] pairs.
 * The new selection starts without the fallback label; `fallbackFor` decides it once placement is known.
 */
export function selectionPatch(prev, next) {
  if ((prev || null) === (next || null)) return [];
  const out = [];
  if (prev) out.push([prev, UNSELECTED]);
  if (next) out.push([next, { selected: true, fallback: false }]);
  return out;
}

/**
 * Whether the selected place needs its always-on fallback name: when its regular label is hidden
 * (a journey is open and place names are off) or lost the collision (not placed) while on screen.
 * An off-screen place keeps whatever it has, so panning it back in does not show both names.
 * `belowMinzoom`: the map is below the place's minzoom, so its label is filtered out, not collided.
 */
export function fallbackFor({ selected, namesHidden = false, placed = false, onScreen = true, current = false, belowMinzoom = false }) {
  if (!selected) return false;
  // A detail place (minzoom) below its zoom is not drawn at all: its name did not lose a collision, and a
  // bold name there would cover the city it lies in (Task 33: 「안토니아 요새」 over 「예루살렘」).
  if (belowMinzoom && !namesHidden) return false;
  if (namesHidden) return true;
  if (!onScreen) return current;
  return !placed;
}

/**
 * Feature-state of each journey stop name (`members`: the place ids of each badge, in order) for the
 * selected place `id`. `cover` is the index of the stop name that stands for the selected place (a stop
 * of that place alone whose name is drawn beside it), or null when none does and the selected place's own
 * name is drawn instead; undefined while that is not yet known (any stop of the place alone counts).
 * The covering name is emphasised in place (`sel`); other stop names that include the place are hidden
 * (`hide`) but keep their spot. Neither changes collision, so no other stop name moves.
 */
export function badgeSelection(members, id, cover) {
  return members.map((m, i) => {
    const has = !!id && m.includes(id);
    const sel = has && (cover === undefined ? m.length === 1 : i === cover);
    return { sel, hide: has && !sel };
  });
}
