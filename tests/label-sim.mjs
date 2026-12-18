// A rough stand-in for MapLibre's label placement (js/map/places.js `places-label`), for tests: greedy, in
// symbol-sort-key order, each name trying the variable anchors left, right, top, bottom at its radial offset,
// a box of estimated glyph advances plus text-padding, never overlapping a box placed before it. Icons ignore
// placement there, so only names collide. Not pixel-exact: glyph advances are estimates.
import { buildIndex, visiblePlaces } from '../js/core/query.js';
import { importanceScores, placeTier, labelClass, minZoomOf, labelRank } from '../js/core/symbols.js';

const SIZE = (tier, z) => { // text-size: interpolate 3 → 8
  const [a, b] = tier === 3 ? [15, 17] : tier === 2 ? [12.5, 14] : [12, 13];
  const t = Math.min(1, Math.max(0, (z - 3) / 5));
  return a + (b - a) * t;
};
const OFFSET = { 3: 0.95, 2: 0.8, 1: 0.7 };
const SPACING = { region: 0.3, water: 0.08, ink: 0 };
const PADDING = 3;
const advance = (ch) => (/[가-힣]/.test(ch) ? 0.87 : ch === ' ' ? 0.26 : /[()·,]/.test(ch) ? 0.32 : 0.6);

function lines(text, spacing) {
  // text-max-width 10em, broken at spaces
  const words = text.split(' ');
  const out = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && width(next, spacing) > 10) { out.push(cur); cur = w; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}
const width = (s, spacing) => [...s].reduce((sum, ch) => sum + advance(ch) + spacing, 0);

const project = ([lon, lat], z) => {
  const scale = 512 * 2 ** z;
  const x = ((lon + 180) / 360) * scale;
  const s = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale;
  return { x, y };
};
const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Ids whose names are placed at zoom `z` (every scripture on, no journey or selection), in placement order. */
export function placedLabels(ds, z, debug = null) {
  const index = buildIndex(ds);
  const state = { collections: new Set(ds.collections.map(c => c.id)), yearRange: null, query: '' };
  const scores = importanceScores(ds);
  const feats = visiblePlaces(index, ds, state).mapped.filter(p => p.coord && z >= minZoomOf(p)).map((p, i) => {
    const tier = placeTier(scores, p.id);
    // MapLibre places a layer tile by tile (top row first, then left to right) and by sort key inside a tile
    const t = project(p.coord, Math.floor(z));
    return { p, i, tier, ty: Math.floor(t.y / 512), tx: Math.floor(t.x / 512), key: labelRank(tier, scores.get(p.id) || 0, p.labelPriority === 'high') };
  });
  feats.sort((a, b) => a.ty - b.ty || a.tx - b.tx || a.key - b.key || a.i - b.i);
  const boxes = [];
  const placed = [];
  for (const { p, tier } of feats) {
    const size = SIZE(tier, z);
    const sp = SPACING[labelClass(p.kind)];
    const ls = lines(p.nameKo, sp);
    const w = Math.max(...ls.map(l => width(l, sp))) * size;
    const h = ls.length * 1.2 * size;
    const r = OFFSET[tier] * size;
    const { x, y } = project(p.coord, z);
    const tries = [
      { x0: x + r, y0: y - h / 2 }, // left
      { x0: x - r - w, y0: y - h / 2 }, // right
      { x0: x - w / 2, y0: y + r }, // top
      { x0: x - w / 2, y0: y - r - h }, // bottom
    ].map(b => ({ x0: b.x0 - PADDING, y0: b.y0 - PADDING, x1: b.x0 + w + PADDING, y1: b.y0 + h + PADDING }));
    const box = tries.find(b => !boxes.some(o => hit(b, o)));
    if (debug && debug.has(p.id)) debug.set(p.id, tries.map(b => boxes.filter(o => hit(b, o)).map(o => o.id)));
    if (box) { boxes.push({ ...box, id: p.id }); placed.push(p.id); }
  }
  return placed;
}
