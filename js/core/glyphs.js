// Place symbols as SVG path data, centred on (0, 0) in CSS px. The same parts are painted on a canvas for
// the map (Path2D, js/map/icons.js) and as inline SVG for the legend (js/ui/layers.js) and the schematic, so
// they always match. Pure (no DOM): shared by js/map and js/ui.
// Colours are tokens: 'c' = the place's scripture colour, 'paper', 'ink', 'water'.
//
// The temple is drawn in-house: a plain building with a single spire. It deliberately copies no
// Church logo or temple artwork, and has no figure on the spire. A temple of scripture times has its own
// in-house mark, an ancient house with two pillars (ancientTemplePath).
import { parseSymbolKey } from './symbols.js';

// The text font: the app's own subset of Pretendard (fonts/atlas-sans.woff2, css/frame.css), then the system's
// Korean fonts for anything it lacks (Hebrew letters, Chinese characters) and while it loads. Also what canvas
// text is measured in (the ruler, the schematic) and MapLibre draws Korean map labels with.
export const TEXT_FONT = "'Atlas Sans', Pretendard, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";

export const PAPER = '#FBFBF8';
export const INK = '#1B1E23';
export const WATER = '#3F6E8A';
export const SPECK = '#A3A7A6';
/** The Book of Mormon green: the schematic's ink and the bridge to it on the map (css keeps its own copy). */
export const BOM_GREEN = '#23803A';

const circle = (r, cx = 0, cy = 0) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const n = (v) => Math.round(v * 100) / 100;

/** The temple silhouette (with its door cut out: fill with even-odd), scaled by k and moved to (dx, dy). */
export function templePath(k = 1, dx = 0, dy = 0) {
  const P = (x, y) => `${n(dx + x * k)} ${n(dy + y * k)}`;
  return `M${P(-6.5, 6)}L${P(-6.5, 0)}L${P(-4.5, 0)}L${P(-4.5, -2.5)}L${P(-1.6, -2.5)}L${P(-1.6, -6)}L${P(0, -11.5)}L${P(1.6, -6)}`
    + `L${P(1.6, -2.5)}L${P(4.5, -2.5)}L${P(4.5, 0)}L${P(6.5, 0)}L${P(6.5, 6)}Z`
    + `M${P(-1.1, 6)}L${P(-1.1, 2.6)}L${P(1.1, 2.6)}L${P(1.1, 6)}Z`;
}

/**
 * The ancient sanctuary (a temple of scripture times, Task 66), scaled by k and moved to (dx, dy): {body: the
 * house with its door, slab: its flat roof, pillars: the two shafts, caps: their capitals, ground: the base line}.
 */
export function ancientTemplePath(k = 1, dx = 0, dy = 0) {
  const P = (x, y) => `${n(dx + x * k)} ${n(dy + y * k)}`;
  const R = (r) => n(r * k);
  const cap = (x, y) => `M${P(x - 1.3, y)}a${R(1.3)} ${R(1.3)} 0 1 0 ${R(2.6)} 0a${R(1.3)} ${R(1.3)} 0 1 0 ${R(-2.6)} 0Z`;
  return {
    body: `M${P(-4.6, 6)}L${P(-4.6, -3.4)}L${P(4.6, -3.4)}L${P(4.6, 6)}ZM${P(-1.4, 6)}L${P(-1.4, 1.4)}L${P(1.4, 1.4)}L${P(1.4, 6)}`,
    slab: `M${P(-5.8, -3.2)}L${P(-5.8, -5.4)}L${P(5.8, -5.4)}L${P(5.8, -3.2)}Z`,
    pillars: `M${P(-7.6, 6)}L${P(-7.6, -1.2)}M${P(7.6, 6)}L${P(7.6, -1.2)}`,
    caps: `${cap(-7.6, -2.2)}${cap(7.6, -2.2)}`,
    ground: `M${P(-9.2, 6)}L${P(9.2, 6)}`,
  };
}

const wave = (y) => `M-9 ${y}q2.25 -3.4 4.5 0t4.5 0t4.5 0t4.5 0`;

/**
 * Parts for a symbol key ("city-3", "temple-2-old", …) or 'speck' (a place outside the open journey)
 * or 'focus' (the selected place) or 'mtemple' (a temple of today, F4). Each part: {d, fill?, stroke?, width?, dash?, rule?}.
 */
