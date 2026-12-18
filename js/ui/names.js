// F3 tappable names in an event's text: the names of the people data/people.json tags with that event (only
// theirs, each once, at its first mention: core/people.js nameRuns) are buttons that open the person view.
// Used by the place card, the unplaced events under 장소 and the person card.
import { nameRuns, displayName } from '../core/people.js';
import { el } from './dom.js';

/**
 * The event's text as a paragraph (`cls`), its people's names as buttons calling `onPick(personId)`. With the
 * people file not loaded yet (`people` null) the plain text. null when the event has no text. `exclude`: a
 * person whose name stays text (the person card's own person).
 */
export function eventTextEl(e, people, onPick, cls = 'pc-text', { exclude = null } = {}) {
  if (!e || !e.text) return null;
  if (!people) return el('p', { class: cls, text: e.text });
  const runs = nameRuns(e.text, e.id, people, { exclude });
  return el('p', { class: cls }, runs.map((r) => {
    if (!r.personId) return document.createTextNode(r.text);
    const p = people.byId.get(r.personId);
    const b = el('button', { class: 'pname', type: 'button', 'data-person': r.personId, title: `인물 보기: ${displayName(p)}`, text: r.text });
    b.addEventListener('click', (ev) => { ev.stopPropagation(); onPick(r.personId); });
    return b;
  }));
}
