// Scripture Atlas icon artwork, d1 「동판 지도책」: blue-black ink on plate paper, engraved strokes, flat
// colour (no gradients). Motif: an open book with a compass rose rising out of it under a graticule arc.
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
  const point = (deg, len, half) => {
    const tip = polar(cx, cy, len, deg);
    const l = polar(cx, cy, half, deg - 45);
    const r = polar(cx, cy, half, deg + 45);
    out.push(`<path d="M${cx} ${cy}L${tip}L${l}Z" fill="${INK}"/>`);
    out.push(`<path d="M${cx} ${cy}L${tip}L${r}Z" fill="${PAPER}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round"/>`);
  };
  for (const d of [45, 135, 225, 315]) point(d, short, width * 0.75);
  for (const d of [0, 90, 180, 270]) point(d, long, width);
  return out.join('');
}

/** Open book: two curved pages over a cover board, with engraved text lines (detail > 0). */
function book(sw, detail) {
  const left = 'M256 288C210 262 150 256 104 266L104 392C150 382 210 388 256 414Z';
  const right = 'M256 288C302 262 362 256 408 266L408 392C362 382 302 388 256 414Z';
  const cover = 'M84 282L84 410C150 400 212 406 256 432C300 406 362 400 428 410L428 282';
  const lines = [];
  if (detail) {
    for (let k = 1; k <= 4; k++) {
      const y = 266 + k * 24;
      lines.push(`M124 ${y + 2}C164 ${y - 6} 206 ${y} 236 ${y + 14}`);
      lines.push(`M388 ${y + 2}C348 ${y - 6} 306 ${y} 276 ${y + 14}`);
    }
  }
  return `<path d="${cover}" fill="${PAPER}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round"/>`
    + `<path d="${left}" fill="${PAPER}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round"/>`
    + `<path d="${right}" fill="${PAPER}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round"/>`
    + (lines.length ? `<path d="${lines.join('')}" fill="none" stroke="${INK}" stroke-width="${sw * 0.5}" stroke-linecap="round"/>` : '')
    + `<path d="M256 288V414" stroke="${INK}" stroke-width="${sw}"/>`;
}

/** Graticule arc over the rose: a water-blue meridian arc with degree ticks. */
function arc(sw, ticks) {
  const cx = 256, cy = 196, r = 132;
  const [x0, y0] = polar(cx, cy, r, -78);
  const [x1, y1] = polar(cx, cy, r, 78);
  let d = `M${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}`;
  if (ticks) {
    for (let deg = -75; deg <= 75; deg += 15) {
      const [a, b] = polar(cx, cy, r, deg);
      const [c, e] = polar(cx, cy, r + (deg % 45 === 0 ? 18 : 10), deg);
      d += `M${a} ${b}L${c} ${e}`;
    }
  }
  return `<path d="${d}" fill="none" stroke="${WATER}" stroke-width="${sw}" stroke-linecap="butt"/>`;
}

/** The motif (book, rose, arc) on the 512 grid; `fine` adds text lines and ticks (large sizes). */
function motif({ fine = true, sw = 8 } = {}) {
  return arc(sw * 0.6, fine)
    + `<circle cx="256" cy="196" r="62" fill="${PAPER}" stroke="${INK}" stroke-width="${sw * 0.5}"/>`
    + rose(256, 196, 112, 64, 18, sw * 0.5)
    + book(sw, fine);
}

const wrap = (body, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">`
  + `<title>${title}</title>${body}</svg>\n`;

/** Master icon ("any"): the motif inside a double-ruled plate, as on an engraved atlas page. */
export function iconSvg() {
  return wrap(
    `<rect width="512" height="512" fill="${PAPER}"/>`
    + `<rect x="22" y="22" width="468" height="468" fill="none" stroke="${INK}" stroke-width="10"/>`
    + `<rect x="42" y="42" width="428" height="428" fill="none" stroke="${INK}" stroke-width="3"/>`
    + `<g transform="translate(256 262) scale(0.92) translate(-256 -248)">${motif()}</g>`,
    '경전 지도',
  );
}

/** Maskable / apple-touch: full-bleed paper, motif kept inside the central 80% safe circle. */
export function maskableSvg() {
  return wrap(
    `<rect width="512" height="512" fill="${PAPER}"/>`
    + `<g transform="translate(256 254) scale(0.78) translate(-256 -248)">${motif()}</g>`,
    '경전 지도',
  );
}

/** Favicon: the same motif with heavier strokes and no fine lines, legible at 16-32 px. */
export function faviconSvg() {
  return wrap(
    `<rect width="512" height="512" fill="${PAPER}"/>`
    + `<rect x="16" y="16" width="480" height="480" fill="none" stroke="${INK}" stroke-width="28"/>`
    + `<g transform="translate(256 262) scale(1.02) translate(-256 -250)">${motif({ fine: false, sw: 20 })}</g>`,
    '경전 지도',
  );
}
