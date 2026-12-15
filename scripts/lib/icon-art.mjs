// Scripture Atlas icon artwork — owner's final choice C1 「접힌 지도 + 이동 경로」: a three-panel folded map
// (middle panel shaded), a water body on the left, a dotted route from an ink start point to a red
// end point. Flat colours, no gradients; original artwork (no Church logo, no temple, no figures).
// The geometry is the reference drawing (c1 at 512, favc1 at 64) as given; scripts/make-icons.mjs
// writes the SVG files and renders the PNG sizes from these strings.
export const PAPER = '#f7f5ef';
export const SHADE = '#e9e5da';
export const INK = '#1f2328';
export const WATER = '#c9dbe6';
export const SHORE = '#3f6f8f';
export const RED = '#b23a2e';

const OUTLINE = '76,120 188,92 324,120 436,92 436,404 324,432 188,404 76,432';

/** The folded map on the 512 grid (centre of the map ≈ 256, 262). */
const MAP = `<defs><clipPath id="sa-fold"><polygon points="${OUTLINE}"/></clipPath></defs>`
  + `<polygon points="76,120 188,92 188,404 76,432" fill="${PAPER}"/>`
  + `<polygon points="188,92 324,120 324,432 188,404" fill="${SHADE}"/>`
  + `<polygon points="324,120 436,92 436,404 324,432" fill="${PAPER}"/>`
  + `<g clip-path="url(#sa-fold)"><path d="M60,60 L250,60 C230,150 270,210 220,270 C185,312 205,380 170,460 L60,460 Z" fill="${WATER}"/>`
  + `<path d="M250,60 C230,150 270,210 220,270 C185,312 205,380 170,460" fill="none" stroke="${SHORE}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></g>`
  + `<polygon points="${OUTLINE}" fill="none" stroke="${INK}" stroke-width="12" stroke-linejoin="round"/>`
  + `<path d="M188,92 L188,404 M324,120 L324,432" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
  + `<path d="M130,360 C170,300 150,230 215,200 S330,250 370,170" fill="none" stroke="${INK}" stroke-width="14" stroke-dasharray="2 26" stroke-linecap="round" stroke-linejoin="round"/>`
  + `<circle cx="130" cy="360" r="24" fill="${INK}" stroke="${PAPER}" stroke-width="9.6"/>`
  + `<circle cx="370" cy="170" r="26" fill="${RED}" stroke="${PAPER}" stroke-width="10.4"/>`;

const wrap = (size, body, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">`
  + `<title>${title}</title>${body}</svg>\n`;

/** Master icon ("any"): the reference drawing, full-bleed paper. */
export function iconSvg() {
  return wrap(512, `<rect width="512" height="512" fill="${PAPER}"/>${MAP}`, '경전 지도');
}

/** Maskable / apple-touch: the same map at 0.78, centred, so all of it sits inside the 80% safe circle. */
export function maskableSvg() {
  return wrap(512, `<rect width="512" height="512" fill="${PAPER}"/>`
    + `<g transform="translate(256 256) scale(0.78) translate(-256 -262)">${MAP}</g>`, '경전 지도');
}

/** Favicon: its own simplified drawing on a 64 grid (fold outline, route, two points), not a downscale. */
export function faviconSvg() {
  return wrap(64, `<rect width="64" height="64" rx="8" fill="${PAPER}"/>`
    + `<polygon points="6,14 22,9 42,14 58,9 58,50 42,55 22,50 6,55" fill="${PAPER}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`
    + `<path d="M14,44 C22,34 24,26 34,26 S46,22 50,16" fill="none" stroke="${INK}" stroke-width="4" stroke-dasharray="1 7" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<circle cx="14" cy="44" r="5" fill="${INK}" stroke="${PAPER}" stroke-width="2"/>`
    + `<circle cx="50" cy="16" r="5.5" fill="${RED}" stroke="${PAPER}" stroke-width="2.2"/>`, '경전 지도');
}
