// Collection rule (Task 38, 40, 44, 54): items are classified by era, not by the book that records them.
// 구약 (ot) holds the Old Testament era, the books of Moses and Abraham (Enoch included); 신약 (nt) the New
// Testament era, Joseph Smith—Matthew included; 교회 역사 (history) the Restoration on, Joseph Smith—History
// and the Doctrine and Covenants included. There is no `pgp` or `dc` collection: a ref into those books
// still renders as a scripture link like any other ref. An item's scripture grounding is its references:
// an event's own refs, or for a journey its own refs (e.g. the revelation that sent it), the refs on its
// stops and on the events its stops point to. Pure, no DOM.

import { parseScriptureRef } from './refs.js';

/**
 * Collections that no longer exist (merged by era); the validator rejects them. Task 54: 「성도들」 and 찬송가
 * are no longer collections but information attached to the event and place cards of their era (a chapter
 * to 교회 역사, a hymn to the era of the event or place it belongs to).
 */
export const RETIRED_COLLECTIONS = Object.freeze(['dc', 'pgp', 'saints', 'hymns']);

/**
 * Where a retired collection's items now are, for old links that name it (`#collections=saints`): the era
 * collection, or null when they spread over every era (찬송가) and the link's other collections decide.
 */
export const COLLECTION_SUCCESSOR = Object.freeze({ dc: 'history', saints: 'history', pgp: null, hymns: null });

/** The era collection a 「성도들」 chapter belongs to. */
export const SAINTS_ERA = 'history';

/** The era collection of each Pearl of Great Price book (모세/아브 → 구약, 조마 → 신약, 조역/신개 → 교회 역사). */
export const PGP_BOOK_ERA = Object.freeze({ 모세: 'ot', 아브: 'ot', 조마: 'nt', 조역: 'history', 신개: 'history' });
const VOLUME_ERA = { ot: 'ot', nt: 'nt', bofm: 'bom', 'dc-testament': 'history' };

/** Volume ('ot' | 'nt' | 'bofm' | 'dc-testament' | 'pgp') of a reference, or null. "공식 선언 1" is D&C. */
export function refVolume(ref) {
  if (/^공식 선언 \d/.test(String(ref || '').trim())) return 'dc-testament';
  const r = parseScriptureRef(ref);
  return r ? r.vol : null;
}

/** The era collection a reference belongs to ('ot' | 'nt' | 'bom' | 'history'), or null for an unknown book. */
export function refEra(ref) {
  const vol = refVolume(ref);
  if (vol !== 'pgp') return VOLUME_ERA[vol] || null;
  return PGP_BOOK_ERA[parseScriptureRef(ref).book] || null;
}

/** All scripture references an event or journey carries (journey: its own refs, its stops' and stop events' refs). */
export function itemRefs(item, eventById = new Map()) {
  const list = (x) => (Array.isArray(x) ? x : []);
  if (!item) return [];
  if (!Array.isArray(item.stops)) return [...list(item.refs)];
  return [...list(item.refs), ...item.stops.flatMap(s => (s ? [...list(s.refs), ...list((eventById.get(s.eventId) || {}).refs)] : []))];
}

/**
 * True unless the item rests on a Pearl of Great Price ref and none of its refs is of its own era (a 모세서
 * event filed under 교회 역사, say). Items with no PGP ref are not judged here.
 */
export function isInEra(item, eventById) {
  const refs = itemRefs(item, eventById);
  if (!refs.some(r => refVolume(r) === 'pgp')) return true;
  return refs.some(r => refEra(r) === item.collection);
}

/** Messages for a retired collection, and for each event or journey with PGP refs filed outside their era. */
export function collectionRuleErrors(ds) {
  const events = ds.events || [];
  const eventById = new Map(events.map(e => [e.id, e]));
  return [
    ...(ds.collections || []).filter(c => RETIRED_COLLECTIONS.includes(c && c.id)).map(c => `retired collection: ${c.id}`),
    ...[...events.map(e => ['event', e]), ...(ds.journeys || []).map(j => ['journey', j])]
      .filter(([, x]) => !isInEra(x, eventById))
      .map(([kind, x]) => `${kind} ${x.id} is in ${x.collection} but its refs are of another era`),
  ];
}
