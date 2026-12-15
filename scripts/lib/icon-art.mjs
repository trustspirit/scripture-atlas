// Scripture Atlas icon artwork, d1 「동판 지도책」: blue-black ink on plate paper, engraved strokes, flat
// colour (no gradients), no frame. Motif: a bold compass rose under one graticule arc with a few ticks.
// Original artwork: no Church logo, no temple, no figures. Drawn on a 512 grid; scripts/make-icons.mjs
// writes the SVG files and renders the PNG sizes from these strings.
export const INK = '#1B1E23';
export const PAPER = '#FBFBF8';
export const WATER = '#3F6E8A';

const r1 = (v) => Math.round(v * 10) / 10;
const polar = (cx, cy, r, deg) => {
  const a = (deg * Math.PI) / 180;
  return [r1(cx + r * Math.sin(a)), r1(cy - r * Math.cos(a))];
};

/** Compass rose: four long points and four short ones, each split into an inked and a paper half. */
function rose(cx, cy, long, short, width, sw) {
  const out = [];
  // short = 0: four points only (the favicon)
  const point = (deg, len, half) => {
    const tip = polar(cx, cy, len, deg);
    const l = polar(cx, cy, half, deg - 45);
    const r = polar(cx, cy, half, deg + 45);
    out.push(`<path d="M${cx} ${cy}L${tip}L${l}Z" fill="${INK}"/>`);
    out.push(`<path d="M${cx} ${cy}L${tip}L${r}Z" fill="${PAPER}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round"/>`);
  };
  if (short) for (const d of [45, 135, 225, 315]) point(d, short, width * 0.7);
  for (const d of [0, 90, 180, 270]) point(d, long, width);
  return out.join('');
}

/** Graticule arc over the rose: one water-blue meridian arc with a few degree ticks. */
function arc(cx, cy, r, sw, ticks) {
  const [x0, y0] = polar(cx, cy, r, -70);
  const [x1, y1] = polar(cx, cy, r, 70);
  let d = `M${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}`;
  for (const deg of ticks) {
    const [a, b] = polar(cx, cy, r, deg);
    const [c, e] = polar(cx, cy, r + 26, deg);
    d += `M${a} ${b}L${c} ${e}`;
  }
  return `<path d="${d}" fill="none" stroke="${WATER}" stroke-width="${sw}" stroke-linecap="butt"/>`;
}

/** The motif on the 512 grid: a bold compass rose under one graticule arc, centred on (256, 256). */
function motif() {
  const cx = 256, cy = 276;
  return arc(cx, cy, 176, 20, [-52, -26, 0, 26, 52])
    + rose(cx, cy, 160, 104, 62, 12);
}

const wrap = (body, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">`
  + `<title>${title}</title>${body}</svg>\n`;

/** Master icon ("any"): the motif on plain plate paper, no frame. */
export function iconSvg() {
  return wrap(
    `<rect width="512" height="512" fill="${PAPER}"/>`
    + `<g transform="translate(256 256) scale(1.1) translate(-256 -256)">${motif()}</g>`,
    '경전 지도',
  );
}

/** Maskable / apple-touch: the same, kept inside the central 80% safe circle (radius 204.8). */
export function maskableSvg() {
  return wrap(
    `<rect width="512" height="512" fill="${PAPER}"/>`
    + `<g transform="translate(256 256) scale(0.94) translate(-256 -256)">${motif()}</g>`,
    '경전 지도',
  );
}

/** Favicon: its own drawing, not a scaled icon. The rose alone, four broad heavy points filling the
 *  square so it still reads at 16 px. No short points, no arc, no ticks. */
export function faviconSvg() {
  return wrap(
    `<rect width="512" height="512" fill="${PAPER}"/>`
    + rose(256, 256, 232, 0, 108, 44),
    '경전 지도',
  );
}
