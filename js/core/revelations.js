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
 * [{ref, label, date, where, url, eventId}]. Events with no place never count.
 */
export function revelationsAt(events, placeId) {
  if (!placeId) return [];
  const seen = new Map();
  for (const e of events || []) {
    if (!e || e.placeId !== placeId || !Array.isArray(e.received)) continue;
    for (const r of e.received) {
      if (!r || !isReceivedRef(r.ref) || seen.has(r.ref)) continue;
      seen.set(r.ref, { ref: r.ref, label: revelationLabel(r.ref), date: r.date || '', where: r.where || '', url: scriptureUrl(r.ref), eventId: e.id });
    }
  }
  return [...seen.values()].sort((a, b) => order(a.ref) - order(b.ref));
}
