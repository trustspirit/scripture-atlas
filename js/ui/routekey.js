// The route legend (line styles, and the marks of the recorded vehicles) and the "approximate" note, shown in
// the journey panel header and the player header — never over the map (Task 18 fix 8). One line; on phones the
// note is shortened.
import { ROUTE_NOTE } from '../core/journey.js';
import { glyphSvgParts, GLYPHS } from '../core/vehicles.js';
import { vesselSvgParts, VESSELS } from '../core/vessel.js';
import { INK } from '../core/glyphs.js';
import { el, svgEl } from './dom.js';

const SAMPLE = { land: 'land', sea: 'sea', dashed: 'dashed', rail: 'rail', air: 'air', trail: 'trail', unknown: 'sea ln--faint', loose: 'land ln--faint', alt: 'alt' };
const SHORT_NOTE = { [ROUTE_NOTE]: '경로는 대략적' };

const parts = (list) => list.map(p => svgEl(p.tag, p.attrs));

/**
 * The small engraved sample of a vehicle's mark (Task 61), as the player draws it: two footprints, two hoof
 * prints or a pair of ruts heading right, the ship, the car, or the ink dot of an unrecorded land leg.
 */
function markSample(mark, color) {
  if (mark === 'ship') {
    const v = VESSELS.ship;
    return svgEl('svg', { class: 'route-key__mk', width: 20, height: 18, viewBox: `0 0 ${v.w} ${v.h}`, 'aria-hidden': 'true' }, parts(vesselSvgParts('ship', color)));
  }
  if (mark === 'car' || mark === 'dot' || mark === 'rider') {
    const g = GLYPHS[mark];
    return svgEl('svg', { class: 'route-key__mk', width: mark === 'dot' ? 10 : mark === 'rider' ? 24 : 20, height: mark === 'dot' ? 10 : mark === 'rider' ? 17 : 12, viewBox: `0 0 ${g.w} ${g.h}`, 'aria-hidden': 'true' }, parts(glyphSvgParts(mark, color, INK)));
  }
  // track marks: drawn toes up, turned to head right like the legend's lines; two of them (one for ruts)
  const g = GLYPHS[mark];
  const n = mark === 'rut' ? 1 : 2;
  const kids = [];
  for (let k = 0; k < n; k++) {
    const y = mark === 'rut' ? 0 : k ? 3 : -3; // left/right of the way
    kids.push(svgEl('g', { transform: `translate(${4 + k * 11} ${8 + y}) rotate(90) translate(${-g.w / 2} ${-g.h / 2})` }, parts(glyphSvgParts(mark, color, INK))));
  }
  return svgEl('svg', { class: 'route-key__mk', width: 22, height: 16, viewBox: '-4 0 26 16', 'aria-hidden': 'true' }, kids);
}

/** `key` = core/journey.js routeKey() result (null → nothing). */
export function routeKeyEl(key, color) {
  if (!key) return null;
  return el('p', { class: 'route-key', style: `--c:${color}`, 'aria-label': '경로 범례' }, [
    ...key.rows.map(r => el('span', { class: 'route-key__r' }, [
      r.kind === 'mark' ? markSample(r.mark, color) : el('span', { class: `ln ln--${SAMPLE[r.kind]}`, 'aria-hidden': 'true' }),
      el('span', { text: r.label }),
    ])),
    el('span', { class: 'route-key__note' }, [
      el('span', { class: 'route-key__long', text: key.note }),
      el('span', { class: 'route-key__short', 'aria-hidden': 'true', text: SHORT_NOTE[key.note] || key.note }),
    ]),
  ]);
}
