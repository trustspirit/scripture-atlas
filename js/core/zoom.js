// Schematic plate zoom/pan math. A view {k, tx, ty} maps the plate fitted at 1× (the base rect) to the
// screen: x' = k·x + tx. Pure, no DOM — js/ui/schematic.js redraws the plate through it, so labels and
// strokes keep their screen size at every zoom.

export const IDENTITY = Object.freeze({ k: 1, tx: 0, ty: 0 });
export const MIN_K = 1;
export const MAX_K = 6;
/** How far past the plate's edge a hand pan may go, as a fraction of the free box. */
export const PAN_SLACK = 0.25;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Zoom by `factor` keeping screen point `[fx, fy]` still; k stays in [min, max]. */
export function zoomAbout(view, factor, [fx, fy], { min = MIN_K, max = MAX_K } = {}) {
  const k = clamp(view.k * factor, min, max);
  const r = k / view.k;
  return { k, tx: fx - (fx - view.tx) * r, ty: fy - (fy - view.ty) * r };
}

/** Moves the view by a screen delta. */
export const panBy = (view, dx, dy) => ({ k: view.k, tx: view.tx + dx, ty: view.ty + dy });

/**
 * Keeps the plate in reach: `base` = plate rect at 1× {L, T, R, B}, `free` = the screen box the plate may
 * use {L, T, R, B}. A plate smaller than the box stays inside it; a larger one keeps covering it. At 1× the
 * view is the identity (the fit).
 */
export function clampView(view, base, free, { slack = 0 } = {}) {
  const k = clamp(view.k, MIN_K, MAX_K);
  if (k <= MIN_K + 1e-6 && !slack) return { ...IDENTITY };
  // `slack` (a fraction of the box): how far a hand pan may carry the plate past those limits, so it does
  // not stop dead at the edge (owner 12-18); fits and resizes use none
  const axis = (t, b0, b1, f0, f1) => {
    const a = f0 - k * b0; // plate's near edge on the box's near edge
    const b = f1 - k * b1; // plate's far edge on the box's far edge
    const s = slack * (f1 - f0);
    return clamp(t, Math.min(a, b) - s, Math.max(a, b) + s);
  };
  return { k, tx: axis(view.tx, base.L, base.R, free.L, free.R), ty: axis(view.ty, base.T, base.B, free.T, free.B) };
}

/**
 * View that shows `box` (a rect in 1× screen coordinates) as large as fits in `free`, centred, never
 * below 1× nor above `max`; `pad` px kept around it.
 */
export function fitView(box, base, free, { pad = 40, max = 3 } = {}) {
  const bw = Math.max(1, box.R - box.L), bh = Math.max(1, box.B - box.T);
  const fw = Math.max(1, free.R - free.L - 2 * pad), fh = Math.max(1, free.B - free.T - 2 * pad);
  const k = clamp(Math.min(fw / bw, fh / bh), MIN_K, max);
  const cx = (box.L + box.R) / 2, cy = (box.T + box.B) / 2;
  const view = { k, tx: (free.L + free.R) / 2 - k * cx, ty: (free.T + free.B) / 2 - k * cy };
  return clampView(view, base, free);
}

/**
 * View that shows the grid box [x0, y0, x1, y1] (0–100 grid on the 1× plate `base`, plus `margin` grid
 * units around it) as large as fits in `free`, up to `max`. Fitting the same box again when `free`
 * changes keeps a played journey centred.
 */
export function fitGrid(box, base, free, { margin = 6, max = 3 } = {}) {
  const bx = (x) => base.L + (x / 100) * (base.R - base.L);
  const by = (y) => base.T + (y / 100) * (base.B - base.T);
  const r = { L: bx(box[0] - margin), T: by(box[1] - margin), R: bx(box[2] + margin), B: by(box[3] + margin) };
  return fitView(r, base, free, { pad: 0, max });
}

/** Step of an eased view animation, `u` in [0, 1] (zoom interpolated in log space). */
export function lerpView(a, b, u) {
  const k = Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * u);
  return { k, tx: a.tx + (b.tx - a.tx) * u, ty: a.ty + (b.ty - a.ty) * u };
}

/**
 * Zooming out past the fit leaves the plate (the mirror of the map's zoom-through into it). `pull` is
 * how far (in log-zoom) the reader has kept zooming out while already at 1×; it grows with each zoom-out
 * step taken at the fit and drops back on any zoom-in. Returns the new pull and what to show:
 * 'none' | 'hint' (「세계 지도로 나가기」) | 'exit'.
 */
export const EXIT_HINT = 0.12;
export const EXIT_AT = 0.55;
export function exitPull(pull, view, factor) {
  if (factor >= 1 || view.k > MIN_K + 1e-6) return { pull: 0, state: 'none' };
  const p = pull - Math.log(factor);
  return { pull: p, state: p >= EXIT_AT ? 'exit' : p >= EXIT_HINT ? 'hint' : 'none' };
}

/**
 * Pinching out of the plate: only a pinch that STARTED at the fit (`startK` at 1×) counts, and only by
 * its cumulative scale since it started (not summed per event). 'hint' below PINCH_HINT; leaving needs
 * the fingers to come apart again at a scale under PINCH_EXIT when the pinch ends (a held, real pinch).
 */
export const PINCH_HINT = 0.92;
export const PINCH_EXIT = 0.78;
export function pinchExit(startK, scale, ended = false) {
  if (startK > MIN_K + 1e-6 || !(scale < PINCH_HINT)) return 'none';
  if (scale < PINCH_EXIT) return ended ? 'exit' : 'armed';
  return 'hint';
}

/**
 * Wheel/trackpad zoom-outs count towards leaving only in a gesture that began at the fit: momentum that
 * runs on after zooming out to 1× does not. A gesture is a run of wheel events less than `gap` ms apart.
 * Returns the new tracker {t, startK}; `counts` says whether this event may pull.
 */
export function wheelGesture(tracker, now, k, gap = 220) {
  const fresh = !tracker || now - tracker.t > gap;
  const startK = fresh ? k : tracker.startK;
  return { tracker: { t: now, startK }, counts: startK <= MIN_K + 1e-6 };
}
