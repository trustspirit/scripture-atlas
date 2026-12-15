// Collection rule (Task 38, Task 40): `pgp` holds only what the Pearl of Great Price text records; every
// Church-history item, Doctrine and Covenants events and journeys included, is `history` (교회 역사). There is
// no `dc` collection: a history item's 교성 / 공식 선언 refs render as scripture links like any other ref.
// An item's scripture grounding is its references: an event's own refs, or for a journey its own refs (e.g.
// the revelation that sent it), the refs on its stops and on the events its stops point to. Pure, no DOM.

import { parseScriptureRef } from './refs.js';

/** Collections whose items must carry a reference into their own book, with the volume it must be in. */
export const GROUNDED = { pgp: 'pgp' };

/** Volume ('ot' | 'nt' | 'bofm' | 'dc-testament' | 'pgp') of a reference, or null. "공식 선언 1" is D&C. */
export function refVolume(ref) {
  if (/^공식 선언 \d/.test(String(ref || '').trim())) return 'dc-testament';
  const r = parseScriptureRef(ref);
  return r ? r.vol : null;
}

/** All scripture references an event or journey carries (journey: its own refs, its stops' and stop events' refs). */
export function itemRefs(item, eventById = new Map()) {
  if (!item) return [];
  if (!Array.isArray(item.stops)) return [...(item.refs || [])];
  return [...(item.refs || []), ...item.stops.flatMap(s => [...(s.refs || []), ...((eventById.get(s.eventId) || {}).refs || [])])];
}

/** True when the item carries a reference into the volume its collection requires (or needs none). */
export function isGrounded(item, eventById) {
  const vol = GROUNDED[item && item.collection];
  return !vol || itemRefs(item, eventById).some(r => refVolume(r) === vol);
}

/** One message per pgp event or journey that carries no reference into its own book. */
export function collectionRuleErrors(ds) {
  const events = ds.events || [];
  const eventById = new Map(events.map(e => [e.id, e]));
  return [...events.map(e => ['event', e]), ...(ds.journeys || []).map(j => ['journey', j])]
    .filter(([, x]) => !isGrounded(x, eventById))
    .map(([kind, x]) => `${kind} ${x.id} is in ${x.collection} but carries no 모세/아브/조마/조역/신개 ref`);
}
