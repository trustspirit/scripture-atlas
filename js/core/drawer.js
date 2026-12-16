// Phone list drawer (js/ui/listdrawer.js): who owns a touch on it, when a swipe closes it, and how Tab
// wraps while it is open. Pure, no DOM.

/**
 * Who takes a drag that starts on the open drawer: 'drawer' (a sideways swipe to the left, which closes it)
 * or 'scroll' (anything else — the list's own vertical scroll stays native), or null while too short to tell.
 */
export function swipeOwner({ dx, dy }) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return null;
  return dx < 0 && Math.abs(dx) > Math.abs(dy) * 1.2 ? 'drawer' : 'scroll';
}

/** Where the drawer sits during a swipe: following the finger to the left, never past its open place. */
export const swipeShift = (dx, width) => Math.max(-width, Math.min(0, Math.round(dx)));

/**
 * Whether a swipe the drawer owns closes it when let go: far enough (a third of the drawer, at most 96px)
 * or flung left (`velocity` px/ms, negative = leftward).
 */
export function swipeCloses({ dx, width, velocity = 0 }) {
  return dx <= -Math.min(96, width / 3) || velocity <= -0.45;
}

/**
 * Focus trap: the index to move to when Tab (or Shift+Tab, `back`) is pressed on item `at` of `count`
 * focusable items; null leaves it to the browser (a move inside the set). `at` = -1: focus is outside the set.
 */
export function trapStep(at, count, back = false) {
  if (!count) return null;
  if (at < 0) return back ? count - 1 : 0;
  if (!back && at === count - 1) return 0;
  if (back && at === 0) return count - 1;
  return null;
}
