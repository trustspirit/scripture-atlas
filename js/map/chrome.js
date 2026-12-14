// Map margin furniture (d1, full-bleed as in d3 — no neat-line frame): graticule ticks along the inner
// edges of the map area the panels leave free, and a cartouche with a true-scale bar at its lower left.
// EXCEPTION to "map content is GL only" (Task 24 review ruling): edge-only margin furniture — ticks on the
// map's inner edge and the scale cartouche — may be DOM, like MapLibre's ScaleControl: aria-hidden, no
// pointer events, redrawn on the map's 'render' so it never lags the GL frame. Anything anchored to an
// interior map point (labels, grid lines across the map) must be a GL layer. Wide screens only.
import { graticuleStep, tickValues, formatLon, formatLat, metersPerPixel, niceScale, formatKm } from '../core/graticule.js';

const div = (cls, text) => { const d = document.createElement('div'); d.className = cls; if (text != null) d.textContent = text; return d; };

/**
 * `free()` → {top, right, bottom, left} px of the map hidden by panels; `title()` → [kicker, title, sub] for
 * the cartouche or null (then only the scale shows); `enabled()` false hides everything (phones).
 */
export function mountChrome(map, { free, title, enabled }) {
  const host = map.getContainer();
  const grat = div('grat');
  grat.setAttribute('aria-hidden', 'true');
  const cart = div('cart');
  cart.setAttribute('aria-hidden', 'true');
  const kick = div('cart__k');
  const head = div('cart__t');
  const sub = div('cart__s');
  const bar = div('cart__bar');
  for (let i = 0; i < 4; i++) bar.append(document.createElement('i'));
  const km = div('cart__km');
  const km0 = document.createElement('span'); km0.textContent = '0';
  const kmv = document.createElement('span');
  km.append(km0, kmv);
  cart.append(kick, head, sub, bar, km);
  host.append(grat, cart);

  let raf = 0;
  function update() {
    raf = 0;
    const on = enabled();
    grat.hidden = !on;
    cart.hidden = !on;
    if (!on) return;
    const pad = free();
    const W = host.clientWidth, H = host.clientHeight;
    const L = pad.left, R = W - pad.right, T = pad.top, B = H - pad.bottom;
    // ---- graticule ticks on the four inner edges ----
    const step = graticuleStep(map.getZoom());
    const tl = map.unproject([L, T]), br = map.unproject([R, B]);
    const kids = [];
    const EDGE = 26; // keep clear of the corners
    for (const lon of tickValues(tl.lng, br.lng, step)) {
      const x = map.project([lon, map.unproject([0, (T + B) / 2]).lat]).x;
      if (x < L + EDGE || x > R - EDGE) continue;
      const label = formatLon(lon);
      const t = div('gt gt--t', label); t.style.left = `${x}px`; t.style.top = `${T}px`;
      const b = div('gt gt--b', label); b.style.left = `${x}px`; b.style.top = `${B}px`;
      kids.push(t, b);
    }
    for (const lat of tickValues(br.lat, tl.lat, step)) {
      const y = map.project([map.unproject([(L + R) / 2, 0]).lng, lat]).y;
      if (y < T + EDGE || y > B - EDGE) continue;
      const label = formatLat(lat);
      const l = div('gt gt--l', label); l.style.left = `${L}px`; l.style.top = `${y}px`;
      const r = div('gt gt--r', label); r.style.left = `${R}px`; r.style.top = `${y}px`;
      kids.push(l, r);
    }
    grat.replaceChildren(...kids);
    // ---- cartouche: title (start view only) and a true scale at the map centre's latitude ----
    const t = title();
    cart.classList.toggle('cart--scale', !t);
    kick.textContent = t ? t[0] : '';
    head.textContent = t ? t[1] : '';
    sub.textContent = t ? t[2] : '축척';
    const c = map.unproject([(L + R) / 2, (T + B) / 2]);
    const s = niceScale(metersPerPixel(c.lat, map.getZoom()), 150);
    bar.style.width = `${s.px}px`;
    kmv.textContent = formatKm(s.km);
    cart.style.left = `${L + 24}px`;
    cart.style.bottom = `${pad.bottom + 30}px`;
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
  // In step with the GL frame: redrawn on the map's own render when the camera or size changed.
  let lastKey = '';
  map.on('render', () => {
    const c = map.getCenter();
    const key = `${c.lng.toFixed(5)},${c.lat.toFixed(5)},${map.getZoom().toFixed(4)},${map.getContainer().clientWidth}x${map.getContainer().clientHeight}`;
    if (key === lastKey) return;
    lastKey = key;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    update();
  });
  map.on('resize', schedule);
  map.once('load', schedule);
  return { update: schedule };
}
