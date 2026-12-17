// Fitting the camera to coordinates inside the free area (padding from js/ui/layout.js mapPadding).
import { unwrapLngs } from '../core/path.js';

/**
 * Fit padding on top of the map's own padding: fitBounds/cameraForBounds add their padding to the map's,
 * so the difference gives `pad`. The map's own padding is kept at zero (every easeTo/flyTo goes through
 * core/padding.js freeCamera, guarded by tests/padding.test.mjs), so today this returns `pad` itself; it
 * stays as a safety net should anything leave padding on the map again.
 */
export function relativePadding(map, pad) {
  const cur = map.getPadding();
  const p = typeof pad === 'number' ? { top: pad, right: pad, bottom: pad, left: pad } : pad;
  return {
    top: Math.max(0, p.top - (cur.top || 0)), right: Math.max(0, p.right - (cur.right || 0)),
    bottom: Math.max(0, p.bottom - (cur.bottom || 0)), left: Math.max(0, p.left - (cur.left || 0)),
  };
}

export function fitTo(map, coords, options = {}) {
  if (!coords || !coords.length) return;
  coords = unwrapLngs(coords); // a route in order across the antimeridian frames the short way round
  const b = new maplibregl.LngLatBounds(coords[0], coords[0]);
  for (const c of coords) b.extend(c);
  const opts = { padding: 60, maxZoom: 9, duration: 600, ...options };
  map.fitBounds(b, { ...opts, padding: relativePadding(map, opts.padding) });
}
