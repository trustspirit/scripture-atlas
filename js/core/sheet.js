// Phone bottom sheet: snap heights, where a drag ends, and who owns a drag (the sheet or the scrolling
// content inside it). Pure, no DOM — js/ui/sheet.js measures and moves.

/**
 * Phone layout (map + bottom sheet + list drawer): narrow screens, and short touch screens — a phone held
 * sideways is 844×390, where the desktop panels left an 80px strip of map (UI audit, finding 1). The CSS
 * phone blocks use the same query (tests/drawer.test.mjs).
 */
export const MOBILE_MQ = '(max-width: 600px), (max-height: 500px) and (pointer: coarse)';

/**
 * Tablets, where an open card folds the index to its rail (css/list.css, the same query: tests/drawer.test.mjs).
 */
export const TABLET_MQ = '(min-width: 601px) and (max-width: 1024px) and (min-height: 501px), (min-width: 601px) and (max-width: 1024px) and (pointer: fine), (min-width: 601px) and (max-width: 1024px) and (pointer: none)';

export const SNAPS = ['peek', 'half', 'full'];
/** Screens this short (px) are phones held sideways: the sheet keeps to half the screen at most by default. */
export const SHORT_SCREEN = 500;
export const SNAP_KO = { peek: '최소', half: '절반', full: '전체' };

/**
 * Heights (px) for each snap: full reaches the bottom of the top bar, half is half the screen, peek shows
 * only the sheet's head (`peek` = measured head height). Kept in order with room between them.
 */
export function snapHeights({ viewport, top = 0, peek = 96 }) {
  const full = Math.max(160, Math.round(viewport - top));
  // a phone held sideways (≤ 500px tall): half is half the screen, never more — the map keeps the rest
  const short = viewport <= SHORT_SCREEN;
  const half = Math.round(Math.min(full - 48, short ? viewport * 0.5 : Math.max(viewport * 0.5, Math.min(peek + 120, full - 48))));
  const p = Math.round(Math.max(56, Math.min(peek, half - 48)));
  return { peek: p, half, full };
}

/** Height during a drag: free between peek and full, with a little resistance past either end. */
export function dragHeight(h, heights) {
  const over = (d) => Math.round(d / 3);
  if (h > heights.full) return heights.full + over(h - heights.full);
  if (h < heights.peek) return heights.peek - over(heights.peek - h);
  return Math.round(h);
}

/**
 * Snap where a drag ends. `velocity` in px/ms, positive while the sheet grows. A fling (|v| ≥ 0.45)
 * goes to the next snap in its direction; otherwise the nearest snap wins.
 */
export function resolveSnap(height, velocity, heights) {
  const order = SNAPS.map(name => [name, heights[name]]);
  if (Math.abs(velocity) >= 0.45) {
    if (velocity > 0) return (order.find(([, h]) => h > height + 4) || order[order.length - 1])[0];
    return ([...order].reverse().find(([, h]) => h < height - 4) || order[0])[0];
  }
  let best = order[0];
  for (const o of order) if (Math.abs(o[1] - height) < Math.abs(best[1] - height)) best = o;
  return best[0];
}

/** The handle button cycles peek → half → full → peek. */
export function nextSnap(name) {
  const i = SNAPS.indexOf(name);
  return SNAPS[(i + 1) % SNAPS.length];
}

/**
 * Who takes a vertical drag that starts on the sheet's content: 'sheet' (resize) or 'scroll' (the
 * content scrolls), or null while it is still too short to tell. `dy` > 0 is a finger moving down.
 * At peek the content does not scroll; dragging down at the top of the content shrinks the sheet.
 * `atEnd` (only for scrollers that opt in, like the ruler's short lane box): dragging up when the
 * content is already at its end grows the sheet instead of doing nothing.
 */
export function dragOwner({ dy, dx = 0, scrollTop, snap, atEnd = false }) {
  if (Math.abs(dy) < 6 || Math.abs(dx) > Math.abs(dy)) return null;
  if (snap === 'peek') return 'sheet';
  if (dy > 0 && scrollTop <= 0) return 'sheet';
  if (dy < 0 && atEnd) return 'sheet';
  return 'scroll';
}

/**
 * Snap a context opens in: the one last used there this session, else its default. On a short screen
 * (`short`, a phone held sideways) a journey opens at peek too, so its route stays on the map.
 */
export function snapFor(context, remembered, short = false) {
  if (remembered && SNAPS.includes(remembered[context])) return remembered[context];
  return context === 'player' || (short && context === 'journey') ? 'peek' : 'half';
}
