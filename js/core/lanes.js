// Pure helpers for the era ruler's journey lanes (no DOM): tight greedy lane packing and the
// bookkeeping for the lane area that scrolls vertically inside the fixed-height ruler.

/** Ruler bars: the shortest bar on screen (a one-year journey stays visible and tappable) and the clear
 *  space between bars sharing a lane, both in px. */
export const BAR_MIN_PX = 10;
export const BAR_GAP_PX = 3;

/**
 * Packs spans into as few lanes as possible so no two overlap. `spans` are [{item, a, b}] in any
 * linear unit (the ruler uses px, so the minimum bar width and the gap are constant on screen).
 * Each bar is at least `minWidth` long and needs `gap` clear before the next bar in its lane.
 * Sorting by start and taking the first free lane is optimal for intervals: the lane count equals
 * the largest number of bars that overlap at one point. Returns {placed: [{item, a, b, lane}], lanes}.
 */
export function packSpans(spans, { minWidth = 0, gap = 0 } = {}) {
  const sorted = spans
    .map(s => ({ ...s, b: Math.max(s.b, s.a + minWidth) }))
    .sort((x, y) => x.a - y.a || x.b - y.b);
  const ends = [];
  const placed = sorted.map(s => {
    let lane = ends.findIndex(e => e + gap <= s.a);
    if (lane < 0) { lane = ends.length; ends.push(s.b); } else ends[lane] = s.b;
    return { item: s.item, a: s.a, b: s.b, lane };
  });
  return { placed, lanes: ends.length };
}

/**
 * Scroll position that brings the band [top, top + height] into a viewport showing
 * [scrollTop, scrollTop + viewHeight], or null when it is already fully in view. A band that
 * is out of view is centred (clamped to the content).
 */
export function scrollToShow({ top, height, scrollTop, viewHeight, contentHeight }) {
  if (top >= scrollTop && top + height <= scrollTop + viewHeight) return null;
  const max = Math.max(0, contentHeight - viewHeight);
  return Math.round(Math.min(max, Math.max(0, top + height / 2 - viewHeight / 2)));
}

/** {overflow, atTop, atEnd} for a vertical scroller (1px tolerance for fractional layouts). */
export function scrollEdges({ scrollTop, scrollHeight, clientHeight }) {
  const overflow = scrollHeight > clientHeight + 1;
  return {
    overflow,
    atTop: scrollTop <= 1,
    atEnd: !overflow || scrollTop + clientHeight >= scrollHeight - 1,
  };
}
