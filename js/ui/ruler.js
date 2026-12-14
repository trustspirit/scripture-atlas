// Bottom era ruler: era bands, journey bars per collection, coverage lines, and a draggable,
// keyboard-operable year range (replaces the numeric year inputs).
import {
  ERAS, TICKS, yearToFraction, fractionToYear, rangeFromFractions, fractionsFromRange, packLanes, collectionSpans,
} from '../core/era.js';
import { formatSingleYear, formatYear } from '../core/commons.js';
import { el } from './dom.js';

const pct = (f) => `${(f * 100).toFixed(3)}%`;
const LANE_H = 12;
const KEY_STEP = 0.01;

const measureCtx = document.createElement('canvas').getContext('2d');
function eraLabel(era, px) {
  measureCtx.font = "600 13px Pretendard, 'Apple SD Gothic Neo', sans-serif";
  if (era.name && measureCtx.measureText(era.name).width + 12 < px) return era.name;
  if (era.short && measureCtx.measureText(era.short).width + 12 < px) return era.short;
  return '';
}

function rangeText(range) {
  if (!range) return 'BC 2100 – 오늘날';
  const [a, b] = range;
  const lo = Number.isFinite(a) ? formatSingleYear(a) : '처음';
  const hi = Number.isFinite(b) ? formatSingleYear(b) : '오늘날';
  return `${lo} – ${hi}`;
}

