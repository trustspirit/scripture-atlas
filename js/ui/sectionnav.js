// Section chips + "next section" cue for a scrolling card (place card, journey detail, schematic card).
// Sections are the scroll container's descendants marked `data-nav="<chip label>"` (optional
// `data-count`). The chips stick to the top of the card; the cue is a slim bar pinned to the bottom
// ("아래로 ↓ 역사적 배경") that hides at the end. Mobile shows both; desktop shows the chips only when
// the card actually scrolls.
import { el } from './dom.js';
import { sectionProgress } from '../core/related.js';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Builds the nav and cue for `scroller`; the caller inserts `nav` (just below the title) and `cue`
 * (last child of the scroller). Returns { nav, cue, update, destroy } or null when there are fewer than two sections.
 */
export function sectionNav(scroller, sections, { label = '이 카드의 구역' } = {}) {
  if (sections.length < 2) return null;
  const chips = sections.map((sec, i) => {
    const count = sec.dataset.count;
    const b = el('button', { class: 'snav__chip', type: 'button', 'data-i': String(i) }, [
      el('span', { text: sec.dataset.nav }),
      count ? el('span', { class: 'snav__n num', text: count }) : null,
    ]);
    b.addEventListener('click', () => go(i));
    return b;
  });
  const nav = el('nav', { class: 'snav', 'aria-label': label }, [el('div', { class: 'snav__row' }, chips)]);
  const cueName = el('span', { class: 'cue__name' });
  const cue = el('button', { class: 'cue', type: 'button' }, [el('span', { class: 'cue__k', text: '아래로 ↓' }), cueName]);
  let next = -1;
  cue.addEventListener('click', () => { if (next >= 0) go(next); });

  const topOf = (node) => node.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  // A tapped chip stays active once its section is scrolled to, even when the card cannot scroll far
  // enough to bring it under the chips (the last short sections); a later scroll away releases it.
  let pin = null; // { i, y, until, arrived }
  function go(i) {
    const y = i === 0 ? 0 : Math.max(0, topOf(sections[i]) - nav.offsetHeight);
    pin = { i, y: Math.min(y, scroller.scrollHeight - scroller.clientHeight), until: performance.now() + 1500, arrived: false };
    scroller.scrollTo({ top: y, behavior: reduced() ? 'auto' : 'smooth' });
    schedule();
  }
  function pinned() {
    if (!pin) return -1;
    const at = Math.abs(scroller.scrollTop - pin.y) <= 3;
    if (at) pin.arrived = true;
    else if (pin.arrived || performance.now() > pin.until) pin = null;
    return pin ? pin.i : -1;
  }

  let active = -2;
  function update() {
    if (!scroller.isConnected) return;
    const scrolls = scroller.scrollHeight > scroller.clientHeight + 2;
    nav.hidden = !scrolls && !nav.classList.contains('snav--always');
    // the first section owns the top of the card (title and chips sit above it)
    const p = sectionProgress(sections.map((n, i) => (i === 0 ? 0 : topOf(n))), {
      scrollTop: scroller.scrollTop, clientHeight: scroller.clientHeight, scrollHeight: scroller.scrollHeight,
      offset: nav.offsetHeight + Math.round(scroller.clientHeight * 0.25),
    });
    next = p.next;
    cue.dataset.show = String(scrolls && p.next >= 0);
    cueName.textContent = p.next >= 0 ? sections[p.next].dataset.nav : '';
    const pi = pinned();
    const a = pi >= 0 ? pi : Math.max(0, p.active);
    if (a !== active) {
      active = a;
      chips.forEach((c, i) => c.setAttribute('aria-current', i === a ? 'true' : 'false'));
      // keep the active chip in view by scrolling the chip row only (never the card)
      const row = nav.firstChild;
      const c = chips[a];
      if (c.offsetLeft < row.scrollLeft || c.offsetLeft + c.offsetWidth > row.scrollLeft + row.clientWidth) {
        row.scrollTo({ left: Math.max(0, c.offsetLeft - 16), behavior: reduced() ? 'auto' : 'smooth' });
      }
    }
  }
  let raf = 0;
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); };
  scroller.addEventListener('scroll', schedule, { passive: true });
  const ro = new ResizeObserver(schedule);
  ro.observe(scroller);
  requestAnimationFrame(update);
  // The scroller outlives the nav (journey detail re-renders into the same element): release its hooks.
  const destroy = () => {
    scroller.removeEventListener('scroll', schedule);
    ro.disconnect();
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
  return { nav, cue, update, destroy };
}
