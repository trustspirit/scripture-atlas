// "이곳에서 받은 계시": the Doctrine and Covenants sections (and Official Declarations) that their Korean
// headings say were received at a place. An event lists them in `received` ({ref, date, where?}): `date`
// and `where` are the heading's own words. Pure, no DOM — js/ui/detail.js draws the list.
import { scriptureUrl } from './refs.js';

const RECEIVED = /^(?:교성 (\d+)|공식 선언 ([12]))$/;

/** True for a whole-section reference that `received` may hold: "교성 1"–"교성 138", "공식 선언 1"–"2". */
export function isReceivedRef(ref) {
  const m = RECEIVED.exec(String(ref || ''));
  if (!m) return false;
  return m[2] !== undefined || (Number(m[1]) >= 1 && Number(m[1]) <= 138);
}

/** Sort key: sections in order, then the Official Declarations. */
const order = (ref) => {
  const m = RECEIVED.exec(ref);
  return m[2] !== undefined ? 1000 + Number(m[2]) : Number(m[1]);
};

/** "교성 76" → "교리와 성약 76편"; "공식 선언 1" stays as it is. */
export function revelationLabel(ref) {
  const m = RECEIVED.exec(String(ref || ''));
  if (!m) return String(ref || '');
  return m[2] !== undefined ? `공식 선언 ${m[2]}` : `교리와 성약 ${m[1]}편`;
}

/**
 * The sections received at `placeId` among `events`, in section order (each once):
 * [{ref, label, date, where, note, url, eventId, event, own}]. Events with no place never count.
 * `note` (data) marks a section that is not a revelation as such (회의록, 편지, 순교 기록 …) or, for the
 * Official Declarations, that the date is the conference's acceptance; the card lists those apart.
 * `own` = the event exists only for this section (see isSectionEvent), so the row carries its text.
 */
export function revelationsAt(events, placeId) {
  if (!placeId) return [];
  const seen = new Map();
  for (const e of events || []) {
    if (!e || e.placeId !== placeId || !Array.isArray(e.received)) continue;
    for (const r of e.received) {
      if (!r || !isReceivedRef(r.ref) || seen.has(r.ref)) continue;
      seen.set(r.ref, {
        ref: r.ref, label: revelationLabel(r.ref), date: r.date || '', where: r.where || '', note: r.note || '',
        url: scriptureUrl(r.ref), eventId: e.id, event: e, own: isSectionEvent(e),
      });
    }
  }
  return [...seen.values()].sort((a, b) => order(a.ref) - order(b.ref));
}

/**
 * A per-section event made only to record where a section was received ("dc-section-N" / "dc-sections-N-M",
 * Task 31). On a place card it lives in "이곳에서 받은 계시", not in the event list; the older narrative
 * events that also carry `received` (dc-liberty-jail, dc-kirtland-temple-keys …) stay in the event list.
 */
export function isSectionEvent(e) {
  return !!e && Array.isArray(e.received) && /^dc-sections?-\d/.test(String(e.id));
}

/** The events for the "경전 사건" list: everything but the per-section events. */
export function narrativeEvents(events) {
  return (events || []).filter(e => !isSectionEvent(e));
}
