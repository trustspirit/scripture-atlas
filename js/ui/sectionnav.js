// Section chips for a scrolling card (place card, journey detail): a sticky compact strip that shows
// which section you are in and jumps to the others.
// Sections are the scroll container's descendants marked `data-nav="<chip label>"` (optional
// `data-count`). Mobile shows the strip always; desktop only when the card actually scrolls.
import { el } from './dom.js';
import { sectionProgress } from '../core/related.js';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Builds the nav for `scroller`; the caller inserts `nav` just below the title.
 * Returns { nav, update, destroy } or null when there are fewer than two sections.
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
  // more chips past the right edge: a paper tab with a hairline 「›」 says so, and a tap moves the row on
  // (UI audit, UX 9 — 「관련 자료」 and 「출처」 were cut off unseen)
  const more = el('button', { class: 'snav__more', type: 'button', tabindex: '-1', 'aria-hidden': 'true', hidden: true }, [el('span', { text: '›' })]);
  const row = el('div', { class: 'snav__row' }, chips);
  const nav = el('nav', { class: 'snav', 'aria-label': label }, [row, more]);
  const paintMore = () => { more.hidden = !(row.scrollWidth > row.clientWidth + 2 && row.scrollLeft + row.clientWidth < row.scrollWidth - 2); };
  more.addEventListener('click', () => row.scrollBy({ left: Math.round(row.clientWidth * 0.7), behavior: reduced() ? 'auto' : 'smooth' }));
  row.addEventListener('scroll', paintMore, { passive: true });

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
    paintMore();
    // the first section owns the top of the card (title and chips sit above it)
    const p = sectionProgress(sections.map((n, i) => (i === 0 ? 0 : topOf(n))), {
      scrollTop: scroller.scrollTop, clientHeight: scroller.clientHeight, scrollHeight: scroller.scrollHeight,
      offset: nav.offsetHeight + Math.round(scroller.clientHeight * 0.25),
    });
    const pi = pinned();
    const a = pi >= 0 ? pi : Math.max(0, p.active);
    if (a !== active) {
      active = a;
      chips.forEach((c, i) => c.setAttribute('aria-current', i === a ? 'true' : 'false'));
      // keep the active chip in view by scrolling the chip row only (never the card)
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
    row.removeEventListener('scroll', paintMore);
    ro.disconnect();
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
  return { nav, update, destroy };
}
