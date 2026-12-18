// F2 a journey's elevation profile: one ink hairline on paper (d1: no fills, no gradients), the highest and
// lowest elevation beside it, the stops as ticks on its base line, and — while the journey is stepped or
// played — the current stop as a dot on the line. The numbers are estimates (data/journey-metrics.json, from
// an open DEM along the drawn route) and the figure says so. The model is js/core/metrics.js.
import { profileShape, stopKm, elevationAt } from '../core/metrics.js';
import { el, svgEl } from './dom.js';

const W = 300; // the drawing's own units; it stretches to its box (the strokes stay hairlines)
const H = 56;
const m = (v) => `약 ${Math.round(v).toLocaleString('en-US')} m`;

/**
 * The profile figure for a journey's metrics `entry` and its `stops` count; `current` the stop to mark
 * (null: none). null when the entry has no profile.
 */
export function profileEl(entry, stopCount, current = null) {
  const shape = profileShape(entry, { w: W, h: H, pad: 3 });
  if (!shape) return null;
  const pct = (v, of) => `${((v / of) * 100).toFixed(2)}%`;
  const ticks = [];
  for (let i = 0; i < stopCount; i++) {
    const km = stopKm(entry, i);
    if (km !== null) ticks.push(`M${shape.x(km).toFixed(1)} ${H}V${H - 4}`);
  }
  const svg = svgEl('svg', { class: 'prof__svg', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' }, [
    svgEl('path', { class: 'prof__base', d: `M0 ${H - 0.5}H${W}`, 'vector-effect': 'non-scaling-stroke' }),
    ticks.length ? svgEl('path', { class: 'prof__tick', d: ticks.join(''), 'vector-effect': 'non-scaling-stroke' }) : null,
    svgEl('path', { class: 'prof__line', d: shape.d, 'vector-effect': 'non-scaling-stroke' }),
  ].filter(Boolean));
  const plot = el('div', { class: 'prof__plot' }, [svg]);
  const at = current === null ? null : stopKm(entry, current);
  if (at !== null) {
    const y = shape.y(elevationAt(entry, at));
    plot.append(
      el('span', { class: 'prof__now-rule', style: `left:${pct(shape.x(at), W)}`, 'aria-hidden': 'true' }),
      el('span', { class: 'prof__now', style: `left:${pct(shape.x(at), W)};top:${pct(y, H)}`, 'aria-hidden': 'true' }),
    );
  }
  const hi = Number.isFinite(entry.maxM) ? entry.maxM : shape.maxM;
  const lo = Number.isFinite(entry.minM) ? entry.minM : shape.minM;
  return el('figure', { class: 'prof', role: 'img', 'aria-label': `고도 단면: 최저 ${m(lo)}, 최고 ${m(hi)}. 고도는 추정입니다.` }, [
    el('div', { class: 'prof__axis', 'aria-hidden': 'true' }, [
      el('span', { class: 'prof__hi num', text: `${Math.round(hi).toLocaleString('en-US')} m` }),
      el('span', { class: 'prof__lo num', text: `${Math.round(lo).toLocaleString('en-US')} m` }),
    ]),
    plot,
    el('figcaption', { class: 'prof__cap', 'aria-hidden': 'true', text: '고도 단면 · 고도는 추정' }),
  ]);
}
