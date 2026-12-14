// Map padding that keeps camera targets clear of the panels floating over the map. Pure: rects in, padding out.

/**
 * `map` = the map's rect, `overlays` = rects of visible panels ({left, top, right, bottom, width, height}).
 * Each overlay that intersects the map counts against the side it hugs (a wide one at the bottom: the
 * phone sheet or the ruler; wide ones in the upper third: the phone top bar and route legend; tall ones at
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
    // wide things in the upper part (the phone top bar, the route legend under it) push the top down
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
