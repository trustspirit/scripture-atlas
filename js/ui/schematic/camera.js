// The plate's camera: the zoom / pan over the 1× fit (core/zoom.js) and the ease between views. It owns the
// view, the running ease, and whether a played journey set the view (follow) — nothing else writes them.
// The gestures move it, the layout settles it into a new free area, the controller (schematic.js) follows
// a played journey and lets go when the player closes.
import { IDENTITY, clampView, lerpView, PAN_SLACK } from '../../core/zoom.js';
import { reducedMotion } from '../../env.js';

/**
 * `area()` is the current layout (schematic.js; null before the first one), `render` redraws the plate.
 * Returns the camera: read `view` / `following`; move it with the methods below.
 */
export function createCamera({ area, render }) {
  let view = { ...IDENTITY };
  let raf = 0;
  let heading = null; // where the running ease is heading (a refit may move it)
  let following = false; // the view was set by a played journey (undone when it closes)
  let fitted = null; // {box, max, key}: the grid box the played journey was fitted to, and the area it was fitted in

  function stop() { cancelAnimationFrame(raf); raf = 0; }
  function setView(v) {
    view = v;
    render();
  }
  /** Eases to `target` (reduced motion: jumps). */
  function animateView(target, ms = 420) {
    stop();
    const A = area();
    if (!A) { view = { ...target }; return; }
    const from = { ...view };
    heading = clampView(target, A.span || A.base, A.free);
    if (reducedMotion() || ms <= 0) { setView(heading); return; }
    const t0 = performance.now();
    const tick = (now) => {
      const u = Math.min(1, (now - t0) / ms);
      setView(lerpView(from, heading, 1 - Math.pow(1 - u, 3)));
      raf = u < 1 ? requestAnimationFrame(tick) : 0;
    };
    raf = requestAnimationFrame(tick);
  }

  return {
    get view() { return view; },
    get following() { return following; },
    setView,
    animateView,
    stop,
    /** The reader took the view (zoom, pan, keys): a played journey no longer steers it. */
    takeOver() { following = false; },
    /** A played journey steers the view from now on (its box is fitted on the next frame). */
    follow() { following = true; fitted = null; },
    /** The played journey let go: back to the whole plate, if it had the view. */
    letGo() { if (following) { following = false; animateView(IDENTITY); } },
    /** Eases onto the grid box fitted as `to` in the area `key` (layout.js), remembered for refits. */
    fit(box, max, key, to) {
      fitted = { box, max, key };
      animateView(to, 520);
    },
    /**
     * A new layout (base plate box, free area): a followed journey is fitted again when the free area
     * changed under it (the sheet settling, banners, the player); then the view is clamped to `span` (the fitted
     * plate rows, layout.js). Returns it.
     */
    settle(base, free, key, fitView, span = base) {
      if (following && fitted && fitted.key !== null && key !== fitted.key) {
        fitted.key = key;
        const to = fitView(fitted.box, fitted.max, base, free);
        if (raf) heading = to; else view = to;
      }
      // a hand pan's slack is kept (a re-layout does not snap the plate back to its edge)
      view = clampView(view, span, free, { slack: PAN_SLACK });
      return view;
    },
    /** The plate folded away: it unfolds at 1× next time. */
    reset() { stop(); view = { ...IDENTITY }; following = false; },
  };
}
