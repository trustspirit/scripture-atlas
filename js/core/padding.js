// Map padding that keeps camera targets clear of the panels floating over the map. Pure: rects in, padding out.

/**
 * `map` = the map's rect, `overlays` = rects of visible panels ({left, top, right, bottom, width, height}).
 * Each overlay that intersects the map counts against the side it hugs (a wide one at the bottom: the
 * phone sheet or the ruler; wide ones in the upper third: the phone top bar; tall ones at
 * the sides: index and card). `extra` px are added on every side,
 * and at least `min` px of map stay free in each direction.
 */
export function padFromRects(map, overlays, { extra = 32, min = 120 } = {}) {
  const pad = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const r of overlays) {
    if (!r || !r.width || !r.height || r.bottom <= map.top || r.top >= map.bottom || r.right <= map.left || r.left >= map.right) continue;
    const wide = r.width >= map.width * 0.6;
    const tall = r.height >= map.height * 0.6;
    if (wide && r.bottom >= map.bottom - 1) pad.bottom = Math.max(pad.bottom, map.bottom - r.top);
    // wide things in the upper part (the phone top bar) push the top down
    else if (wide && r.bottom <= map.top + map.height * 0.35) pad.top = Math.max(pad.top, r.bottom - map.top);
    else if (tall && r.left <= map.left + 1) pad.left = Math.max(pad.left, r.right - map.left);
    else if (tall && r.right >= map.right - 1) pad.right = Math.max(pad.right, map.right - r.left);
  }
  const out = {};
  for (const k of Object.keys(pad)) out[k] = Math.round(pad[k] + extra);
  const fix = (a, b, size) => {
    const over = out[a] + out[b] - (size - min);
    if (over > 0) { const s = Math.max(0, size - min) / (out[a] + out[b]); out[a] = Math.floor(out[a] * s); out[b] = Math.floor(out[b] * s); }
  };
  fix('left', 'right', map.width);
  fix('top', 'bottom', map.height);
  return out;
}

export const NO_PADDING = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });

/** The Bible lands, [[west, south], [east, north]]: the map's first view, and the view a reader comes back to. */
export const HOME_VIEW = Object.freeze([Object.freeze([20, 27.5]), Object.freeze([48.5, 41.5])]);

/**
 * Camera options (easeTo / flyTo) that put the camera's `center` in the middle of the free area `pad`
 * through a one-off `offset` instead of `padding`. MapLibre keeps an easeTo/flyTo `padding` on the map
 * for good, and its pan limits ignore it: a phone sheet's tall bottom padding left behind shifts the
 * world up by (bottom − top) / 2 — the north cannot be reached and, zoomed out, half the screen is empty —
 * and later fits that pass only the difference (relativePadding) are framed in the stale area. So the
 * map's own padding is always reset to zero here. `pad` defaults to the camera's own `padding`.
 */
export function freeCamera(camera, pad) {
  const { padding, offset, ...rest } = camera || {};
  const p = pad || padding || NO_PADDING;
  const half = (a, b) => Math.round(((a || 0) - (b || 0)) / 2);
  return { ...rest, padding: { ...NO_PADDING }, offset: [half(p.left, p.right), half(p.top, p.bottom)] };
}
