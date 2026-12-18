// Map icons drawn in code: the place symbols (js/core/glyphs.js), footprints, hoof prints and ruts, vessels and
// the other travellers (js/core/vehicles.js), direction chevrons
// and stop badges, registered on demand through `styleimagemissing`.
import { VESSELS, drawVesselCanvas } from '../core/vessel.js';
import { GLYPHS, drawGlyphCanvas } from '../core/vehicles.js';
import { symbolParts, paintParts, SYMBOL_BOX, INK } from '../core/glyphs.js';

// ---- icons drawn in code (registered on demand through `styleimagemissing`) ----
// Names: atl:<kind>:<color>[:<width>]. Colours are #rrggbb. Drawn at 2× for crisp edges.
export const PR = 2;

// One canvas for every icon, kept in memory (`willReadFrequently`): each icon is read back as soon as it is drawn,
// and a GPU canvas made per icon made every read a GPU round trip — the boot's dozens of place symbols cost
// ~125 ms on a slow phone (review optimization 3b).
let pad = null;
export function canvasImage(w, h, draw) {
  if (!pad) pad = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const c = pad.canvas;
  const cw = Math.ceil(w * PR);
  const ch = Math.ceil(h * PR);
  if (c.width < cw || c.height < ch) { c.width = Math.max(c.width, cw); c.height = Math.max(c.height, ch); }
  pad.setTransform(PR, 0, 0, PR, 0, 0);
  pad.clearRect(0, 0, c.width, c.height);
  pad.save();
  draw(pad);
  pad.restore();
  return pad.getImageData(0, 0, cw, ch);
}

function footShape(g, mirror) {
  // A single sandal-sole print, toes up (north): one outline, wider at the ball, narrow waist, round heel
  // (owner 12-18: simpler than sole + heel + toe dots, which smudged at map size).
  g.save();
  if (mirror) { g.translate(10, 0); g.scale(-1, 1); }
  g.beginPath();
  g.moveTo(5.6, 1.5);
  g.bezierCurveTo(8.6, 1.5, 8.6, 8, 7.2, 10.5);
  g.bezierCurveTo(6.6, 12, 7.2, 14.8, 5, 14.8);
  g.bezierCurveTo(2.8, 14.8, 3, 12, 2.9, 10);
  g.bezierCurveTo(2.4, 6.5, 2.6, 1.5, 5.6, 1.5);
  g.closePath();
  g.restore();
}

function drawIcon(name) {
  const [, kind, color, arg] = name.split(':');
  if (kind === 'sym') {
    // atl:sym:<symbol key>:<colour> — a place symbol (js/core/glyphs.js)
    const [, , key, col] = name.split(':');
    const size = SYMBOL_BOX.default;
    return canvasImage(size, size, g => paintParts(g, symbolParts(key), col, size));
  }
  switch (kind) {
    case 'foot-L':
    case 'foot-R':
      return canvasImage(10, 16, g => {
        footShape(g, kind === 'foot-R');
        g.lineWidth = 2; g.strokeStyle = '#fff'; g.lineJoin = 'round';
        g.stroke(); g.fillStyle = color; g.fill();
      });
    case 'ship-L':
    case 'ship-R':
    case 'boat-L':
    case 'boat-R': {
      const [vk, face] = kind.split('-');
      const v = VESSELS[vk];
      return canvasImage(v.w, v.h, g => drawVesselCanvas(g, vk, face, color));
    }
    // Task 61: hoof prints and wheel ruts (journey colour), train/car/plane side views and the dot (ink)
    case 'hoof':
    case 'rut':
    case 'dot':
      return canvasImage(GLYPHS[kind].w, GLYPHS[kind].h, g => drawGlyphCanvas(g, kind, color, INK));
    case 'train-L':
    case 'train-R':
    case 'car-L':
    case 'car-R':
    case 'plane-L':
    case 'plane-R':
    case 'rider-L':
    case 'rider-R': {
      const [gk, face] = kind.split('-');
      return canvasImage(GLYPHS[gk].w, GLYPHS[gk].h, g => drawGlyphCanvas(g, gk, color, INK, face));
    }
    case 'arrow':
      return canvasImage(14, 14, g => {
        g.lineCap = 'butt'; g.lineJoin = 'miter';
        g.beginPath(); g.moveTo(2.5, 11); g.lineTo(7, 4); g.lineTo(11.5, 11);
        g.lineWidth = 5.5; g.strokeStyle = '#fff'; g.stroke();
        g.lineWidth = 2.4; g.strokeStyle = color; g.stroke();
      });
    case 'badge':
    case 'badge-sq': {
      const w = Math.max(22, Number(arg) || 22);
      const h = 22;
      return canvasImage(w, h, g => {
        g.beginPath();
        if (kind === 'badge') {
          const r = h / 2 - 1;
          g.arc(r + 1, h / 2, r, Math.PI / 2, Math.PI * 1.5);
          g.arc(w - r - 1, h / 2, r, Math.PI * 1.5, Math.PI / 2);
          g.closePath();
        } else g.rect(1, 1, w - 2, h - 2);
        g.fillStyle = color; g.fill();
        g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
      });
    }
    default:
      return null;
  }
}

function onImageMissing(map) {
  return (e) => {
    const id = e.id;
    if (!id || !id.startsWith('atl:') || map.hasImage(id)) return;
    const img = drawIcon(id);
    if (img) map.addImage(id, img, { pixelRatio: PR });
  };
}

/** Symbols that do not depend on a place's colour: the dimmed speck and the selection crosshair. */
export function addImages(map) {
  if (map.hasImage('atl:speck')) return;
  for (const key of ['speck', 'focus', 'mtemple']) {
    const size = key === 'focus' ? SYMBOL_BOX.focus : key === 'mtemple' ? 24 : 16;
    map.addImage(`atl:${key}`, canvasImage(size, size, g => paintParts(g, symbolParts(key), INK, size)), { pixelRatio: PR });
  }
}

const bound = new WeakSet();
/** Draws the app's icons for `map` whenever a layer asks for one it does not have yet (once per map). */
export function bindIcons(map) {
  if (bound.has(map)) return;
  bound.add(map);
  map.on('styleimagemissing', onImageMissing(map));
}
