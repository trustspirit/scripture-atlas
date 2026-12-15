// The route legend (line styles) and the "approximate" note, shown in the journey panel header and the
// player header — never over the map (Task 18 fix 8). One line; on phones the note is shortened.
import { ROUTE_NOTE } from '../core/journey.js';
import { el } from './dom.js';

const SAMPLE = { land: 'land', sea: 'sea', dashed: 'dashed', trail: 'trail', unknown: 'sea ln--faint', loose: 'land ln--faint', alt: 'alt' };
const SHORT_NOTE = { [ROUTE_NOTE]: '경로는 대략적' };

/** `key` = core/journey.js routeKey() result (null → nothing). */
export function routeKeyEl(key, color) {
  if (!key) return null;
  return el('p', { class: 'route-key', style: `--c:${color}`, 'aria-label': '경로 범례' }, [
    ...key.rows.map(r => el('span', { class: 'route-key__r' }, [
      el('span', { class: `ln ln--${SAMPLE[r.kind]}`, 'aria-hidden': 'true' }), el('span', { text: r.label }),
    ])),
    el('span', { class: 'route-key__note' }, [
      el('span', { class: 'route-key__long', text: key.note }),
      el('span', { class: 'route-key__short', 'aria-hidden': 'true', text: SHORT_NOTE[key.note] || key.note }),
    ]),
  ]);
}
