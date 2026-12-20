// node scripts/build-relief.mjs → data/schematic/bom-relief.png (committed; the site has no build step).
// The schematic plate's light relief, drawn like the world map's hillshade (js/map/style.js: a grey shade on
// white paper, seas flat). The Book of Mormon gives no terrain, so the heights are only what the text says
// about up and down (core/schematic.js RELIEF): the land of Nephi above Zarahemla (모사 7:1–4, 앨 17:8), rising
// from the narrow strip of wilderness between them (앨 22:27), the hills it names, the Sidon in its valley; noise
// gives them a surface. Deterministic: the same data draws the same file.
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELIEF } from '../js/core/schematic.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sch = JSON.parse(readFileSync(join(root, 'data/schematic/bom.json'), 'utf8'))[0];
const { box: [X0, Y0, X1, Y1], pxPerUnit: PY, aspect } = RELIEF;
const PX = PY * aspect; // one grid unit is `aspect` times wider than tall on the plate
const W = Math.round((X1 - X0) * PX), H = Math.round((Y1 - Y0) * PY);

// ---------- noise (gradient noise, seeded hash; each octave turned, so no grid shows) ----------
function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const quintic = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function grad(ix, iy, s, x, y) {
  const a = hash(ix, iy, s) * Math.PI * 2;
  return Math.cos(a) * (x - ix) + Math.sin(a) * (y - iy);
}
function pnoise(x, y, s) { // about [-0.7, 0.7]
  const xi = Math.floor(x), yi = Math.floor(y), u = quintic(x - xi), v = quintic(y - yi);
  const a = grad(xi, yi, s, x, y), b = grad(xi + 1, yi, s, x, y), c = grad(xi, yi + 1, s, x, y), d = grad(xi + 1, yi + 1, s, x, y);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const ROT = Array.from({ length: 8 }, (_, o) => [Math.cos(o * 0.9), Math.sin(o * 0.9)]);
/** Ridged fractal noise in about [0, 1]: sharp crests, as mountains read in a hillshade. */
function ridged(x, y) {
  let sum = 0, amp = 0.55, f = 1, w = 1;
  for (let o = 0; o < 7; o++) {
    const [c, s] = ROT[o];
    let n = 1 - Math.abs(pnoise((x * c - y * s) * f, (x * s + y * c) * f, o + 1) * 1.4);
    n = n * n * w; w = Math.min(1, Math.max(0, n * 1.6));
    sum += n * amp; amp *= 0.5; f *= 2.07;
  }
  return sum;
}
function fbm(x, y) {
  let sum = 0, amp = 0.5, f = 1;
  for (let o = 0; o < 5; o++) { const [c, s] = ROT[o + 2]; sum += pnoise((x * c - y * s) * f, (x * s + y * c) * f, o + 11) * amp; amp *= 0.5; f *= 2.1; }
  return sum;
}

// ---------- heights from the text ----------
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (d, r) => (d >= r ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d / r));
function segDist(px, py, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
    best = Math.min(best, Math.hypot((ax + t * vx - px) * aspect, ay + t * vy - py));
  }
  return best;
}
const river = [...sch.shapes.river.upper, ...sch.shapes.river.lower.slice(1)];
// the hills and mounts the text names and the plate places (cumorah, shim, amnihu, riplah, antipas …)
const hills = sch.nodes.filter(n => n.kind === 'hill').map(n => [n.x, n.y]);

/**
 * [height, ruggedness] at grid point (x, y). The text says the land of Nephi is up from Zarahemla, not that it is
 * mountainous (owner 2026-12-20): a broad rise that begins at the strip of wilderness, the same light texture north
 * and south, and hills only where the text names one. Mountains it mentions without a place (Hel 11:25–31,
 * 3 Ne 1:27) are not drawn.
 */
function terrain(x, y) {
  const wob = fbm(x * 0.06, y * 0.06) * 10; // the rise's edge wanders a little
  const south = smooth(70, 94, y + wob);    // up to the land of Nephi
  let h = 0.10 + 0.40 * south;
  // the same light texture north and south; a little more on the rise itself, so the slope reads
  let rug = 0.16 + 0.22 * bump(Math.abs(y + wob - 82), 12);
  for (const [hx, hy] of hills) {
    const b = bump(Math.hypot((x - hx) * aspect, y - hy), 7);
    h += 0.2 * b; rug += 0.9 * b;
  }
  h -= 0.05 * bump(segDist(x, y, river), 7); // the Sidon in its valley
  return [h, Math.min(1.2, rug)];
}

const Z = new Float32Array(W * H);
const H0 = new Float32Array(W * H); // the heights without texture: the tint
for (let j = 0; j < H; j++) {
  const y = Y0 + (j + 0.5) / PY;
  for (let i = 0; i < W; i++) {
    const x = X0 + (i + 0.5) / PX;
    const [h, rug] = terrain(x, y);
    H0[j * W + i] = h;
    const wx = x * aspect + 4 * fbm(x * 0.08, y * 0.08), wy = y + 4 * fbm(x * 0.08 + 7.3, y * 0.08 + 1.9); // domain warp
    Z[j * W + i] = h + rug * 0.2 * ridged(wx * 0.11, wy * 0.11) + 0.006 * fbm(x * 0.4, y * 0.4);
  }
}

// ---------- hillshade (light from the north-west, 45° up, as Esri's World Hillshade) ----------
const zf = RELIEF.zFactor * PY; // heights in grid units of y
const az = (315 * Math.PI) / 180, alt = (45 * Math.PI) / 180;
const lx = Math.sin(az) * Math.cos(alt), ly = -Math.cos(az) * Math.cos(alt), lz = Math.sin(alt);
const flat = lz;
const raw = Buffer.alloc((W * 2 + 1) * H);
for (let j = 0; j < H; j++) {
  raw[j * (W * 2 + 1)] = 0; // filter: none
  for (let i = 0; i < W; i++) {
    const z = (ii, jj) => Z[Math.min(H - 1, Math.max(0, jj)) * W + Math.min(W - 1, Math.max(0, ii))];
    const dzdx = (z(i + 1, j) - z(i - 1, j)) * zf / 2;
    const dzdy = (z(i, j + 1) - z(i, j - 1)) * zf / 2;
    const n = Math.hypot(dzdx, dzdy, 1);
    const shade = (-dzdx * lx - dzdy * ly + lz) / n;
    // only the shadow side shows on white paper; quantised to 32 steps (the file stays small)
    // and a faint tint by height (higher land a shade darker), so the rise to Nephi reads under a north-west light
    const tint = RELIEF.tint * Math.max(0, Math.min(1, (H0[j * W + i] - 0.1) / 0.4));
    const a = Math.max(0, Math.min(1, (flat - shade) * RELIEF.strength + tint));
    const o = j * (W * 2 + 1) + 1 + i * 2;
    raw[o] = RELIEF.ink;
    raw[o + 1] = Math.round(a * 31) * 8;
  }
}

// ---------- PNG (grey + alpha, 8 bit) ----------
const crcTable = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 4; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
writeFileSync(join(root, RELIEF.file), png);
console.log(`${RELIEF.file}: ${W}×${H}, ${(png.length / 1024).toFixed(0)} KB`);
