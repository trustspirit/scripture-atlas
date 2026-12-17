// The schematic's drawing kit: SVG builders, path strings, text measure, colours, and the plane — grid
// units (0–100) to screen px through the current layout (S.area, js/ui/schematic/layout.js).

const NS = 'http://www.w3.org/2000/svg';
export const BOM = '#23803A';
export const TODO = '#9A9A9A';
export const SEA = '#4F6B7C';
export const LAND_FILL = '#EEEDEA';
export const PRINT_PX = 13; // footprint spacing on screen

/** SVG element builder (attributes only, text via textContent — never innerHTML). */
export function s(tag, attrs = {}, children = []) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null && v !== false) n.setAttribute(k, String(v));
  for (const c of [].concat(children)) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
export const t = (str) => document.createTextNode(String(str));
export const tspan = (str, attrs = {}) => s('tspan', attrs, [t(str)]);
export const fmt = (v) => (Math.round(v * 10) / 10).toString();
export const dOf = (ps, close = false) => (ps.length ? `M${ps.map(p => `${fmt(p[0])} ${fmt(p[1])}`).join('L')}${close ? 'Z' : ''}` : '');

/** Closed Catmull–Rom outline (uniform) through the points, for the invented landmass. */
export function closedCurve(pts, n = 8) {
  const out = [];
  const P = [pts[pts.length - 1], ...pts, pts[0], pts[1]];
  for (let i = 1; i < P.length - 2; i++) {
    for (let k = 0; k < n; k++) {
      const u = k / n, u2 = u * u, u3 = u2 * u;
      const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
      const f = j => 0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * u + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * u2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * u3);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}

let measureCtx = null;
export function textWidth(str, size, weight = 700) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = `${weight} ${size}px Pretendard, sans-serif`;
  return measureCtx.measureText(str).width;
}

/** Grid → screen: X, Y, a point P, and a node's position (its phone position on a compact plate). */
export function plane(S) {
  const X = (x) => S.area.L + (x / 100) * (S.area.R - S.area.L);
  const Y = (y) => S.area.T + (y / 100) * (S.area.B - S.area.T);
  const P = ([x, y]) => [X(x), Y(y)];
  const nodeXY = (n) => [X(S.area.c && n.mx != null ? n.mx : n.x), Y(S.area.c && n.my != null ? n.my : n.y)];
  return { X, Y, P, nodeXY };
}
