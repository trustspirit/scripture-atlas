// Map margin furniture (d1): graticule ticks along the edges of the free map area and a true-scale bar.
// Pure, no DOM.

/** Degrees between graticule ticks for a zoom level: coarse when zoomed out. */
export function graticuleStep(zoom) {
  if (zoom < 2.5) return 20;
  if (zoom < 3.5) return 10;
  if (zoom < 5.5) return 5;
  if (zoom < 7) return 2;
  return 1;
}

/** Tick values inside [lo, hi] on multiples of `step` (at most 40). */
export function tickValues(lo, hi, step) {
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi && out.length < 40; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

/** "35°E", "90°W", "0°" (wraps longitudes into −180…180). */
export function formatLon(lon) {
  const l = ((((lon + 180) % 360) + 360) % 360) - 180;
  if (Math.abs(l) < 1e-9 || Math.abs(Math.abs(l) - 180) < 1e-9) return `${Math.abs(Math.round(l))}°`;
  return `${Math.abs(Math.round(l))}°${l < 0 ? 'W' : 'E'}`;
}
export function formatLat(lat) {
  if (Math.abs(lat) < 1e-9) return '0°';
  return `${Math.abs(Math.round(lat))}°${lat < 0 ? 'S' : 'N'}`;
}

/** Metres per CSS pixel at `lat` for a MapLibre zoom (512px tiles). */
export function metersPerPixel(lat, zoom) {
  return (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * Math.pow(2, zoom));
}

/** A round scale-bar length: {km, px} with px ≤ maxPx, km one of 1, 2, 5 × 10ⁿ. */
export function niceScale(mpp, maxPx = 140) {
  const maxKm = (mpp * maxPx) / 1000;
  if (!(maxKm > 0) || !Number.isFinite(maxKm)) return { km: 0, px: 0 };
  const p = Math.pow(10, Math.floor(Math.log10(maxKm)));
  const km = [5, 2, 1].map(k => k * p).find(k => k <= maxKm) || p;
  return { km, px: Math.round((km * 1000) / mpp) };
}

export const formatKm = (km) => (km >= 1 ? `${km.toLocaleString('en-US')} km` : `${Math.round(km * 1000)} m`);

// a tick label as css/map.css draws it: 10px type in a 1px 3px box, 6px in from its edge
const LABEL_H = 12;
const labelW = (text) => text.length * 6.5 + 7;
const LABEL_IN = 6;

/**
 * Whether the tick label `text` at (x, y) on edge `side` ('t' | 'b' | 'l' | 'r') of the map is clear of `boxes`
 * ({left, top, right, bottom}: the zoom buttons, the scale, the credits, …), which it would be printed over.
 */
export function labelFree(side, x, y, text, boxes) {
  const w = labelW(text);
  const left = side === 'l' ? x + LABEL_IN : side === 'r' ? x - LABEL_IN - w : x - w / 2;
  const top = side === 't' ? y + LABEL_IN : side === 'b' ? y - LABEL_IN - LABEL_H : y - LABEL_H / 2;
  return !boxes.some(b => left < b.right && left + w > b.left && top < b.bottom && top + LABEL_H > b.top);
}
