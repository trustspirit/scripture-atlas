// Bottom era ruler, drawn as a map scale bar (d1): era bands alternate ink and paper under their names,
// journeys are thin survey lines with end ticks in tightly packed lanes, and a draggable,
// keyboard-operable year range (replaces the numeric year inputs). The lanes live in their own box
// between the era bands and the year axis; when they need more height than the fixed ruler has, that
// box scrolls vertically (the bands and the axis stay put, so bars never cover their labels).
// The ruler has no wheel zoom, so the wheel over the lanes simply scrolls them.
// Behind the lanes lie faint world-history bands (Egypt's New Kingdom … Rome, Task 32). Their names sit in
// a label row at the top of the scrolling lane content, above the first lane, so no bar ever covers them.
import {
  ERAS, TICKS, WORLD_BANDS, eraRange, isEraRange, fitTicks, yearToFraction, fractionToYear, stepYear, rangeFromFractions, fractionsFromRange,
} from '../core/era.js';
import { packSpans, scrollToShow, scrollEdges, BAR_MIN_PX, BAR_GAP_PX } from '../core/lanes.js';
import { formatSingleYear, rangeLabel } from '../core/commons.js';
import { whenText } from '../core/chrono.js';
import { TEXT_FONT } from '../core/glyphs.js';
import { el } from './dom.js';
import { reducedMotion } from '../env.js';

const pct = (f) => `${(f * 100).toFixed(3)}%`;

const measureCtx = document.createElement('canvas').getContext('2d');
function eraLabel(era, px) {
  measureCtx.font = `700 12.5px ${TEXT_FONT}`;
  if (era.name && measureCtx.measureText(era.name).width + 12 < px) return era.name;
  if (era.short && measureCtx.measureText(era.short).width + 12 < px) return era.short;
  return '';
}

const rangeText = rangeLabel;

