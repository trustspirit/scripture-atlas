// Which view shows the atlas: the world map or the Book of Mormon schematic. Pure rules applied
// by the store to every update, so a selection and the view it needs always change together.

/**
 * Extra patch for `next` (= prev + patch). ctx.journeyView(id) → 'map' | 'schematic' | null,
 * ctx.placeKind(id) → 'map' (has a coordinate) | 'schematic' (on the schematic) | 'none'.
 * - Selecting a journey shows the view it is drawn in.
 * - Selecting a place shows the view it can be seen in (unless the patch names the view).
 * - A journey that cannot be drawn in the resulting view is closed (the place card stays).
 * - The Lehi bridge state ends on the map or when a journey is selected.
 * - Picking a journey closes the open place card, unless the same update picks a place — also when it
 *   is the journey already open (a stop's card, then the journey again from the list, ruler or search);
 *   picking a place while a journey is open keeps the journey. Every non-null selectedJourneyId in a
 *   patch is a pick: the history restore (ui/backstack.js) names the place in the same patch.
 */
export function surfacePatch(next, patch, prev, ctx) {
  const out = {};
  if ('selectedJourneyId' in patch && next.selectedJourneyId && !('selectedPlaceId' in patch) && next.selectedPlaceId) {
    out.selectedPlaceId = null;
  }
  let surface = next.surface;
  if ('selectedJourneyId' in patch && next.selectedJourneyId) {
    const view = ctx.journeyView(next.selectedJourneyId);
    if (view && view !== surface) surface = view;
  } else if ('selectedPlaceId' in patch && next.selectedPlaceId && !('surface' in patch)) {
    const kind = ctx.placeKind(next.selectedPlaceId);
    if (kind === 'schematic' && surface !== 'schematic') surface = 'schematic';
    else if (kind === 'map' && surface === 'schematic') surface = 'map';
  }
  if (surface !== next.surface) out.surface = surface;
  if (surface !== prev.surface || 'surface' in patch) {
    const id = next.selectedJourneyId;
    if (id && ctx.journeyView(id) && ctx.journeyView(id) !== surface) {
      out.selectedJourneyId = null;
      out.player = false;
      out.step = 0;
    }
  }
  const bridge = 'bridge' in out ? out.bridge : next.bridge;
  if (bridge && (surface === 'map' || ('selectedJourneyId' in patch && next.selectedJourneyId))) out.bridge = null;
  return Object.keys(out).length ? out : null;
}

/**
 * Extra patch for a state read from a deep link: the view follows the linked journey or place, so
 * `#journey=<schematic journey>` opens the schematic and `#view=schematic&place=<mapped place>` the map.
 */
export function settleInitial(state, ctx) {
  const patch = {};
  if (state.selectedJourneyId) patch.selectedJourneyId = state.selectedJourneyId;
  if (state.selectedPlaceId) patch.selectedPlaceId = state.selectedPlaceId;
  return surfacePatch(state, patch, state, ctx);
}