export function symbolParts(key) {
  // F4 a temple of today (the 「성전」 layer): the same in-house silhouette, small, engraved in ink on paper —
  // an outline, so it never reads as a scripture place's filled temple symbol
  if (key === 'mtemple') {
    const d = templePath(0.72, 0, 1.4);
    return [{ d, stroke: PAPER, width: 3.4, rule: 'evenodd' }, { d, fill: PAPER, stroke: INK, width: 1.15, rule: 'evenodd' }];
  }
  if (key === 'speck') return [{ d: circle(2.2), fill: PAPER, stroke: SPECK, width: 1.1 }];
  if (key === 'focus') {
    return [
      { d: circle(13), stroke: PAPER, width: 4 },
      { d: circle(13), stroke: INK, width: 1.6 },
      { d: 'M0 -19V-14M0 14V19M-19 0H-14M14 0H19', stroke: INK, width: 1.6 },
    ];
  }
  const s = parseSymbolKey(key);
  if (!s) return [];
  const k = [0.82, 1, 1.18][s.tier - 1];
  const out = [];
  switch (s.kind) {
    case 'city':
      if (s.tier === 3) out.push({ d: circle(7.4), fill: PAPER }, { d: circle(6), fill: PAPER, stroke: 'c', width: 1.7 }, { d: circle(2.5), fill: 'c' });
      else if (s.tier === 2) out.push({ d: circle(5.4), fill: PAPER }, { d: circle(4.2), fill: PAPER, stroke: 'c', width: 1.7 });
      else out.push({ d: circle(3.9), fill: PAPER }, { d: circle(2.9), fill: 'c' });
      break;
    case 'mountain': {
      const tri = `M${n(-7 * k)} ${n(5 * k)}L0 ${n(-7 * k)}L${n(7 * k)} ${n(5 * k)}Z`;
      out.push({ d: tri, stroke: PAPER, width: 3.6 }, { d: tri, fill: PAPER, stroke: 'c', width: 1.6 },
        { d: `M${n(-2.2 * k)} ${n(-1.5 * k)}L${n(-4.2 * k)} ${n(3.6 * k)}M0 ${n(-3 * k)}L${n(-1.6 * k)} ${n(3.6 * k)}M${n(2.2 * k)} ${n(-1.5 * k)}L${n(1 * k)} ${n(3.6 * k)}`, stroke: 'c', width: 1 });
      break;
    }
    case 'river':
      out.push({ d: wave(1), stroke: PAPER, width: 3.4 }, { d: wave(1), stroke: WATER, width: 1.4 }, { d: circle(2.4 * k), fill: 'c', stroke: PAPER, width: 1 });
      break;
    case 'sea':
      out.push({ d: `${wave(-2)}${wave(3.5)}`, stroke: PAPER, width: 3.4 }, { d: `${wave(-2)}${wave(3.5)}`, stroke: WATER, width: 1.3 },
        { d: circle(2.3 * k, 0, 0.8), fill: 'c', stroke: PAPER, width: 1 });
      break;
    case 'region':
      out.push({ d: circle(8 * k), stroke: PAPER, width: 2.6 }, { d: circle(8 * k), stroke: 'c', width: 1.1, dash: [2.2, 2] }, { d: circle(2), fill: 'c' });
      break;
    case 'site': {
      // A building or spot inside a city: a small square with a centre dot (a city is round).
      const sq = (h) => `M${n(-h)} ${n(-h)}H${n(h)}V${n(h)}H${n(-h)}Z`;
      out.push({ d: sq(5.2 * k), fill: PAPER }, { d: sq(4 * k), fill: PAPER, stroke: 'c', width: 1.6 }, { d: circle(1.5 * k), fill: 'c' });
      break;
    }
    case 'temple': {
      if (s.old) {
        // Task 66 a temple of scripture times: an ancient sanctuary, engraved — a plain house with a flat
        // slab roof and a door, and two free-standing pillars before it (야긴과 보아스, 왕상 7:21); no spire
        const kk = [0.86, 1, 1.1][s.tier - 1];
        const d = ancientTemplePath(kk, 0, 0.5);
        out.push({ d: d.body, stroke: PAPER, width: 3.4 }, { d: d.pillars, stroke: PAPER, width: 3.6 },
          { d: d.body, fill: PAPER, stroke: 'c', width: 1.35 }, { d: d.slab, fill: 'c' },
          { d: d.pillars, stroke: 'c', width: 1.5 }, { d: d.caps, fill: 'c' }, { d: d.ground, stroke: 'c', width: 1.2 });
        break;
      }
      // every other temple (the restored Church's, Task 66): the 「성전」 layer's engraved outline, in its colour
      const kk = [0.8, 0.88, 0.96][s.tier - 1];
      const d = templePath(kk, 0, 1.4);
      out.push({ d, stroke: PAPER, width: 3.4, rule: 'evenodd' }, { d, fill: PAPER, stroke: 'c', width: 1.4, rule: 'evenodd' });
      break;
    }
    default:
  }
  return out;
}

/** Size (CSS px) of the square a symbol is drawn in; its centre is the place. */
export const SYMBOL_BOX = { default: 34, focus: 44 };

/** Paints `parts` centred in a box of `size` px; `color` replaces the 'c' token. */
export function paintParts(g, parts, color, size) {
  g.save();
  g.translate(size / 2, size / 2);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (const p of parts) {
    const path = new Path2D(p.d);
    const col = (t) => (t === 'c' ? color : t);
    if (p.fill) { g.fillStyle = col(p.fill); g.fill(path, p.rule || 'nonzero'); }
    if (p.stroke) {
      g.setLineDash(p.dash || []);
      g.lineWidth = p.width || 1;
      g.strokeStyle = col(p.stroke);
      g.stroke(path);
    }
  }
  g.restore();
}
