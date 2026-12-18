// Which view shows the atlas: the world map or the Book of Mormon schematic. Pure rules applied
// by the store to every update, so a selection and the view it needs always change together.
import { personFilterPatch } from './people.js';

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
 * - A temple card (F4) closes when a place or a journey is picked, and on the schematic.
 * - F3: a journey pick closes the open person. A person opened or stepped shows the view its event is in
 *   (ctx.personView(id, step) → 'map' | 'schematic' | null; the Book of Mormon events are on the schematic),
 *   unless the patch names the view or picks a place. The eras and the year range are set aside while a
 *   person is open and come back when it closes (core/people.js personFilterPatch; ctx.collectionIds).
 */
export function surfacePatch(next, patch, prev, ctx) {
  const out = {};
  if ('selectedJourneyId' in patch && next.selectedJourneyId && !('selectedPlaceId' in patch) && next.selectedPlaceId) {
    out.selectedPlaceId = null;
  }
  if ('selectedJourneyId' in patch && next.selectedJourneyId && next.selectedPersonId && !('selectedPersonId' in patch)) {
    out.selectedPersonId = null;
    out.personStep = 0;
  }
  // `stacked` belongs to the person or journey picked with it: any other pick or close ends it
  if (next.stacked && !('stacked' in patch) && ('selectedPersonId' in patch || 'selectedJourneyId' in patch)) out.stacked = false;
  let surface = next.surface;
  const personMoved = next.selectedPersonId && !('selectedPersonId' in out) && ('selectedPersonId' in patch || 'personStep' in patch);
  if (personMoved && !('surface' in patch) && !('selectedPlaceId' in patch && next.selectedPlaceId) && ctx.personView) {
    const view = ctx.personView(next.selectedPersonId, next.personStep || 0);
    if (view) surface = view;
  }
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
  // F4: a temple card and a place card are one card slot: the newer pick closes the other; a journey pick
  // closes a temple card as it closes a place card; the schematic has no temples
  if (next.selectedTempleId && !('selectedTempleId' in patch)) {
    const placePicked = 'selectedPlaceId' in patch && next.selectedPlaceId;
    const journeyPicked = 'selectedJourneyId' in patch && next.selectedJourneyId;
    if (placePicked || journeyPicked || surface === 'schematic') out.selectedTempleId = null;
  } else if (next.selectedTempleId && surface === 'schematic') out.selectedTempleId = null;
  const bridge = 'bridge' in out ? out.bridge : next.bridge;
  if (bridge && (surface === 'map' || ('selectedJourneyId' in patch && next.selectedJourneyId))) out.bridge = null;
  const filters = personFilterPatch({ ...next, ...out }, patch, ctx.collectionIds || null);
  if (filters) Object.assign(out, filters);
  return Object.keys(out).length ? out : null;
}

/**
 * Extra patch for a state read from a deep link: the view follows the linked journey or place, so
 * `#journey=<schematic journey>` opens the schematic and `#view=schematic&place=<mapped place>` the map.
 */
export function settleInitial(state, ctx, { fromHistory = false } = {}) {
  const patch = {};
  if (state.selectedJourneyId) patch.selectedJourneyId = state.selectedJourneyId;
  if (state.selectedPlaceId) patch.selectedPlaceId = state.selectedPlaceId;
  // a linked temple card stays open over the linked journey (#journey=…&temple=…), as a temple picked
  // over an open journey does (actions.js templeFromMap)
  if (state.selectedTempleId) patch.selectedTempleId = state.selectedTempleId;
  // F3 a linked person: the view of its event shown; not on Back / Forward, where the entry's view wins (review I2)
  if (state.selectedPersonId && !fromHistory) patch.selectedPersonId = state.selectedPersonId;
  return surfacePatch(state, patch, state, ctx);
}
