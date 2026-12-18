// "이 일과 관련된 곳": the places an event names as related (relatedPlaceIds), each a link to its card. Shared
// by every place an event is drawn whole: the 경전 사건 list, the 교리와 성약 rows and the unplaced events.
import { relatedPlacesOf } from '../core/query.js';
import { el } from './dom.js';

/** The block for event `e`, or null when it names no related place. */
export function relatedPlacesEl(index, e) {
  const places = relatedPlacesOf(index, e);
  if (!places.length) return null;
  return el('div', { class: 'pc-ev__att' }, [
    el('h5', { class: 'pc-ev__attk', text: '이 일과 관련된 곳' }),
    el('ul', { class: 'pc-list' }, places.map(p => el('li', { class: 'pc-att' }, [
      el('a', { class: 'link', href: `#place=${encodeURIComponent(p.id)}`, text: p.nameKo }),
    ]))),
  ]);
}
