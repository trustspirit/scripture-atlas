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

/**
 * Where `coord` [lng, lat] is on screen (viewport px, {x, y}), for UI that points at a place on the map (F5 the
 * guide); null when it is not inside the map's box.
 */
export function screenPoint(map, coord) {
  const box = map.getContainer().getBoundingClientRect();
  const p = map.project(coord);
  if (!(p.x >= 0 && p.y >= 0 && p.x <= box.width && p.y <= box.height)) return null;
  return { x: box.left + p.x, y: box.top + p.y };
}

/** Calls `fn` while the camera moves; returns the function that stops it. */
export function onMapMove(map, fn) {
  map.on('move', fn);
  return () => map.off('move', fn);
}