export function renderRuler(root, ds, index, store) {
  const colById = new Map(ds.collections.map(c => [c.id, c]));
  const order = ds.collections.map(c => c.id);

  const rangeEl = el('span', { class: 'r-range num' });
  const hint = el('span', { class: 'r-hint', text: '양끝을 끌어 시대를 좁혀 보세요. 구간마다 축척이 다릅니다.' });
  const reset = el('button', { class: 'r-reset', type: 'button', text: '전체 기간' });
  reset.addEventListener('click', () => store.set({ yearRange: null }));
  const label = el('div', { class: 'r-label' }, [el('b', { class: 'r-title', text: '연대' }), rangeEl, reset, hint]);

  const eras = el('div', { class: 'r-eras', 'aria-hidden': 'true' });
  const bars = el('div', { class: 'r-bars' });
  const axis = el('div', { class: 'r-axis', 'aria-hidden': 'true' },
    TICKS.map(t => el('span', { class: 'r-tick num', style: `left:${pct(yearToFraction(t))}`, text: t < 0 ? `BC ${-t}` : t === 1 ? 'AD 1' : String(t) })));
  const shadeL = el('div', { class: 'r-shade', 'aria-hidden': 'true' });
  const shadeR = el('div', { class: 'r-shade', 'aria-hidden': 'true' });
  const callout = el('div', { class: 'r-callout', hidden: true });
  const handle = (i, name) => el('div', {
    class: `r-handle r-handle--${i ? 'end' : 'start'}`, role: 'slider', tabindex: '0', 'aria-label': name,
    'aria-valuemin': String(fractionToYear(0)), 'aria-valuemax': String(fractionToYear(1)),
  }, [el('span', { class: 'r-grip', 'aria-hidden': 'true' })]);
  const handles = [handle(0, '시작 연도'), handle(1, '끝 연도')];
  const track = el('div', { class: 'r-body' }, [eras, shadeL, shadeR, bars, axis, callout, ...handles]);
  const scroller = el('div', { class: 'r-scroll' }, [track]);
  root.append(label, scroller);

  // ---- static content (eras, journey bars, coverage) ----
  const lanes = packLanes(ds.journeys);
  const barEls = lanes.map(({ item: j, a, b, lane }) => {
    const col = colById.get(j.collection);
    const bar = el('button', {
      class: 'r-bar', type: 'button', tabindex: '-1', title: `${j.title} · ${formatYear(j.year, j.circa)}`,
      'aria-label': `${j.title} ${formatYear(j.year, j.circa)}`, 'data-id': j.id, 'data-col': j.collection,
      style: `left:${pct(a)};width:${pct(b - a)};top:${lane * LANE_H}px;--c:${col ? col.color : '#111'}`,
    });
    return bar;
  });
  const laneCount = lanes.reduce((m, l) => Math.max(m, l.lane + 1), 0);
  const spans = collectionSpans(ds);
  const covEls = order.filter(id => spans[id]).map((id, k) => {
    const [y0, y1] = spans[id];
    const a = yearToFraction(y0);
    return el('div', {
      class: 'r-cov', 'data-col': id, title: `${colById.get(id).nameKo} ${formatYear([y0, y1])}`,
      style: `left:${pct(a)};width:${pct(Math.max(yearToFraction(y1) - a, 0.004))};top:${laneCount * LANE_H + 4 + k * 4}px;--c:${colById.get(id).color}`,
    });
  });
  bars.append(...covEls, ...barEls);

  // Bars are drawn 7–9px tall; a tap near one picks the bar nearest to the pointer (within a
  // 44px-tall reach), so a tap on a bar's own centre always selects that bar, never a neighbour.
  const REACH_X = 8;
  const REACH_Y = 19;
  const selectBar = (bar) => store.set({ selectedJourneyId: bar.dataset.id, step: 0, player: false, view: 'journeys' });
  track.addEventListener('click', (e) => {
    if (e.target.closest('.r-handle')) return;
    const direct = e.target.closest('.r-bar');
    if (direct) { selectBar(direct); return; }
    let best = null;
    let bestD = Infinity;
    for (const bar of barEls) {
      const r = bar.getBoundingClientRect();
      const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
      const dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
      if (dx > REACH_X || dy > REACH_Y) continue;
      const d = Math.hypot(dx, dy);
      if (d < bestD) { best = bar; bestD = d; }
    }
    if (best) selectBar(best);
  });

  function layoutEras() {
    const w = track.clientWidth || 1000;
    eras.replaceChildren(...ERAS.map(e => {
      const a = yearToFraction(e.a);
      const b = yearToFraction(e.b);
      return el('div', { class: `r-era${e.gap ? ' r-era--gap' : ''}`, style: `left:${pct(a)};width:${pct(b - a)}`, title: e.name, text: eraLabel(e, (b - a) * w) });
    }));
  }
  new ResizeObserver(layoutEras).observe(track);

  // ---- range handles ----
  let frac = fractionsFromRange(store.get().yearRange);
  function paintRange() {
    const [a, b] = frac[0] <= frac[1] ? frac : [frac[1], frac[0]];
    handles[0].style.left = pct(frac[0]);
    handles[1].style.left = pct(frac[1]);
    shadeL.style.left = '0'; shadeL.style.width = pct(a);
    shadeR.style.left = pct(b); shadeR.style.width = pct(1 - b);
    const range = rangeFromFractions(frac[0], frac[1]);
    rangeEl.textContent = rangeText(range);
    reset.hidden = !range;
    frac.forEach((f, i) => {
      const y = fractionToYear(f);
      handles[i].setAttribute('aria-valuenow', String(y));
      handles[i].setAttribute('aria-valuetext', f <= 0 && i === 0 ? '처음' : f >= 1 && i === 1 ? '오늘날' : formatSingleYear(y));
    });
  }
  const commit = () => store.set({ yearRange: rangeFromFractions(frac[0], frac[1]) });
  const fracAt = (clientX) => {
    const r = track.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };

  handles.forEach((h, i) => {
    h.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      h.setPointerCapture(e.pointerId);
      h.classList.add('is-drag');
      const move = (ev) => { frac[i] = fracAt(ev.clientX); paintRange(); };
      const up = () => {
        h.removeEventListener('pointermove', move);
        h.removeEventListener('pointerup', up);
        h.removeEventListener('pointercancel', up);
        h.classList.remove('is-drag');
        commit();
      };
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', up);
      h.addEventListener('pointercancel', up);
    });
    h.addEventListener('keydown', (e) => {
      const big = e.shiftKey ? 5 : 1;
      let f = frac[i];
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') f -= KEY_STEP * big;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') f += KEY_STEP * big;
      else if (e.key === 'PageDown') f -= 0.1;
      else if (e.key === 'PageUp') f += 0.1;
      else if (e.key === 'Home') f = 0;
      else if (e.key === 'End') f = 1;
      else return;
      e.preventDefault();
      e.stopPropagation(); // arrows must not also step the journey player
      frac[i] = Math.min(1, Math.max(0, f));
      paintRange();
      commit();
    });
  });

  // ---- state ----
  let lastRange;
  function render(s) {
    if (s.yearRange !== lastRange) {
      lastRange = s.yearRange;
      frac = fractionsFromRange(s.yearRange);
      paintRange();
    }
    const range = s.yearRange;
    for (const bar of barEls) {
      const j = index.journeyById.get(bar.dataset.id);
      const off = !s.collections.has(j.collection) || (range && j.year && !(j.year[0] <= range[1] && j.year[1] >= range[0]));
      bar.classList.toggle('is-off', !!off);
      bar.classList.toggle('is-sel', s.selectedJourneyId === j.id);
      bar.classList.toggle('is-dim', !!s.selectedJourneyId && s.selectedJourneyId !== j.id);
    }
    for (const c of covEls) c.classList.toggle('is-off', !s.collections.has(c.dataset.col));
    const j = s.selectedJourneyId && index.journeyById.get(s.selectedJourneyId);
    callout.hidden = !j || !j.year; // undated journeys have no bar
    if (j && j.year) {
      callout.textContent = `${j.title} · ${formatYear(j.year, j.circa)}`;
      const b = yearToFraction(j.year[1]);
      callout.classList.toggle('r-callout--left', b > 0.7);
      callout.style.left = b > 0.7 ? '' : `calc(${pct(b)} + 10px)`;
      callout.style.right = b > 0.7 ? `calc(${pct(1 - yearToFraction(j.year[0]))} + 10px)` : '';
      const bar = barEls.find(x => x.dataset.id === j.id);
      callout.style.top = `calc(var(--bars-top) + ${bar ? bar.style.top : '0px'} - 5px)`;
    }
  }
  store.subscribe(render);
  render(store.get());
}