export function renderRuler(root, ds, index, store) {
  const colById = new Map(ds.collections.map(c => [c.id, c]));
  const order = ds.collections.map(c => c.id);
  const { act } = store;

  const rangeEl = el('span', { class: 'r-range num' });
  const hint = el('span', { class: 'r-hint' }, ['이름을 누르거나 양끝을 끌어 좁힙니다.', el('span', { class: 'r-hint__more', text: ' 구간마다 축척이 다릅니다.' })]);
  const reset = el('button', { class: 'r-reset', type: 'button', text: '전체 기간' });
  reset.addEventListener('click', () => act.clearYearRange());
  const label = el('div', { class: 'r-label' }, [el('span', { class: 'r-title', text: '연 대' }), rangeEl, reset, hint]);

  const eras = el('div', { class: 'r-eras', role: 'group', 'aria-label': '시대' });
  const bars = el('div', { class: 'r-bars' });
  // world-history bands: faint fills fixed behind the lanes, their names in the lanes' first row
  const world = el('div', { class: 'r-world', 'aria-hidden': 'true' });
  const worldNames = el('div', { class: 'r-wnames', 'aria-hidden': 'true' });
  // the vertical scroller; `data-handover` lets the phone sheet take a drag at either end (sheet.js)
  const lanesBox = el('div', { class: 'r-lanes', 'data-handover': 'ends', role: 'group', 'aria-label': '여정 막대' }, [worldNames, bars]);
  const fade = el('div', { class: 'r-fade', 'aria-hidden': 'true' });
  // phones: an on-screen scroll indicator for the lanes (their own scrollbar is off in the pannable strip)
  const vthumb = el('div', { class: 'r-vbar__thumb' });
  const vbar = el('div', { class: 'r-vbar', 'aria-hidden': 'true', hidden: true }, [vthumb]);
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
  const track = el('div', { class: 'r-body' }, [eras, world, shadeL, shadeR, lanesBox, fade, axis, callout, ...handles]);
  const scroller = el('div', { class: 'r-scroll' }, [track]);
  root.append(label, scroller, vbar);

  // ---- journey bars: one per dated journey, packed into lanes for the collections shown ----
  const barEls = ds.journeys.filter(j => j.year).map((j) => {
    const col = colById.get(j.collection);
    return el('button', {
      class: 'r-bar', type: 'button', tabindex: '-1', title: `${j.title} · ${whenText(j)}`,
      'aria-label': `${j.title} ${whenText(j)}`, 'data-id': j.id, 'data-col': j.collection,
      style: `--c:${col ? col.color : '#111'}`,
    });
  });
  bars.append(...barEls);
  const barById = new Map(barEls.map(b => [b.dataset.id, b]));

  // Packing in px keeps the minimum bar width and gap constant on screen, so it is redone on resize.
  // Only the selected collections are packed: filtering down to one collection shortens the lanes.
  function layoutBars() {
    const w = track.clientWidth || 1000;
    const on = store.get().collections;
    const spans = [];
    for (const bar of barEls) {
      const j = index.journeyById.get(bar.dataset.id);
      bar.hidden = !on.has(j.collection);
      if (!bar.hidden) spans.push({ item: bar, a: yearToFraction(j.year[0]) * w, b: yearToFraction(j.year[1]) * w });
    }
    const { placed, lanes } = packSpans(spans, { minWidth: BAR_MIN_PX, gap: BAR_GAP_PX });
    for (const { item, a, b, lane } of placed) {
      item.style.left = `${a.toFixed(1)}px`;
      item.style.width = `${(b - a).toFixed(1)}px`;
      item.style.top = `calc(${lane} * var(--lane-h))`;
    }
    bars.style.width = `${w}px`; // not 100%: a classic scrollbar must not squeeze the bars off the axis
    worldNames.style.width = `${w}px`;
    track.style.setProperty('--lanes', String(Math.max(1, lanes)));
    paintEdges();
  }

  // Scroll affordance: a paper fade at the bottom edge while lanes are hidden below; a scrollable box
  // becomes a keyboard stop (arrow keys scroll it) only while there is something to scroll.
  function paintEdges() {
    const e = scrollEdges(lanesBox);
    track.classList.toggle('has-more-below', e.overflow && !e.atEnd);
    vbar.hidden = !e.overflow;
    if (e.overflow && getComputedStyle(vbar).display !== 'none') {
      const box = lanesBox.getBoundingClientRect();
      const top = box.top - root.getBoundingClientRect().top;
      vbar.style.top = `${Math.round(top)}px`;
      vbar.style.height = `${Math.round(box.height)}px`;
      vthumb.style.top = `${((lanesBox.scrollTop / lanesBox.scrollHeight) * 100).toFixed(2)}%`;
      vthumb.style.height = `${((lanesBox.clientHeight / lanesBox.scrollHeight) * 100).toFixed(2)}%`;
    }
    if (e.overflow) {
      lanesBox.tabIndex = 0;
      lanesBox.setAttribute('aria-label', '여정 막대 (위아래로 넘겨 더 보기)');
    } else {
      lanesBox.removeAttribute('tabindex');
      lanesBox.setAttribute('aria-label', '여정 막대');
    }
  }

  /** Scrolls the lanes so the selected journey's bar is in view (smoothly unless motion is reduced). */
  function showSelected(smooth) {
    const bar = barById.get(store.get().selectedJourneyId);
    if (!bar || bar.hidden) return;
    const top = scrollToShow({
      top: bars.offsetTop + bar.offsetTop - 3, height: bar.offsetHeight + 6,
      scrollTop: lanesBox.scrollTop, viewHeight: lanesBox.clientHeight, contentHeight: lanesBox.scrollHeight,
    });
    if (top !== null) lanesBox.scrollTo({ top, behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
  }

  let scrollRaf = 0;
  lanesBox.addEventListener('scroll', () => {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; paintEdges(); placeCallout(); });
  }, { passive: true });

  // Phones: a vertical drag that starts on the era bands or the axis scrolls the lanes too (the lane box
  // scrolls natively). When the lanes cannot move that way the drag is left alone, so the sheet takes it
  // (sheet.js asks the same lane box for its ends).
  let tv = null;
  track.addEventListener('touchstart', (e) => {
    tv = null;
    if (e.touches.length !== 1 || e.target.closest('.r-lanes, .r-handle')) return;
    tv = { x: e.touches[0].clientX, y: e.touches[0].clientY, top: 0, own: false };
  }, { passive: true });
  track.addEventListener('touchmove', (e) => {
    if (!tv) return;
    const t = e.touches[0];
    if (!tv.own) {
      const dx = t.clientX - tv.x;
      const dy = t.clientY - tv.y;
      if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
      const ed = scrollEdges(lanesBox);
      if (Math.abs(dx) > Math.abs(dy) || !ed.overflow || (dy > 0 ? ed.atTop : ed.atEnd)) { tv = null; return; }
      tv.own = true;
      tv.y = t.clientY; // start from here: no jump
      tv.top = lanesBox.scrollTop;
      return;
    }
    e.preventDefault();
    lanesBox.scrollTop = tv.top - (t.clientY - tv.y);
  }, { passive: false });
  track.addEventListener('touchend', () => { tv = null; });
  track.addEventListener('touchcancel', () => { tv = null; });

  // Bars are drawn 7–9px tall; a tap near one picks the bar nearest to the pointer (within a
  // 44px-tall reach), so a tap on a bar's own centre always selects that bar, never a neighbour.
  const REACH_X = 8;
  const REACH_Y = 19;
  const inView = (r, box) => r.bottom > box.top && r.top < box.bottom;
  const selectBar = (bar) => act.journeyFromRuler(bar.dataset.id);
  function nearestBar(target, x, y) {
    const direct = target.closest && target.closest('.r-bar');
    if (direct) return direct;
    const box = lanesBox.getBoundingClientRect();
    let best = null;
    let bestD = Infinity;
    for (const bar of barEls) {
      if (bar.hidden) continue;
      const r = bar.getBoundingClientRect();
      if (!inView(r, box)) continue; // scrolled out of the lane box
      const dx = Math.max(r.left - x, 0, x - r.right);
      const dy = Math.max(r.top - y, 0, y - r.bottom);
      if (dx > REACH_X || dy > REACH_Y) continue;
      const d = Math.hypot(dx, dy);
      if (d < bestD) { best = bar; bestD = d; }
    }
    return best;
  }
  track.addEventListener('click', (e) => {
    preview = null;
    if (e.target.closest('.r-handle')) return;
    if (e.target === lanesBox && e.offsetX >= lanesBox.clientWidth) return; // a click on its scrollbar
    const best = nearestBar(e.target, e.clientX, e.clientY);
    if (best) selectBar(best); else placeCallout();
  });
  // Touch: the callout names the bar a tap will pick as soon as the finger is down (the bars are 3px
  // lines); lifting picks it (the click above), moving off scrolls and takes the name away (UX 10).
  let preview = null;
  let previewAt = null;
  lanesBox.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { preview = null; placeCallout(); return; }
    const t = e.touches[0];
    previewAt = [t.clientX, t.clientY];
    preview = nearestBar(e.target, t.clientX, t.clientY);
    placeCallout();
  }, { passive: true });
  lanesBox.addEventListener('touchmove', (e) => {
    if (!preview || !previewAt) return;
    const t = e.touches[0];
    if (Math.hypot(t.clientX - previewAt[0], t.clientY - previewAt[1]) > 8) { preview = null; placeCallout(); }
  }, { passive: true });
  lanesBox.addEventListener('touchcancel', () => { preview = null; placeCallout(); });
  // a tap that picks nothing new (the same bar) still clears the name shortly after
  lanesBox.addEventListener('touchend', () => { setTimeout(() => { if (preview) { preview = null; placeCallout(); } }, 400); });

  function layoutEras() {
    const w = track.clientWidth || 1000;
    eras.replaceChildren(...ERAS.map((e, i) => {
      const a = yearToFraction(e.a);
      const b = yearToFraction(e.b);
      const cls = `r-era r-era--${i % 2 ? 'b' : 'a'}${e.gap ? ' r-era--gap' : ''}`;
      const style = `left:${pct(a)};width:${pct(b - a)}`;
      const name = el('span', { class: 'r-era__n', text: eraLabel(e, (b - a) * w) });
      if (!e.name) return el('div', { class: cls, style, 'aria-hidden': 'true' }, [name]);
      // pressed, the range is that era; pressed again, every year. By key the two ends do it (as the bars, no Tab stop)
      const band = el('button', { class: cls, style, type: 'button', tabindex: '-1', title: `${e.name} — 이 시대만 보기`, 'aria-label': `${e.name} — 이 시대만 보기` }, [name]);
      band.addEventListener('click', () => { if (isEraRange(e, store.get().yearRange)) act.clearYearRange(); else act.setYearRange(eraRange(e)); });
      return band;
    }));
    paintEras();
  }
  function paintEras() {
    const { yearRange } = store.get();
    ERAS.forEach((e, i) => { if (e.name) eras.children[i].setAttribute('aria-pressed', String(isEraRange(e, yearRange))); });
  }
  // Bands are placed in %, so they only need drawing once; their names are fitted to the width in px:
  // each goes centred on its band, else flush with its end or its start, wherever it clears the names
  // already placed (in list order); a name with no such place is left out.
  world.append(...WORLD_BANDS.map((b, i) => {
    const a = yearToFraction(b.a);
    return el('div', { class: `r-wband r-wband--${i % 2 ? 'b' : 'a'}`, style: `left:${pct(a)};width:${pct(yearToFraction(b.b) - a)}` });
  }));
  function layoutWorld() {
    const w = track.clientWidth || 1000;
    measureCtx.font = `500 10.5px ${TEXT_FONT}`;
    const placed = [];
    const GAP = 6;
    const nameWidth = (text) => Math.ceil(measureCtx.measureText(text).width) + 2;
    const bandPx = (b) => (yearToFraction(b.b) - yearToFraction(b.a)) * w;
    // names that fit inside their own band go first; a narrow band's overflowing name (바벨론) takes
    // what room is left, so it never pushes out a neighbour that fits (바사)
    const order = [...WORLD_BANDS].sort((p, q) => (nameWidth(q.name) <= bandPx(q)) - (nameWidth(p.name) <= bandPx(p)));
    const place = (b) => {
      const x0 = yearToFraction(b.a) * w;
      const x1 = yearToFraction(b.b) * w;
      const mid = (x0 + x1) / 2;
      for (const text of [b.name, b.short].filter(Boolean)) {
        const tw = nameWidth(text);
        if (tw > (x1 - x0) + 2 * GAP + 24) continue; // far wider than its band: it would name a neighbour
        for (const at of [mid - tw / 2, x1 - tw, x0]) {
          const lo = Math.max(0, Math.min(w - tw, at));
          const hi = lo + tw;
          if (placed.some(([pl, ph]) => lo < ph + GAP && hi > pl - GAP)) continue;
          placed.push([lo, hi]);
          return { lo, text };
        }
      }
      return null;
    };
    const spans = new Map(order.map((b) => [b, place(b)]));
    worldNames.replaceChildren(...WORLD_BANDS.flatMap((b) => {
      const at = spans.get(b);
      return at ? [el('span', { class: 'r-wname', style: `left:${at.lo.toFixed(1)}px`, text: at.text })] : [];
    }));
  }
  // axis years: alternate ones give way where the labels would print over each other (a narrow ruler)
  const tickEls = [...axis.children];
  function layoutTicks() {
    const w = track.clientWidth || 1000;
    const font = getComputedStyle(tickEls[0]).fontSize || '11.5px';
    measureCtx.font = `400 ${font} ${TEXT_FONT}`;
    const shown = fitTicks(TICKS.map((year, i) => ({ year, x: yearToFraction(year) * w, w: Math.ceil(measureCtx.measureText(tickEls[i].textContent).width) })));
    TICKS.forEach((year, i) => { tickEls[i].hidden = !shown.has(year); });
  }
  new ResizeObserver(() => { layoutEras(); layoutWorld(); layoutBars(); layoutTicks(); placeCallout(); }).observe(track);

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
    // phones and tablets hide the label column: a narrowed range brings it back as one line (UX 3)
    if (root.classList.contains('has-range') !== !!range) {
      root.classList.toggle('has-range', !!range);
      window.dispatchEvent(new CustomEvent('sheet:remeasure'));
      requestAnimationFrame(paintEdges); // the lane box moved down or up: the phone scroll indicator follows
    }
    frac.forEach((f, i) => {
      const y = fractionToYear(f);
      handles[i].setAttribute('aria-valuenow', String(y));
      handles[i].setAttribute('aria-valuetext', f <= 0 && i === 0 ? '처음' : f >= 1 && i === 1 ? '오늘날' : formatSingleYear(y));
    });
  }
  const commit = () => act.setYearRange(rangeFromFractions(frac[0], frac[1]));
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
      // by whole years (ten in the older periods), so a year can be set exactly
      const by = (n) => yearToFraction(stepYear(fractionToYear(f), n));
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') f = by(-big);
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') f = by(big);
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

  // The callout sits on the track (outside the scroller, so it is never clipped) beside the selected
  // bar, following it as the lanes scroll and held inside the lane box.
  function placeCallout() {
    const id = preview ? preview.dataset.id : store.get().selectedJourneyId;
    const j = id && index.journeyById.get(id);
    const bar = barById.get(id);
    callout.hidden = !j || !bar || bar.hidden; // undated or filtered-out journeys have no bar
    if (callout.hidden) return;
    callout.textContent = `${j.title} · ${whenText(j)}`;
    const b = yearToFraction(j.year[1]);
    callout.classList.toggle('r-callout--left', b > 0.7);
    callout.style.left = b > 0.7 ? '' : `calc(${pct(b)} + 10px)`;
    callout.style.right = b > 0.7 ? `calc(${pct(1 - yearToFraction(j.year[0]))} + 10px)` : '';
    const lo = lanesBox.offsetTop;
    const hi = lo + lanesBox.clientHeight - callout.offsetHeight;
    const y = lanesBox.offsetTop + bars.offsetTop + bar.offsetTop - lanesBox.scrollTop - 6;
    callout.style.top = `${Math.round(Math.max(lo, Math.min(hi, y)))}px`;
  }

  // ---- state ----
  let lastRange;
  let lastCollections;
  let lastSelected;
  let lastSurface;
  function render(s) {
    // phones, where the ruler is a strip to pan: the plate opens on the years of the Book of Mormon in America
    if (s.surface !== lastSurface) {
      const was = lastSurface;
      lastSurface = s.surface;
      if (s.surface === 'schematic') requestAnimationFrame(() => { scroller.scrollLeft = yearToFraction(-620) * track.clientWidth - 16; });
      else if (was) scroller.scrollLeft = 0;
    }
    if (s.yearRange !== lastRange) {
      lastRange = s.yearRange;
      frac = fractionsFromRange(s.yearRange);
      paintRange();
      if (eras.children.length) paintEras();
    }
    const relaid = s.collections !== lastCollections;
    if (relaid) { lastCollections = s.collections; layoutBars(); }
    const range = s.yearRange;
    for (const bar of barEls) {
      const j = index.journeyById.get(bar.dataset.id);
      const off = range && !(j.year[0] <= range[1] && j.year[1] >= range[0]);
      bar.classList.toggle('is-off', !!off);
      bar.classList.toggle('is-sel', s.selectedJourneyId === j.id);
      bar.classList.toggle('is-dim', !!s.selectedJourneyId && s.selectedJourneyId !== j.id);
    }
    if (relaid || s.selectedJourneyId !== lastSelected) {
      lastSelected = s.selectedJourneyId;
      showSelected(!relaid);
    }
    placeCallout();
  }
  store.subscribe(render);
  render(store.get());
}
