// Side-view vessels shared by the world map (canvas icon) and the schematic (SVG): an ancient
// merchant ship (curved hull, raised stern post, one mast, square sail on a yard, steering oar) and a
// small river boat. Drawn facing east (right); mirror for westward travel — never rotated. Pure (no DOM):
// the canvas painter draws on the context it is given.
export const VESSELS = {
  ship: {
    w: 34, h: 30,
    hull: 'M4.5 19 H30.5 Q32.5 18.6 33 16.4 Q31 24.2 24.2 25.6 H10.4 Q5.6 24.6 4.5 19 Z',
    sail: 'M9 5.2 Q17 4.3 25 5.2 Q27.4 10.6 24.2 16 H10 Q12.4 10.6 9 5.2 Z',
    lines: ['M17 19 V2.5', 'M8.5 4.6 Q17 3.6 25.5 4.6', 'M4.6 19.4 Q2.4 15.2 5.4 11.2', 'M7.6 17.4 L4 27.6'],
  },
  boat: {
    w: 26, h: 20,
    hull: 'M2 12 H24 Q22.6 17 18 17.6 H7.4 Q3 16.8 2 12 Z',
    sail: 'M8 3.5 H18 Q19.6 7 18 10.5 H8.6 Q10 7 8 3.5 Z',
    lines: ['M13 12 V2', 'M7.5 3 H18.5'],
  },
};

export const INK = '#111';

/** 'L' when the bearing (degrees, 0 = north, clockwise) heads west, else 'R'. */
export function faceOf(bearing) {
  return Math.sin(((bearing || 0) * Math.PI) / 180) < -1e-6 ? 'L' : 'R';
}

/** Draws a vessel on a 2D canvas context (w×h), with a white halo; `face` 'L' mirrors it. */
export function drawVesselCanvas(g, kind, face, color) {
  const v = VESSELS[kind];
  g.save();
  if (face === 'L') { g.translate(v.w, 0); g.scale(-1, 1); }
  const hull = new Path2D(v.hull), sail = new Path2D(v.sail), lines = v.lines.map(d => new Path2D(d));
  g.lineJoin = 'round'; g.lineCap = 'round';
  // halo
  g.strokeStyle = '#fff'; g.lineWidth = 4;
  for (const p of [hull, sail, ...lines]) g.stroke(p);
  g.fillStyle = '#fff'; g.fill(hull); g.fill(sail);
  // sail, rigging, hull
  g.fillStyle = color; g.fill(sail);
  g.strokeStyle = INK; g.lineWidth = 1.1; g.stroke(sail);
  g.lineWidth = 1.6;
  for (const p of lines) g.stroke(p);
  g.fillStyle = INK; g.fill(hull);
  g.restore();
}

/** SVG children for a vessel: [{tag, attrs}] in drawing order (halo first). */
export function vesselSvgParts(kind, color) {
  const v = VESSELS[kind];
  const halo = { stroke: '#fff', 'stroke-width': 4, fill: '#fff', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
  return [
    ...[v.hull, v.sail, ...v.lines].map(d => ({ tag: 'path', attrs: { d, ...halo } })),
    { tag: 'path', attrs: { d: v.sail, fill: color, stroke: INK, 'stroke-width': 1.1, 'stroke-linejoin': 'round' } },
    ...v.lines.map(d => ({ tag: 'path', attrs: { d, fill: 'none', stroke: INK, 'stroke-width': 1.6, 'stroke-linecap': 'round' } })),
    { tag: 'path', attrs: { d: v.hull, fill: INK } },
  ];
}
