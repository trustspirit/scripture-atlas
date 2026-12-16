// Book of Mormon schematic ("몰몬경 개략도"): an illustrated, text-derived diagram drawn in SVG (not a
// geographic map — no MapLibre). Grid 0–100 from data/schematic/bom.json is fitted into the area the
// panels leave free. Places open the normal place card; journeys are drawn and animated here when
// the player drives a `view: "schematic"` journey.
// Zoom and pan (Task 24): wheel / trackpad pinch around the cursor, drag, touch pinch, double-click or
// double-tap, the +/−/전체 보기 buttons and +/−/arrow keys. The plate is redrawn through the view
// (core/zoom.js), so labels and strokes keep their screen size; minor labels come in when zoomed.
// Leaving: the 「← 세계 지도로」 button, Escape (js/main.js), or zooming out past the fit.
import { visiblePlaces, mapFilterState } from '../core/query.js';
import {
  schematicLegs, relationsOf, refUrl, planarPointAt, planarUpTo, planarFootprints, planarLength,
} from '../core/schematic.js';
import { smoothPath } from '../core/path.js';
import { IDENTITY, zoomAbout, panBy, clampView, fitGrid as fitGridBox, lerpView, exitPull, pinchExit, wheelGesture, PINCH_EXIT } from '../core/zoom.js';
import { el } from './dom.js';
import { VESSELS, vesselSvgParts } from '../map/vessel.js';
import { templePath } from '../map/glyphs.js';
import { mapPadding, isMobile } from './layout.js';

const NS = 'http://www.w3.org/2000/svg';
const BOM = '#23803A';
const TODO = '#9A9A9A';
const SEA = '#4F6B7C';
const LAND_FILL = '#EEEDEA';
const PRINT_PX = 13; // footprint spacing on screen
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** SVG element builder (attributes only, text via textContent — never innerHTML). */
function s(tag, attrs = {}, children = []) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null && v !== false) n.setAttribute(k, String(v));
  for (const c of [].concat(children)) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const t = (str) => document.createTextNode(String(str));
const tspan = (str, attrs = {}) => s('tspan', attrs, [t(str)]);
const fmt = (v) => (Math.round(v * 10) / 10).toString();
const dOf = (ps, close = false) => (ps.length ? `M${ps.map(p => `${fmt(p[0])} ${fmt(p[1])}`).join('L')}${close ? 'Z' : ''}` : '');

/** Closed Catmull–Rom outline (uniform) through the points, for the invented landmass. */
function closedCurve(pts, n = 8) {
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
function textWidth(str, size, weight = 700) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = `${weight} ${size}px Pretendard, sans-serif`;
  return measureCtx.measureText(str).width;
}

export function createSchematicView(root, { ds, index, sch, store }) {
  const nodeById = new Map(sch.nodes.map(n => [n.placeId, n]));
  const featureById = new Map((sch.features || []).map(f => [f.id, f]));
  const isSchematicId = (id) => nodeById.has(id);

  // ---------- DOM ----------
  const svg = s('svg', { class: 'sch-svg', role: 'group', 'aria-label': '몰몬경 개략도 — 본문 해석으로 그린 그림 지도' });
  const heading = el('h2', { class: 'sch-title', tabindex: '-1' }, [
    el('span', { text: '몰몬경 개략도' }), el('small', { text: '그림 지도 · 본문 해석' }),
  ]);
  const caption = el('p', { class: 'sch-caption', text: sch.caption });
  const legend = el('div', { class: 'sch-legend', 'aria-label': '범례' });
  const inset = el('div', { class: 'sch-inset' });
  const banners = el('div', { class: 'sch-banners' });
  // Off-plate chip during a landfall: back to the world map, focused on where the people came from.
  const originBtn = el('button', { class: 'sch-origin', type: 'button', hidden: true });
  originBtn.addEventListener('click', () => {
    const id = originBtn.dataset.place;
    if (id) store.set({ surface: 'map', bridge: null, selectedJourneyId: null, player: false, step: 0, selectedPlaceId: id, view: 'places' });
  });
  // Way out (Task 24 addendum 7): back to the world map, folding the plate into the portal.
  const exitBtn = el('button', { class: 'sch-exit', type: 'button', 'aria-label': '세계 지도로 돌아가기' }, [el('span', { 'aria-hidden': 'true', text: '←' }), el('span', { text: '세계 지도로' })]);
  exitBtn.addEventListener('click', () => store.set({ surface: 'map' }));
  const zbtn = (label, text, fn, cls = '') => { const b = el('button', { class: `sch-zoom__b ${cls}`, type: 'button', 'aria-label': label, text }); b.addEventListener('click', fn); return b; };
  const zoomIn = zbtn('확대', '+', () => zoomStep(1.6));
  const zoomOut = zbtn('축소', '−', () => zoomStep(1 / 1.6));
  const zoomAll = zbtn('전체 보기', '전체', () => animateView(IDENTITY), 'sch-zoom__all');
  const zoomBox = el('div', { class: 'sch-zoom', role: 'group', 'aria-label': '개략도 확대·축소' }, [zoomIn, zoomOut, zoomAll]);
  const exitHint = el('p', { class: 'sch-exithint', 'aria-hidden': 'true', hidden: true }, [el('span', { text: '세계 지도로 나가기' })]);
  root.replaceChildren(svg, heading, exitBtn, banners, caption, legend, inset, zoomBox, exitHint, originBtn);
  // the plate is fitted below the banners: refit when one appears or is dismissed
  { let seenH = -1; new ResizeObserver(() => { const h = banners.offsetHeight; if (h !== seenH) { seenH = h; requestAnimationFrame(render); } }).observe(banners); }
  buildLegend();

  let area = null;
  let journey = null; // schematic journey being shown
  let legs = []; // grid legs from core
  let step = 0;
  let playerOpen = false;
  let raf = 0;
  let stopClick = () => {};
  let arrival = null; // {a, t} while a bridge landfall plays (a = sch.arrivals entry); t = 1 once arrived
  const pointArrivals = (sch.arrivals || []).filter(a => a.x !== undefined);
  const layers = {};

  // ---------- layout ----------
  // The plate is a fixed-shape drawing: one grid unit is ASPECT times wider than tall at every size,
  // so it is only ever scaled uniformly (never stretched to the free area).
  const ASPECT = 1.1;
  const SIDE_PANEL_W = 230; // the legend's width beside the plate, with its margin
  const LITE_PLATE_W = 480;
  const MAX_ZOOM = 2.2; // a played journey is fitted up to this zoom
  let view = { ...IDENTITY }; // zoom/pan over the 1× fit (core/zoom.js)
  let autoFit = false; // the view was set by a played journey (undone when it closes)
  let fitTarget = null; // {box, max, key}: the grid box the played journey was fitted to, and the area it was fitted in
  let viewRaf = 0;
  let viewTo = null; // where the running ease is heading (a refit may move it)

  /** Grid bbox [x0, y0, x1, y1] of the shown journey (stops + trail), or null. */
  function journeyBox() {
    if (!journey) return null;
    const pts = [];
    for (const st of journey.stops) { const n = nodeById.get(st.placeId); if (n) pts.push([n.x, n.y]); }
    for (const l of legs) pts.push(...l.coords);
    if (!pts.length) return null;
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }

  const areaKey = (base, free) => [base.L, base.T, base.R, base.B, free.L, free.T, free.R, free.B].map(v => Math.round(v)).join(' ');
  const gridFitView = (box, max, base, free) => fitGridBox(box, base, free, { max });

  function computeArea() {
    const r = root.getBoundingClientRect();
    const W = r.width, H = r.height;
    const m = isMobile();
    const pad = mapPadding(0);
    const s0 = store.get();
    const cardOpen = document.documentElement.dataset.place === 'true';
    // free box the plate may use (panels, player, sheet and overlays excluded)
    let FL, FR, FT, FB;
    // Banners (one-time explainer, Lehi landfall) stack under the heading: keep the plate below them.
    let bannerH = banners.childElementCount ? banners.offsetHeight + 10 : 0;
    // phones: the origin chip of a landfall gets its own row under the banners
    if (m && arrival && bannerH) bannerH += 52;
    let zoomRow = false;
    let narrowSide = false;
    if (m) {
      // phones (parked d): the plate takes nearly the whole width; only the caption line is kept clear
      FL = 8; FR = W - 8; FT = Math.max(pad.top + 58, bannerH ? pad.top + 60 + bannerH : 0); FB = H - pad.bottom - Math.max(30, caption.offsetHeight + 14);
      // the 전체 zoom box keeps off the plate (finding 10): a row under it when there is height to spare
      // (portrait: the plate is width-bound), else a column beside it (held sideways)
      const ZB = 44 + 10;
      if ((FB - FT) - ZB >= (FR - FL) / ASPECT) { zoomRow = true; FB -= ZB; } else FR -= ZB;
    } else {
      // the legend and the 높낮이 inset need ~230px beside the plate: on a narrower map (a tablet held
      // upright) they are left out rather than laid over the plate (review 43b M-3), and the plate takes the room
      narrowSide = Math.min(290, (W - pad.left - pad.right) * 0.28) < SIDE_PANEL_W;
      const quietRight = cardOpen || !!s0.selectedJourneyId || narrowSide;
      FL = pad.left + Math.min(110, Math.max(70, (W - pad.left) * 0.09));
      FR = W - pad.right - (quietRight ? 70 : Math.min(290, (W - pad.left - pad.right) * 0.28));
      FT = pad.top + 60 + bannerH; FB = H - pad.bottom - 64;
    }
    if (FB - FT < 120) FB = FT + 120;
    if (FR - FL < 120) FR = FL + 120;
    const FW = FR - FL, FH = FB - FT;
    // whole plate: largest ASPECT-shaped box that fits, centred
    const h = Math.min(FH, FW / ASPECT);
    let ux = (h * ASPECT) / 100, uy = h / 100;
    let L = FL + (FW - h * ASPECT) / 2, T = FT + (FH - h) / 2;
    const base = { L, T, R: L + 100 * ux, B: T + 100 * uy };
    const free = { L: FL, T: FT, R: FR, B: FB };
    // A played journey stays fitted while the free area changes under it (the sheet settling on
    // another snap, banners, the player): fit the same grid box again rather than keep the old pan.
    if (autoFit && fitTarget && fitTarget.key !== null) {
      const key = areaKey(base, free);
      if (key !== fitTarget.key) {
        fitTarget.key = key;
        const to = gridFitView(fitTarget.box, fitTarget.max, base, free);
        if (viewRaf) viewTo = to; else view = to;
      }
    }
    view = clampView(view, base, free);
    const k = view.k;
    return {
      L: k * base.L + view.tx, R: k * base.R + view.tx, T: k * base.T + view.ty, B: k * base.B + view.ty,
      W, H, m, pad, k, base, free, zoomed: k > 1.01, zoomRow, narrowSide,
      // compact: drawn as on a phone (its lettering positions, sizes and short names) — phones, and a plate
      // fitted under ~480px wide (a tablet held upright, review 43b M-3: region names ran into each other).
      // By the 1× fit, so zooming never moves the lettering. lite: fewer words, until zoomed in.
      c: m || base.R - base.L < LITE_PLATE_W,
      lite: (m || base.R - base.L < LITE_PLATE_W) && k < 2,
    };
  }

  const X = (x) => area.L + (x / 100) * (area.R - area.L);
  const Y = (y) => area.T + (y / 100) * (area.B - area.T);
  const P = ([x, y]) => [X(x), Y(y)];
  const nodeXY = (n) => [X(area.c && n.mx != null ? n.mx : n.x), Y(area.c && n.my != null ? n.my : n.y)];

  // ---------- static plate ----------
  function drawBase() {
    const A = area;
    const g = s('g', { class: 'sch-base', 'aria-hidden': 'true' });
    const sc = A.c ? 0.8 : 1;
    const rfs = A.c ? 11 : 13;
    const landPts = closedCurve(sch.shapes.land).map(P);
    const landD = dOf(landPts, true);
    const defs = s('defs', {}, [
      s('pattern', { id: 'sch-wv', width: 34, height: 18, patternUnits: 'userSpaceOnUse' }, [
        s('path', { d: 'M2 6 q4 -3 8 0 t8 0', stroke: '#B9CAD4', fill: 'none', 'stroke-width': 1 }),
        s('path', { d: 'M19 15 q4 -3 8 0', stroke: '#B9CAD4', fill: 'none', 'stroke-width': 1 }),
      ]),
      s('pattern', { id: 'sch-stp', width: 7, height: 7, patternUnits: 'userSpaceOnUse' }, [
        s('circle', { cx: 1.5, cy: 1.5, r: 0.9, fill: '#86867E' }), s('circle', { cx: 5, cy: 4.8, r: 0.7, fill: '#86867E' }),
      ]),
      s('clipPath', { id: 'sch-landclip' }, [s('path', { d: landD })]),
    ]);
    g.append(defs,
      s('rect', { x: 0, y: 0, width: A.W, height: A.H, fill: '#DCE6EC' }),
      s('rect', { x: 0, y: 0, width: A.W, height: A.H, fill: 'url(#sch-wv)' }),
      s('path', { d: landD, fill: 'none', stroke: '#C6D4DC', 'stroke-width': 9, 'stroke-linejoin': 'round' }),
      s('path', { d: landD, fill: LAND_FILL, stroke: '#555', 'stroke-width': 1.3, 'stroke-linejoin': 'round' }));
    // wilderness strip (앨 22:27)
    const st = sch.shapes.strip;
    const tp = smoothPath(st.top, 10).map(P);
    const bp = smoothPath(st.bottom, 10).map(P);
    g.append(s('g', { 'clip-path': 'url(#sch-landclip)' }, [
      s('path', { d: dOf([...tp, ...bp], true), fill: 'url(#sch-stp)' }),
      s('path', { d: dOf(tp), fill: 'none', stroke: '#777', 'stroke-dasharray': '1 3' }),
      s('path', { d: dOf(bp), fill: 'none', stroke: '#777', 'stroke-dasharray': '1 3' }),
    ]));
    // highland glyphs (‘올라가다’) and a few trees — decoration only
    for (const [x, y, k = 1] of sch.shapes.highlands || []) {
      const cx = X(x), cy = Y(y), w = 9 * k * sc, h = 8 * k * sc;
      g.append(s('path', { d: `M${cx - w} ${cy + h * 0.5} L${cx} ${cy - h} L${cx + w} ${cy + h * 0.5}`, fill: LAND_FILL, stroke: '#555', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }),
        s('path', { d: `M${cx + w * 0.25} ${cy - h * 0.45} l${w * 0.3} ${h * 0.55} M${cx + w * 0.5} ${cy - h * 0.1} l${w * 0.3} ${h * 0.45}`, stroke: '#555', 'stroke-width': 0.9 }));
    }
    for (const [x, y] of sch.shapes.trees || []) {
      g.append(s('path', { d: `M${X(x)} ${Y(y) + 5 * sc} v-4`, stroke: '#555' }), s('circle', { cx: X(x), cy: Y(y) - 2 * sc, r: 3.6 * sc, fill: LAND_FILL, stroke: '#555' }));
    }
    // lettering: regions, strip, seas, neck
    for (const lb of sch.labels || []) {
      const refs = (lb.refs || []).join('; ');
      if (lb.kind === 'region') {
        const x = X(A.c && lb.mx != null ? lb.mx : lb.x), y = Y(A.c && lb.my != null ? lb.my : lb.y);
        const extra = A.lite ? '' : [lb.sub, refs].filter(Boolean).join(' · ');
        g.append(s('text', { x, y, class: 'sch-reg sch-lbl', 'font-size': rfs + 1, fill: '#555', 'letter-spacing': '.38em' }, [
          t(lb.text), extra ? tspan(extra, { 'font-weight': 500, fill: '#666', 'font-size': rfs - 2, 'letter-spacing': 0, dx: 8 }) : null,
        ]));
      } else if (lb.kind === 'strip') {
        const sub = A.lite ? refs : [lb.sub, refs].filter(Boolean).join(' · ');
        g.append(s('text', { x: X(lb.x), y: Y(lb.y) + 4.5, class: 'sch-reg sch-lbl', 'font-size': rfs, fill: '#444', 'letter-spacing': '.12em' }, [
          t(lb.text), tspan(sub, { 'font-weight': 500, fill: '#666', 'letter-spacing': 0, dx: 6 }),
        ]));
      } else if (lb.kind === 'sea') {
        g.append(s('text', { transform: `translate(${X(lb.x)} ${Y(lb.y)}) rotate(-90)`, 'text-anchor': 'middle', 'font-size': rfs + 1, fill: SEA, 'font-weight': 700, 'letter-spacing': '.45em', class: 'sch-sea' }, [
          t(lb.text), A.lite ? null : tspan(refs, { 'font-weight': 500, 'letter-spacing': 0, 'font-size': rfs - 1, dx: 10 }),
        ]));
      } else if (lb.kind === 'neck' && !(A.c && journey)) {
        const [fx, fy] = P(lb.from);
        const tx = X(lb.x) - (A.c ? X(lb.x) - X(lb.from[0] + 4.5) : 0);
        g.append(s('path', { d: `M${fx} ${fy} H${tx}`, stroke: '#555' }));
        if (A.c) {
          g.append(s('text', { x: tx + 4, y: fy + 4, class: 'sch-reg sch-lbl', 'font-size': rfs, fill: '#333' }, [t(`${lb.text} · ${refs}`)]));
        } else {
          g.append(s('text', { x: tx + 6, y: fy - 3, class: 'sch-reg sch-lbl', 'font-size': rfs, 'letter-spacing': '.2em', fill: '#333' }, [t(lb.text)]),
            s('text', { x: tx + 6, y: fy + 13, class: 'sch-lbl', 'font-size': rfs - 1, fill: '#444' }, [t(`${lb.sub} · ${refs}`)]));
        }
      }
    }
    // north arrow
    const nx = A.m ? A.W - 34 : A.zoomed ? A.W - A.pad.right - 110 : X(96);
    const ny = A.m ? A.pad.top + 30 : A.zoomed ? A.pad.top + 30 : A.T - 30;
    g.append(s('g', { transform: `translate(${nx} ${ny})` }, [
      s('path', { d: 'M0 18 V-6 M-5 1 L0 -7 L5 1', fill: 'none', stroke: '#111', 'stroke-width': 1.5 }),
      s('text', { y: 32, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, class: 'sch-lbl' }, [t('본문 기준 북')]),
    ]));
    return g;
  }

  function drawRiver(quiet, dimmed, focus) {
    const A = area;
    const rv = sch.shapes.river;
    const op = dimmed ? 0.4 : 1;
    const g = s('g', { class: 'sch-river', opacity: op });
    g.append(
      s('path', { d: dOf(smoothPath(rv.upper, 10).map(P)), stroke: SEA, 'stroke-width': 2.6, fill: 'none', 'stroke-linecap': 'round' }),
      s('path', { d: dOf(smoothPath(rv.lower, 10).map(P)), stroke: SEA, 'stroke-width': 2, 'stroke-dasharray': '5 4', fill: 'none' }),
      s('circle', { cx: X(rv.source.x), cy: Y(rv.source.y), r: 3.2, fill: SEA }),
    );
    if (!A.lite && (!quiet || A.k >= 2)) {
      g.append(s('text', { x: X(rv.source.x) + 8, y: Y(rv.source.y) + 4, 'font-size': 12, fill: SEA, class: 'sch-lbl' }, [t(`${rv.source.text} · ${rv.source.refs.join('; ')}`)]));
      if (!focus) g.append(s('text', { x: X(rv.lowerNote.x) - 8, y: Y(rv.lowerNote.y), 'font-size': 12, fill: SEA, class: 'sch-lbl', 'text-anchor': 'end' }, [t(rv.lowerNote.text)]));
    }
    return g;
  }

  // ---------- glyphs ----------
  function glyph(n, cx, cy, op) {
    const dash = n.disputed ? '3 2' : null;
    const k = area.m ? 0.8 : 1;
    switch (n.kind) {
      case 'city': return s('g', { transform: `translate(${cx} ${cy}) scale(${k})`, opacity: op }, [
        s('path', { d: 'M-8 6 V-2 h2.5 v-2 h2 v2 h2 v-6 h3 v6 h2 v-2 h2 v2 h2.5 V6 Z', fill: n.disputed ? '#fff' : BOM, stroke: '#111', 'stroke-width': 1.3, 'stroke-dasharray': dash }),
        s('rect', { x: -1.5, y: 1.5, width: 3, height: 4.5, fill: '#fff' }),
      ]);
      case 'hill': return s('path', { transform: `translate(${cx} ${cy}) scale(${k})`, d: 'M-11 5 Q-4 -9 0 -8 Q5 -8 11 5 Z', fill: '#E1DFD8', stroke: '#555', 'stroke-width': 1.2, 'stroke-dasharray': dash, opacity: op });
      case 'water': return s('ellipse', { cx, cy, rx: 10 * k, ry: 4.8 * k, fill: '#DCE6EC', stroke: SEA, 'stroke-width': 1.3, 'stroke-dasharray': dash, opacity: op });
      case 'valley': return s('path', { transform: `translate(${cx} ${cy}) scale(${k})`, d: 'M-10 -4 Q-4 -3 0 4 Q4 -3 10 -4', fill: 'none', stroke: '#555', 'stroke-width': 1.4, 'stroke-dasharray': dash, opacity: op });
      // the atlas's own temple symbol (js/map/glyphs.js): a building with one spire, the door cut out
      case 'temple': return s('path', { transform: `translate(${cx} ${cy}) scale(${k * 1.15})`, d: templePath(), fill: BOM, 'fill-rule': 'evenodd', stroke: '#111', 'stroke-width': 1, 'stroke-linejoin': 'round', opacity: op });
      case 'spot': return s('circle', { cx, cy, r: 5, fill: '#fff', stroke: BOM, 'stroke-width': 1.8, 'stroke-dasharray': '3 2.4', opacity: op });
      case 'way': return s('path', { transform: `translate(${cx} ${cy})`, d: 'M-7 0 H7 M-7 -4 V4 M7 -4 V4', stroke: '#555', 'stroke-width': 1.4, 'stroke-dasharray': '2 1.5', opacity: op });
      default: return null;
    }
  }

  // ---------- place nodes ----------
  function drawNodes(ctx) {
    const A = area;
    const fs = A.c ? 12 : 14;
    const g = s('g', { class: 'sch-nodes' });
    for (const n of sch.nodes) {
      const id = n.placeId;
      const place = index.placeById.get(id);
      const name = (A.c && n.mlabel) || n.label || (place ? place.nameKo : id);
      const stopSteps = ctx.stopSteps.get(id);
      const isStop = !!stopSteps;
      if (n.kind === 'way' && !isStop && !ctx.focusRel.has(id) && ctx.focus !== id) continue;
      const [cx, cy] = nodeXY(n);
      const isFocus = id === ctx.focus;
      const dim = ctx.dim(id);
      const grp = s('g', {
        class: `sch-node${isFocus ? ' is-focus' : ''}`, 'data-place': id, role: 'button', tabindex: isStop ? -1 : 0,
        'aria-label': `${place ? place.nameKo : name} — 장소 카드 열기`,
      });
      const hitR = A.m ? 22 : 16;
      grp.append(s('circle', { cx, cy, r: hitR, fill: 'transparent', class: 'sch-hit' }));
      if (n.kind === 'river') {
        // the river itself is drawn by drawRiver; its node is the rotated label
        if (!ctx.quiet && !(A.m && ctx.focus) && !isStop) {
          grp.append(s('text', { transform: `translate(${X(sch.shapes.river.label[0]) + 4} ${Y(sch.shapes.river.label[1])}) rotate(-80)`, 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 700, fill: SEA, 'letter-spacing': '.25em', class: 'sch-lbl', opacity: dim ? 0.4 : 1 }, [t(name)]));
          grp.querySelector('.sch-hit').setAttribute('cx', X(sch.shapes.river.label[0]) + 4);
          grp.querySelector('.sch-hit').setAttribute('cy', Y(sch.shapes.river.label[1]));
        }
        if (isFocus) grp.append(s('circle', { cx: X(sch.shapes.river.label[0]) + 4, cy: Y(sch.shapes.river.label[1]), r: 17, fill: 'none', stroke: '#111', 'stroke-width': 2 }));
        if (!isStop) { g.append(grp); continue; }
      }
      if (!isStop) {
        if (isFocus) grp.append(s('circle', { cx, cy, r: 17, fill: 'none', stroke: '#111', 'stroke-width': 2 }));
        const gl = glyph(n, cx, cy, dim ? 0.35 : 1);
        if (gl) grp.append(gl);
        // a place with a temple in the text (e.g. the land of Nephi): the small ink temple badge, as on the map
        if (place && place.temple && n.kind !== 'temple') {
          const bk = A.m ? 0.45 : 0.55;
          grp.append(s('path', { d: templePath(bk, cx + 9 * bk * 1.6, cy - 9), fill: '#1B1E23', 'fill-rule': 'evenodd', stroke: '#FBFBF8', 'stroke-width': 0.8, 'paint-order': 'stroke', opacity: dim ? 0.35 : 1 }));
        }
      }
      // label
      // zoomed in (k ≥ 2) the quiet and dimmed names come back: there is room for them
      const landfallHere = !!arrival && arrival.a.placeId === id && arrival.a.x !== undefined; // the bridge labels it
      const showLabel = !landfallHere && !(A.lite && ctx.focus && !isFocus) && !(dim && (A.lite || (ctx.quiet && A.k < 2)) && !isStop);
      if (showLabel) {
        const land = n.kind === 'land' && !isStop;
        const off = isStop ? 18 : isFocus ? 22 : land ? 0 : 13;
        const side = (A.c && n.mside) || n.side || 'r';
        let anchor = side === 'l' ? 'end' : side === 'b' ? 'middle' : 'start';
        let lx = side === 'l' ? cx - off : side === 'b' ? cx : cx + off;
        let ly = side === 'b' ? cy + off + 8 : cy;
        if (land && side === 'l') lx = cx; // land names are lettered at the point
        if (A.m && isFocus) { anchor = 'end'; lx = cx - 14; ly = cy + 24; }
        const size = isFocus ? fs + 4 : isStop ? fs + 1 : land ? fs - 0.5 : fs;
        const weight = isFocus || isStop ? 800 : land ? 700 : n.kind === 'city' ? 700 : 600;
        const todo = isStop && ctx.playerOpen && Math.min(...stopSteps) > ctx.step;
        const colr = todo ? '#6A6A6A' : land ? '#444' : n.kind === 'water' ? '#3E5A6B' : (n.kind === 'hill' || n.kind === 'valley') ? '#333' : '#111';
        const showRef = !A.lite && (!ctx.quiet || A.k >= 2.5) && !ctx.focus && ['hill', 'water', 'temple'].includes(n.kind);
        const kids = [t(name)];
        if (n.alt && !A.lite) kids.push(tspan(`(${n.alt})`, { 'font-weight': 600, fill: '#555', dx: 4 }));
        if (n.disputed && !A.lite && !ctx.journeyShown) kids.push(tspan('위치 추정', { class: 'sch-est', 'font-size': fs - 3, 'font-weight': 600, fill: '#5E5E5E', 'letter-spacing': 0, dx: 5 }));
        if (showRef) kids.push(tspan(n.refs.join('; '), { 'font-size': fs - 3, 'font-weight': 500, fill: '#5E5E5E', 'letter-spacing': 0, dx: 5 }));
        const hasSub = !!n.sub && !A.lite && !isStop;
        // settleLabels() may move it to another side (or quiet it) when it lands on other lettering
        // the chosen place's name too: on a small plate its numbered relation markers and the region names
        // crowd it (final review M7), so it takes the clearest side like any other name
        const movable = !hasSub;
        const pri = isStop || isFocus ? 5 : n.kind === 'way' ? 0 : n.disputed ? 1 : land ? 2 : n.kind === 'city' ? 4 : 3;
        grp.append(s('text', {
          x: lx, y: ly + size * 0.36, class: 'sch-lbl', 'text-anchor': anchor, 'font-size': size, 'font-weight': weight, fill: colr,
          'letter-spacing': land ? '.22em' : null, opacity: dim ? 0.45 : 1,
          'data-lbl': movable ? [fmt(cx), fmt(cy), off, land ? 1 : 0, A.m && isFocus ? 'b' : side, pri, fmt(size * 0.36), isFocus ? 1 : 0].join(' ') : null,
        }, kids));
        if (hasSub) {
          grp.append(s('text', { x: lx, y: ly + size * 0.36 + 15, class: 'sch-lbl', 'text-anchor': anchor, 'font-size': fs - 2, 'font-weight': 600, fill: '#555', 'letter-spacing': '.15em', opacity: dim ? 0.45 : 1 }, [t(n.sub)]));
        }
      }
      g.append(grp);
    }
    return g;
  }

  // Landfall points (Lehi): a dashed coast marker, always shown in the overview; labelled large while
  // that bridge plays.
  function drawArrival(ctx) {
    if (!pointArrivals.length || ctx.journeyShown) return null;
    const A = area;
    const g = s('g', { class: 'sch-arrival' });
    for (const a of pointArrivals) {
      const [cx, cy] = P([a.x, a.y]);
      const big = !!arrival && arrival.a === a;
      // a landfall at a place on the plate (Lehi: the land of first inheritance) is that place's node;
      // only the bridge adds its large label there
      const atNode = !!a.placeId && nodeById.has(a.placeId);
      if (atNode && !big) continue;
      if (!atNode) g.append(s('circle', { cx, cy, r: 7, fill: '#fff', stroke: '#111', 'stroke-width': 1.5, 'stroke-dasharray': '3 2.5' }));
      if (!A.m || big) {
        g.append(s('text', { x: cx + 12, y: cy + (big ? -8 : 4), class: 'sch-lbl', 'font-size': big ? 14 : 12, 'font-weight': 700 }, [
          t(a.label), tspan(` (${a.note}, ${a.refs.join('; ')})`, { 'font-weight': 600, fill: '#555' }),
        ]));
        if (big && !A.m) g.append(s('text', { x: cx + 12, y: cy + 10, class: 'sch-lbl', 'font-size': 12, fill: '#555' }, [t(a.hint)]));
      }
    }
    return g;
  }

  // Landfall in a whole land (Jaredites, Mulek): the text names the land but no landing place, so the
  // land is shaded (dashed edge) and labelled — never a point.
  const LANDING_LABEL_Y = 9;
  function drawLanding() {
    const a = arrival && arrival.a;
    if (!a || !a.area) return null;
    const pts = closedCurve(a.area).map(P);
    const xs = pts.map(p => p[0]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    // label in the middle of the land, clear of the region lettering and the banners above
    const top = Y(LANDING_LABEL_Y) - 22;
    const g = s('g', { class: `sch-landing${arrival.t < 1 ? ' is-new' : ''}` });
    g.append(
      s('path', { d: dOf(pts, true), fill: BOM, 'fill-opacity': 0.13, stroke: BOM, 'stroke-width': 2, 'stroke-dasharray': '7 5', 'clip-path': 'url(#sch-landclip)' }),
      s('text', { x: cx, y: top + 22, 'text-anchor': 'middle', class: 'sch-lbl sch-landing__lbl', 'font-size': area.m ? 13 : 15, 'font-weight': 800, fill: '#135A25' }, [
        // phones: the banner above already gives the note and references
        t(a.label), ...(area.m ? [] : [tspan(` (${a.note}, ${a.refs.join('; ')})`, { 'font-weight': 600, fill: '#444', 'font-size': 12.5 })]),
      ]),
    );
    if (!area.m) g.append(s('text', { x: cx, y: top + 40, 'text-anchor': 'middle', class: 'sch-lbl sch-landing__lbl', 'font-size': 12, fill: '#444' }, [t(a.hint)]));
    return g;
  }

  // ---------- relations of a focused place (numbered like the card section) ----------
  function drawRelations(focus) {
    const n = nodeById.get(focus);
    if (!n) return null;
    const g = s('g', { class: 'sch-rel', 'aria-hidden': 'true' });
    const [fx, fy] = nodeXY(n);
    const rels = relationsOf(sch, focus);
    const markers = [];
    rels.forEach((r, i) => {
      const other = nodeById.get(r.other) || featureById.get(r.other);
      if (!other) return;
      let ox, oy;
      if (nodeById.has(r.other)) [ox, oy] = r.other === 'river-sidon' ? [X(sch.shapes.river.label[0]), Y(sch.shapes.river.label[1])] : nodeXY(other);
      else [ox, oy] = [X(other.x), Y(other.y)];
      const isFeature = !nodeById.has(r.other);
      if (!isFeature) {
        g.append(s('path', { d: `M${fx} ${fy} L${ox} ${oy}`, stroke: BOM, 'stroke-width': 2, 'stroke-dasharray': r.disputed ? '6 5' : null, fill: 'none' }));
      }
      let mx = isFeature ? ox : fx + (ox - fx) * 0.6;
      let my = isFeature ? oy : fy + (oy - fy) * 0.6;
      for (let k = 0; k < 6 && markers.some(m => Math.hypot(m[0] - mx, m[1] - my) < 24); k++) {
        if (isFeature) { mx += 24; } else { const f = 0.6 - 0.1 * (k + 1); mx = fx + (ox - fx) * Math.max(0.25, f); my = fy + (oy - fy) * Math.max(0.25, f); }
      }
      markers.push([mx, my]);
      g.append(s('g', { transform: `translate(${mx} ${my})`, 'data-line': isFeature ? null : [fx, fy, ox, oy].map(fmt).join(' ') }, [
        s('rect', { x: -10, y: -10, width: 20, height: 20, fill: r.disputed ? '#fff' : '#111', stroke: '#111', 'stroke-dasharray': r.disputed ? '3 2' : null }),
        s('text', { y: 4.5, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 700, fill: r.disputed ? '#111' : '#fff' }, [t(i + 1)]),
      ]));
    });
    return g;
  }

  // ---------- journeys ----------
  const legScreen = () => legs.map(l => ({ ...l, ps: l.coords.map(P) }));

  function trail(ps, col, op, width = 3.4) {
    return [
      s('path', { d: dOf(ps), fill: 'none', stroke: '#fff', 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.75 }),
      s('path', { d: dOf(ps), fill: 'none', stroke: col, 'stroke-width': 1.2, opacity: op * 0.55 }),
      s('path', { d: dOf(ps), fill: 'none', stroke: col, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-dasharray': '0.1 7', opacity: op }),
    ];
  }

  function arrow(ps, f, col) {
    const p = planarPointAt(ps, f);
    return s('path', { transform: `translate(${fmt(p.x)} ${fmt(p.y)}) rotate(${fmt(p.angle)})`, d: 'M-4 -4.5 L3 0 L-4 4.5', fill: 'none', stroke: col, 'stroke-width': 2 });
  }

  function footprint(p, op) {
    const off = p.side === 'L' ? -3.2 : 3.2;
    return s('g', { transform: `translate(${fmt(p.x)} ${fmt(p.y)}) rotate(${fmt(p.angle + 90)}) translate(${off} 0)`, opacity: op }, [
      s('ellipse', { cx: 0, cy: -1, rx: 1.7, ry: 2.6, fill: '#3B3B36' }),
      s('ellipse', { cx: 0, cy: 2.6, rx: 1.2, ry: 1.2, fill: '#3B3B36' }),
    ]);
  }

  /** Duration tag on a leg ("8일 · 모사 23:3"), black once the leg is walked. */
  /** Box (left, top-centre) beside the leg at fraction f, on side ±1, `gap` px from the line. */
  function besideLeg(ps, f, side, gap, w, h) {
    const p = planarPointAt(ps, f);
    const a = (p.angle * Math.PI) / 180;
    const nx = -Math.sin(a) * side, ny = Math.cos(a) * side;
    const reach = Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2;
    const cx = p.x + nx * (gap + reach), cy = p.y + ny * (gap + reach);
    return { x: cx - w / 2, y: cy };
  }

  // Tag positions chosen once per layout (see placeTags) and reused by every animation frame.
  let tagPos = new Map();
  const TAG_TRIES = [];
  for (const gap of [8, 20, 34, 50]) for (const f of [0.5, 0.36, 0.64, 0.24, 0.76, 0.12, 0.88]) for (const side of [1, -1]) TAG_TRIES.push({ f, side, gap });
  const TAG_SLIDE = [0, -14, 14, -28, 28, -42, 42]; // px a tag may slide sideways when no spot beside its leg is clear
  const TAG_SEA_K = 6; // a px² over a sea name costs this many over a place name (Task 47 re-review m-1)

  function durationTag(leg, stop, done) {
    if (!stop.duration) return null;
    const label = area.m ? stop.duration : `${stop.duration} · ${stop.legRef}`;
    const w = textWidth(label, 12.5) + 12;
    const pos = tagPos.get(leg.index) || besideLeg(leg.ps, 0.5, 1, 8, w, 20);
    const dx = pos.x, dy = pos.y;
    return s('g', { class: 'sch-dur', 'data-leg': leg.index, 'data-w': fmt(w), transform: `translate(${fmt(dx)} ${fmt(dy)})` }, [
      s('rect', { x: 0, y: -10, width: w, height: 20, fill: done ? '#111' : '#fff', stroke: '#111' }),
      s('text', { x: 6, y: 4.5, 'font-size': 12.5, 'font-weight': 700, fill: done ? '#fff' : '#111' }, [t(label)]),
    ]);
  }

  function badge(i, last, state, cx, cy, disputed, name) {
    const end = i === 0 || i === last;
    const col = state === 'cur' ? '#111' : state === 'todo' ? TODO : BOM;
    const fill = state === 'cur' ? '#111' : (end && state !== 'todo') ? BOM : '#fff';
    const tcol = state === 'cur' || (end && state !== 'todo') ? '#fff' : state === 'todo' ? '#666' : BOM;
    const r = state === 'cur' ? 14 : 12;
    return s('g', {
      class: 'sch-badge', 'data-step': i, role: 'button', tabindex: 0, 'aria-label': `${i + 1}번 정거장 · ${name}`,
    }, [
      s('circle', { cx, cy, r: area.m ? 22 : 18, fill: 'transparent' }),
      end ? s('rect', { x: cx - r, y: cy - r, width: r * 2, height: r * 2, fill, stroke: col, 'stroke-width': 2 })
        : s('circle', { cx, cy, r, fill, stroke: col, 'stroke-width': 2, 'stroke-dasharray': disputed ? '4 3' : null }),
      s('text', { x: cx, y: cy + 4.5, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 700, fill: tcol }, [t(i + 1)]),
    ]);
  }

  /** Journey layer at `step`; `tArr` = how far along the leg arriving at `step` (1 = arrived). */
  function drawJourney(tArr = 1) {
    const g = s('g', { class: 'sch-journey' });
    if (!journey) return g;
    const L = legScreen();
    const last = journey.stops.length - 1;
    const fgPrints = [];
    L.forEach((leg) => {
      const stop = journey.stops[leg.index];
      const op = leg.disputed ? 0.6 : 0.95;
      if (!playerOpen) {
        g.append(...trail(leg.ps, BOM, leg.disputed ? 0.6 : 0.9), arrow(leg.ps, 0.5, BOM));
        g.append(durationTag(leg, stop, false) || '');
        return;
      }
      g.append(...trail(leg.ps, TODO, leg.disputed ? 0.6 : 0.9, 3));
      if (leg.toIndex < step) g.append(...trail(leg.ps, BOM, op));
      else if (leg.toIndex === step && tArr > 0) g.append(...trail(planarUpTo(leg.ps, tArr), BOM, op));
      for (const f of [0.3, 0.72]) {
        if (leg.toIndex === step && f < tArr + 0.05) continue;
        g.append(arrow(leg.ps, f, leg.toIndex < step ? BOM : '#8A8A8A'));
      }
      if (leg.toIndex <= step) {
        const prints = planarFootprints(leg.ps, PRINT_PX);
        const upto = leg.toIndex === step ? tArr * planarLength(leg.ps) : Infinity;
        for (const p of prints) if (p.d <= upto) fgPrints.push(footprint(p, leg.toIndex === step ? 0.95 : 0.45));
      }
      // Phones: only the leg being walked carries its tag (the strip lists every duration).
      if (!area.m || leg.toIndex === step) g.append(durationTag(leg, stop, leg.toIndex <= step && (leg.toIndex < step || tArr >= 1)) || '');
    });
    g.append(...fgPrints);
    // "경로 방향: 해석에 따라 다름" next to the first disputed leg (desktop)
    const di = L.find(l => l.disputed);
    if (di && !area.m) {
      const NOTE = '경로 방향: 해석에 따라 다름';
      const pos = tagPos.get('note') || besideLeg(di.ps, 0.5, -1, 8, textWidth(NOTE, 12) + 4, 16);
      g.append(s('text', { x: fmt(pos.x + 2), y: fmt(pos.y + 4), class: 'sch-lbl sch-dnote', 'data-leg': di.index, 'data-w': fmt(textWidth(NOTE, 12) + 4), 'font-size': 12, 'font-weight': 700, fill: '#444' }, [t(NOTE)]));
    }
    // walker while a leg is being walked
    if (playerOpen && tArr < 1) {
      const leg = L.find(l => l.toIndex === step);
      if (leg) {
        const p = planarPointAt(leg.ps, tArr);
        g.append(s('g', { class: 'sch-walker', transform: `translate(${fmt(p.x)} ${fmt(p.y)})` }, [
          s('rect', { x: -12, y: -12, width: 24, height: 24, fill: '#fff', stroke: '#111' }),
          s('path', { d: 'M-5 -6 h3 v6 h-3z M2 0 h3 v6 h-3z', fill: BOM }),
        ]));
      }
    }
    // numbered stops (a place visited twice keeps its first badge position; numbers per stop)
    const seen = new Map();
    journey.stops.forEach((st, i) => {
      const n = nodeById.get(st.placeId);
      if (!n) return;
      let [cx, cy] = n.placeId === 'river-sidon' ? [X(n.x), Y(n.y)] : nodeXY(n);
      const k = seen.get(st.placeId) || 0;
      seen.set(st.placeId, k + 1);
      cx += k * 28;
      const arrived = i < step || (i === step && tArr >= 1);
      const state = !playerOpen ? 'all' : i === step ? 'cur' : arrived ? 'done' : 'todo';
      const place = index.placeById.get(st.placeId);
      g.append(badge(i, last, state, cx, cy, n.disputed, place ? place.nameKo : st.placeId));
    });
    return g;
  }

  let allLegs = new Map(); // journey id → screen legs, for title placement

  function drawAllJourneys() {
    const g = s('g', { class: 'sch-alltrails' });
    allLegs = new Map();
    for (const j of ds.journeys) {
      if (j.view !== 'schematic') continue;
      const ls = schematicLegs(j, sch).map(l => ({ ...l, ps: l.coords.map(P) }));
      if (!ls.length) continue;
      allLegs.set(j.id, ls);
      ls.forEach(l => g.append(...trail(l.ps, BOM, l.disputed ? 0.5 : 0.85)));
      const sp = ls[0].ps[0], ep = ls[ls.length - 1].ps.slice(-1)[0];
      g.append(s('rect', { x: sp[0] - 5, y: sp[1] - 5, width: 10, height: 10, fill: BOM, stroke: '#fff' }),
        s('rect', { x: ep[0] - 5, y: ep[1] - 5, width: 10, height: 10, fill: '#fff', stroke: BOM, 'stroke-width': 2 }));
      if (!area.m) {
        const w = textWidth(j.title, 12.5) + 12;
        const p = besideLeg(ls[0].ps, 0.5, 1, 6, w, 20);
        g.append(s('g', { class: 'sch-jtag', 'data-journey': j.id, 'data-w': fmt(w), role: 'button', tabindex: 0, 'aria-label': `${j.title} 여정 열기`, transform: `translate(${fmt(p.x)} ${fmt(p.y)})` }, [
          s('rect', { x: 0, y: -10, width: w, height: 20, fill: '#fff', stroke: BOM }),
          s('text', { x: 6, y: 4.5, 'font-size': 12.5, 'font-weight': 700, fill: '#111' }, [t(j.title)]),
        ]));
      }
    }
    return g;
  }

  /** Screen rects (svg coordinates) of the HTML overlays drawn over the plate. */
  function overlayBoxes() {
    const sb = svg.getBoundingClientRect();
    const out = [];
    for (const n of [heading, exitBtn, zoomBox, caption, legend, inset, ...banners.children]) {
      if (n.hidden || !n.isConnected) continue;
      const r = n.getBoundingClientRect();
      if (r.width && r.height) out.push({ l: r.left - sb.left - 4, t: r.top - sb.top - 4, r: r.right - sb.left + 4, b: r.bottom - sb.top + 4 });
    }
    return out;
  }

  /**
   * Journey titles on the overview: each goes to the first spot beside one of its legs that
   * overlaps no other title, region lettering, visible label, route line or overlay panel.
   */
  const TITLE_MIN_PLATE = 400;
  function placeTitles() {
    const tags = [...svg.querySelectorAll('.sch-jtag')];
    if (!tags.length) return;
    // a plate this small (a tablet at the overview) has no room for titles beside the trails without
    // covering the places: they come back with a closer zoom (review M-3, finding 11)
    if (area.R - area.L < TITLE_MIN_PLATE) { for (const t of tags) t.setAttribute('display', 'none'); return; }
    const sb = svg.getBoundingClientRect();
    const boxes = [...overlayBoxes()];
    for (const n of svg.querySelectorAll('.sch-reg, .sch-lbl, .sch-sea, .sch-nodes text, .sch-arrival text, .sch-river text')) {
      if (n.closest('[display="none"]')) continue;
      const r = n.getBoundingClientRect();
      if (r.width && r.height) boxes.push({ l: r.left - sb.left - 2, t: r.top - sb.top - 2, r: r.right - sb.left + 2, b: r.bottom - sb.top + 2 });
    }
    // route lines, sampled into small squares
    const lines = [];
    for (const ls of allLegs.values()) for (const l of ls) {
      const n = Math.max(2, Math.ceil(planarLength(l.ps) / 6));
      for (let k = 0; k <= n; k++) { const p = planarPointAt(l.ps, k / n); lines.push({ l: p.x - 3, t: p.y - 3, r: p.x + 3, b: p.y + 3 }); }
    }
    const ov = (a, o) => Math.max(0, Math.min(a.r, o.r) - Math.max(a.l, o.l)) * Math.max(0, Math.min(a.b, o.b) - Math.max(a.t, o.t));
    const placed = [];
    const FS = [0.5, 0.35, 0.65, 0.22, 0.78, 0.1, 0.9];
    for (const tag of tags) {
      const ls = allLegs.get(tag.dataset.journey) || [];
      const w = Number(tag.dataset.w), h = 20;
      let best = null;
      search: for (const gap of [6, 16, 30]) for (const f of FS) for (const l of ls) for (const side of [1, -1]) {
        const p = besideLeg(l.ps, f, side, gap, w, h);
        const b = { l: p.x - 2, t: p.y - h / 2 - 2, r: p.x + w + 2, b: p.y + h / 2 + 2 };
        // inside the free area: not under the index, the card or the ruler
        const inside = b.l >= area.pad.left + 4 && b.r <= area.W - area.pad.right - 4 && b.t >= area.pad.top + 4 && b.b <= area.H - area.pad.bottom - 4;
        let cost = inside ? 0 : 1e7;
        let hard = 0; // over another title, a name or a panel (not just a route line)
        for (const o of placed) { const a = ov(b, o); cost += a * 50; hard += a; }
        for (const o of boxes) { const a = ov(b, o); cost += a * 10; hard += a; }
        for (const o of lines) cost += ov(b, o);
        if (!best || cost < best.cost) best = { cost, p, b, hard, inside };
        if (cost === 0) break search;
      }
      if (!best) continue;
      // no clear spot on a small plate (a tablet): the title waits for a closer zoom rather than cover
      // place names or another title (UI audit, finding 11); the journey stays in the list and the trail
      if (!best.inside || best.hard > 0.01 * w * h) { tag.setAttribute('display', 'none'); continue; }
      tag.removeAttribute('display');
      placed.push(best.b);
      tag.setAttribute('transform', `translate(${fmt(best.p.x)} ${fmt(best.p.y)})`);
    }
  }


  // ---------- full render ----------
  function context() {
    const st = store.get();
    const focus = st.selectedPlaceId && nodeById.has(st.selectedPlaceId) && !(journey && playerOpen) ? st.selectedPlaceId : null;
    const journeyShown = !!journey;
    const stopSteps = new Map();
    if (journey) journey.stops.forEach((x, i) => { if (!stopSteps.has(x.placeId)) stopSteps.set(x.placeId, []); stopSteps.get(x.placeId).push(i); });
    const focusRel = new Set(focus && !journeyShown ? relationsOf(sch, focus).map(r => r.other) : []);
    const quiet = journeyShown || (st.view === 'journeys' && !focus);
    const { unmapped } = visiblePlaces(index, ds, mapFilterState(st));
    const visible = new Set(unmapped.map(p => p.id));
    const dim = (id) => {
      if (journeyShown) return !stopSteps.has(id);
      if (focus) return id !== focus && !focusRel.has(id);
      if (st.view === 'journeys') return true;
      return !visible.has(id);
    };
    return { focus: journeyShown ? null : focus, focusRel, journeyShown, stopSteps, quiet, dim, playerOpen, step };
  }

  function render() {
    if (!root.isConnected || document.documentElement.dataset.surface !== 'schematic') return;
    area = computeArea();
    const A = area;
    if (A.W < 10 || A.H < 10) return;
    svg.setAttribute('width', A.W);
    svg.setAttribute('height', A.H);
    svg.setAttribute('viewBox', `0 0 ${A.W} ${A.H}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const ctx = context();
    const st = store.get();
    layers.base = drawBase();
    layers.river = drawRiver(ctx.quiet, ctx.dim('river-sidon') && !ctx.focus, ctx.focus);
    layers.rel = ctx.focus ? drawRelations(ctx.focus) : null;
    layers.all = !journey && !arrival && !st.bridge && st.view === 'journeys' && !ctx.focus ? drawAllJourneys() : null;
    layers.journey = journey ? drawJourney(1) : null;
    layers.arrival = drawArrival(ctx);
    layers.nodes = drawNodes(ctx);
    layers.landing = drawLanding();
    layers.ship = s('g', { class: 'sch-ship' });
    svg.replaceChildren(...[layers.base, layers.river, layers.rel, layers.all, layers.journey, layers.arrival, layers.nodes, layers.landing, layers.ship].filter(Boolean));
    // nodes above the journey trail, but journey badges above nodes' labels
    if (layers.journey) {
      const badges = [...layers.journey.querySelectorAll('.sch-badge')];
      for (const b of badges) svg.append(b);
    }
    placeOverlays(ctx);
    settleLabels();
    if (layers.rel) settleMarkers();
    if (layers.journey) placeTags();
    if (layers.all) placeTitles();
    // A running leg animation keeps going: its next frame redraws the (new) journey layer.
    if (arrival) drawShip(arrival.t >= 1 ? 1 : 0.5 - Math.cos(Math.PI * arrival.t) / 2);
  }

  /**
   * Move each duration tag (and the "해석에 따라 다름" note) to the first spot beside its leg that
   * overlaps no place label, stop badge or earlier tag; remembered for the animation frames.
   */
  function placeTags() {
    const L = legScreen();
    const box = (r, pad = 2) => ({ l: r.x - pad, t: r.y - pad, r: r.x + r.width + pad, b: r.y + r.height + pad });
    const svgBox = svg.getBoundingClientRect();
    const rel = (r) => ({ x: r.left - svgBox.left, y: r.top - svgBox.top, width: r.width, height: r.height });
    const obstacles = [];
    for (const n of svg.querySelectorAll('.sch-nodes text, .sch-badge, .sch-reg, .sch-sea')) { // seas too (Task 47 review m-2)
      const r = n.getBoundingClientRect();
      // a sea name is lettered down the plate's edge, where a tag has room to step aside: it costs more
      if (r.width && r.height) obstacles.push({ ...box(rel(r)), k: n.classList.contains('sch-sea') ? TAG_SEA_K : 1 });
    }
    obstacles.push(...overlayBoxes());
    const hits = (b) => obstacles.reduce((sum, o) => sum + (o.k || 1) * Math.max(0, Math.min(b.r, o.r) - Math.max(b.l, o.l)) * Math.max(0, Math.min(b.b, o.b) - Math.max(b.t, o.t)), 0);
    const items = [...svg.querySelectorAll('.sch-dur'), ...svg.querySelectorAll('.sch-dnote')];
    tagPos = new Map();
    for (const it of items) {
      const leg = L.find(l => l.index === Number(it.dataset.leg));
      if (!leg) continue;
      const isNote = it.classList.contains('sch-dnote');
      const w = Number(it.dataset.w), h = isNote ? 16 : 20;
      let best = null;
      // beside the leg first; on a small plate with no clear spot there, slid sideways along it
      tries: for (const dx of TAG_SLIDE) for (const tr of TAG_TRIES) {
        const p0 = besideLeg(leg.ps, tr.f, tr.side, tr.gap, w, h), p = { x: p0.x + dx, y: p0.y };
        const b = { l: p.x, t: p.y - h / 2, r: p.x + w, b: p.y + h / 2 };
        // inside the free area: not under the index, the card or the ruler
        const inside = b.l >= area.pad.left + 4 && b.r <= area.W - area.pad.right - 4 && b.t >= area.pad.top + 4 && b.b <= area.H - area.pad.bottom - 4;
        const cost = hits(b) + (inside ? 0 : 1e6) + Math.abs(dx) * 0.5;
        if (!best || cost < best.cost) best = { cost, p, b };
        if (cost === 0) break tries;
      }
      tagPos.set(isNote ? 'note' : leg.index, best.p);
      obstacles.push(best.b);
      if (isNote) { it.setAttribute('x', fmt(best.p.x + 2)); it.setAttribute('y', fmt(best.p.y + 4)); }
      else it.setAttribute('transform', `translate(${fmt(best.p.x)} ${fmt(best.p.y)})`);
    }
  }

  /**
   * Place names, most important first (stops and the selected place, then plain cities, other places,
   * lands, places whose location is estimated, waypoints): each keeps its own side unless it lands on
   * plate lettering, another place's symbol, an overlay or an earlier name; then the cheapest of
   * right / left / below / above wins. A name still crowded drops its "위치 추정" note, and a low one
   * (estimated or a waypoint, with a symbol of its own) still crowded below LABEL_QUIET_K waits for a closer zoom.
   */
  const LABEL_SIDES = ['r', 'l', 'b', 't'];
  const FOCUS_SIDES = [...LABEL_SIDES, 'bl', 'br', 'tl', 'tr'];
  const FOCUS_NUDGE = [0, -6, 6, -12, 12]; // px up or down a side may shift for the chosen place's name
  const LABEL_SIDE_COST = 40; // px² of overlap a name would rather take than leave its own side
  const LABEL_QUIET_K = 1.6;
  function settleLabels() {
    const lbls = [...svg.querySelectorAll('.sch-nodes text[data-lbl]')];
    if (!lbls.length) return;
    const sb = svg.getBoundingClientRect();
    const rel = (r, p = 0) => ({ l: r.left - sb.left - p, t: r.top - sb.top - p, r: r.right - sb.left + p, b: r.bottom - sb.top + p });
    const mine = new Set(lbls);
    const fixed = [...overlayBoxes()];
    const seas = []; // sea names (lettered down the plate's sides): a name keeps a clear gap from them
    for (const n of svg.querySelectorAll('text')) {
      if (mine.has(n)) continue;
      const r = n.getBoundingClientRect();
      if (r.width && r.height) (n.classList.contains('sch-sea') ? seas : fixed).push(rel(r, n.classList.contains('sch-sea') ? 5 : 1));
    }
    // numbered relation markers of the chosen place (their digits alone are smaller than the square)
    for (const m of svg.querySelectorAll('.sch-rel rect')) { const r = m.getBoundingClientRect(); if (r.width) fixed.push(rel(r, 2)); }
    const glyphs = []; // place symbols, each owned by its node
    for (const g of svg.querySelectorAll('.sch-nodes .sch-node')) {
      for (const c of g.children) {
        if (c.tagName === 'text' || c.classList.contains('sch-hit')) continue;
        const r = c.getBoundingClientRect();
        if (r.width && r.height) glyphs.push({ ...rel(r), g });
      }
    }
    const ov = (a, o) => Math.max(0, Math.min(a.r, o.r) - Math.max(a.l, o.l)) * Math.max(0, Math.min(a.b, o.b) - Math.max(a.t, o.t));
    const items = lbls.map((el, i) => {
      const [cx, cy, off, land, side, pri, base, focus] = el.dataset.lbl.split(' ');
      return { el, i, cx: +cx, cy: +cy, off: +off, land: land === '1', side, pri: +pri, base: +base, focus: focus === '1' };
    }).sort((a, b) => b.pri - a.pri || a.i - b.i);
    const placed = [];
    for (const it of items) {
      const { el } = it;
      const g = el.parentNode;
      const bb = el.getBBox();
      if (!bb.width) continue;
      const top = bb.y - Number(el.getAttribute('y')); // baseline to the top of the box
      const est = el.querySelector('.sch-est');
      const at = (side) => {
        const { cx, cy, off } = it;
        if (side === 'b') return { x: cx, y: cy + off + 8, a: 'middle' };
        if (side === 't') return { x: cx, y: cy - off - 8, a: 'middle' };
        // corners (the chosen place only): below or above, beside the dot
        if (side.length === 2) return { x: side[1] === 'l' ? cx - off * 0.6 : cx + off * 0.6, y: side[0] === 'b' ? cy + off + 4 : cy - off - 4, a: side[1] === 'l' ? 'end' : 'start' };
        const dx = it.land ? 0 : off; // land names are lettered at the point
        return side === 'l' ? { x: cx - dx, y: cy, a: 'end' } : { x: cx + dx, y: cy, a: 'start' };
      };
      const boxAt = (p, w) => {
        const l = p.x - (p.a === 'end' ? w : p.a === 'middle' ? w / 2 : 0), t0 = p.y + it.base + top;
        return { l, t: t0, r: l + w, b: t0 + bb.height };
      };
      const crowd = (b) => {
        let c = 0;
        for (const o of placed) c += ov(b, o) * 3;
        // the chosen place's name has the most sides to try: it keeps off all plate lettering
        for (const o of fixed) c += ov(b, o) * (it.focus ? 20 : 2);
        for (const o of seas) c += ov(b, o) * 20;
        for (const o of glyphs) if (o.g !== g) c += ov(b, o) * 2;
        const out = Math.max(0, 4 - b.l) + Math.max(0, b.r - (area.W - 4)) + Math.max(0, 4 - b.t) + Math.max(0, b.b - (area.H - 4));
        return c + out * bb.height * 4;
      };
      const pick = (w) => {
        let best = null;
        outer: for (const side of [it.side, ...(it.focus ? FOCUS_SIDES : LABEL_SIDES).filter(x => x !== it.side)]) {
          for (const dy of it.focus ? FOCUS_NUDGE : [0]) {
            const p0 = at(side), p = { ...p0, y: p0.y + dy }, b = boxAt(p, w), c = crowd(b);
            const cost = c + (side === it.side ? 0 : LABEL_SIDE_COST) + Math.abs(dy);
            if (!best || cost < best.cost) best = { cost, c, p, b };
            if (c === 0) break outer;
          }
        }
        return best;
      };
      let best = pick(bb.width);
      if (best.c > 0 && est) {
        const lean = pick(bb.width - est.getComputedTextLength() - 5);
        if (lean.cost < best.cost) { est.remove(); best = lean; }
      }
      const area0 = (best.b.r - best.b.l) * (best.b.b - best.b.t);
      // phones: the overview has no room for two names in one place — any name still crowded there (not a
      // stop or the chosen place) waits for a closer zoom too (UI audit, finding 10)
      const quiet = (it.pri <= 1 && !it.land) || (area.c && it.pri <= 4);
      if (quiet && area.k < LABEL_QUIET_K && best.c > (area.c ? 0.04 : 0.3) * area0) { el.setAttribute('display', 'none'); continue; }
      el.setAttribute('x', fmt(best.p.x));
      el.setAttribute('y', fmt(best.p.y + it.base));
      el.setAttribute('text-anchor', best.p.a);
      placed.push(best.b);
    }
  }

  /**
   * Numbered relation markers on a small plate: one lying on the chosen place's name, on its crosshair or
   * on another marker slides along its line to a clear spot, or steps aside (final review M7: on a phone
   * the markers sat close round the place, over its name and over each other).
   */
  function settleMarkers() {
    const name = svg.querySelector('.sch-node.is-focus text');
    const sb = svg.getBoundingClientRect();
    const nb = name && name.getAttribute('display') !== 'none' ? name.getBoundingClientRect() : null;
    const lab = nb ? { l: nb.left - sb.left - 3, t: nb.top - sb.top - 3, r: nb.right - sb.left + 3, b: nb.bottom - sb.top + 3 } : null;
    const box = (x, y) => ({ l: x - 11, t: y - 11, r: x + 11, b: y + 11 });
    const meets = (a, b) => !!b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    const ms = [...layers.rel.querySelectorAll('g[transform]')].map(g => {
      const m = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(g.getAttribute('transform'));
      return { g, x: +m[1], y: +m[2], line: g.dataset.line ? g.dataset.line.split(' ').map(Number) : null };
    });
    const withLine = ms.find(m => m.line);
    const centre = withLine ? [withLine.line[0], withLine.line[1]] : null;
    const RING = 22; // the crosshair (r 13, ticks to 19) and a marker's half width
    const settled = [];
    const bad = (x, y) => meets(box(x, y), lab) || (centre && Math.hypot(centre[0] - x, centre[1] - y) < RING + 4)
      || settled.some(o => Math.hypot(o.x - x, o.y - y) < 23);
    // other lettering on the plate (region names, the strip, seas): kept clear when there is a spot for it
    const texts = [...svg.querySelectorAll('text')].filter(t => !layers.rel.contains(t) && t.getAttribute('display') !== 'none')
      .map(t => t.getBoundingClientRect()).filter(r => r.width && r.height)
      .map(r => ({ l: r.left - sb.left, t: r.top - sb.top, r: r.right - sb.left, b: r.bottom - sb.top }));
    const onText = (x, y) => texts.some(t => meets(box(x, y), t));
    const textOver = (x, y) => { const b = box(x, y); return texts.reduce((a, t) => a + Math.max(0, Math.min(b.r, t.r) - Math.max(b.l, t.l)) * Math.max(0, Math.min(b.b, t.b) - Math.max(b.t, t.t)), 0); };
    const inside = ([x, y]) => x > 12 && y > 12 && x < area.W - 12 && y < area.H - 12;
    for (const m of ms) {
      if (bad(m.x, m.y) || onText(m.x, m.y)) {
        const aside = [24, 36, 48, 60, 72].flatMap(r => Array.from({ length: 16 }, (_, i) => [m.x + r * Math.cos(i * Math.PI / 8), m.y + r * Math.sin(i * Math.PI / 8)]));
        const along = m.line ? [0.7, 0.8, 0.9, 0.5, 0.4, 0.95, 0.3, 0.2].map(f => [m.line[0] + (m.line[2] - m.line[0]) * f, m.line[1] + (m.line[3] - m.line[1]) * f]) : [];
        const spots = [[m.x, m.y], ...along, ...aside].filter(inside);
        // no spot clear of all lettering (a tablet with the card open, Task 47 re-review m-2): the one that
        // covers the least of it
        const spot = spots.find(([x, y]) => !bad(x, y) && !onText(x, y))
          || spots.filter(([x, y]) => !bad(x, y)).map(p => [p, textOver(...p)]).sort((a, b) => a[1] - b[1])[0]?.[0];
        if (spot) { [m.x, m.y] = spot; m.g.setAttribute('transform', `translate(${fmt(m.x)} ${fmt(m.y)})`); }
      }
      settled.push(m);
    }
  }

  // Boxes (px, relative to the schematic root) of rendered nodes.
  function boxOf(node) {
    const r = node.getBoundingClientRect(), o = root.getBoundingClientRect();
    return { l: r.left - o.left, t: r.top - o.top, r: r.right - o.left, b: r.bottom - o.top };
  }
  const hits = (a, b, gap = 4) => a.l < b.r + gap && b.l < a.r + gap && a.t < b.b + gap && b.t < a.b + gap;

  /** Moves the landing label down past any plate lettering it lands on (e.g. the region name on phones). */
  function settleLanding() {
    const lbls = layers.landing ? [...layers.landing.querySelectorAll('.sch-landing__lbl')] : [];
    if (!lbls.length) return;
    const others = [...svg.querySelectorAll('text')].filter(n => !layers.landing.contains(n)).map(boxOf);
    for (let k = 0; k < 4; k++) {
      const mine = lbls.map(boxOf);
      const clash = others.filter(o => mine.some(m => hits(m, o, 2)));
      if (!clash.length) return;
      const dy = Math.max(...clash.map(o => o.b)) - Math.min(...mine.map(m => m.t)) + 4;
      for (const n of lbls) n.setAttribute('y', String(+n.getAttribute('y') + dy));
    }
  }

  function placeOrigin() {
    const a = arrival && arrival.a;
    const place = a && index.placeById.get(a.origin);
    originBtn.hidden = !place;
    if (!place) return;
    originBtn.dataset.place = place.id;
    // (the visible text is the accessible name: no aria-label that would differ from it)
    originBtn.textContent = `← 세계 지도의 ${place.nameKo}에서`;
    originBtn.title = `세계 지도로 돌아가 ${place.nameKo} 보기`;
    const A = area;
    const w = originBtn.offsetWidth, h = originBtn.offsetHeight;
    if (A.m) {
      // phones: a row of its own under the banners (computeArea leaves room for it)
      const r = banners.getBoundingClientRect();
      const y = r.bottom - root.getBoundingClientRect().top + 8;
      Object.assign(originBtn.style, { left: '10px', top: `${Math.round(y)}px` });
      return;
    }
    // Never over the landfall's own words: the chip goes beside the label and hint, else below them.
    const words = [...svg.querySelectorAll(a.area ? '.sch-landing__lbl' : '.sch-arrival text')].map(boxOf);
    const keepOff = [...svg.querySelectorAll('.sch-landing__lbl, .sch-arrival text')].map(boxOf).concat([...banners.children, heading].map(boxOf));
    const minY = Math.max(8, banners.childElementCount ? boxOf(banners).b + 8 : 0);
    const maxY = A.H - A.pad.bottom - h - 8;
    const fits = (x, y) => x >= 8 && x + w <= A.W - 8 && y >= minY && y <= maxY
      && !keepOff.some(b => hits({ l: x, t: y, r: x + w, b: y + h }, b));
    const cands = [];
    if (a.area && words.length) {
      const l = Math.min(...words.map(b => b.l)), r = Math.max(...words.map(b => b.r));
      const t0 = Math.min(...words.map(b => b.t)), b0 = Math.max(...words.map(b => b.b));
      const mid = (t0 + b0) / 2 - h / 2;
      cands.push([r + 12, mid], [(l + r) / 2 - w / 2, b0 + 10], [l - w - 12, mid]);
    } else if (!a.area) {
      // on the open sea west of the plate, just above where the ship comes in
      cands.push([Math.max(A.pad.left + 8, A.L - w - 6), Y(a.y) - h - 16], [Math.max(A.pad.left + 8, A.L - w - 6), Y(a.y) + 24]);
    }
    cands.push([A.W - w - 12, minY]); // last resort: the top-right corner of the plate area
    const [x, y] = cands.find(([x, y]) => fits(x, y)) || cands.at(-1);
    Object.assign(originBtn.style, { left: `${Math.round(x)}px`, top: `${Math.round(Math.min(Math.max(minY, y), maxY))}px` });
  }

  function placeOverlays(ctx) {
    settleLanding();
    placeOrigin();
    const A = area;
    // With the card open the free area is too narrow for the side panels: they would cover the plate.
    const showSide = !A.m && !A.narrowSide && !ctx.journeyShown && !ctx.focus && document.documentElement.dataset.place !== 'true';
    legend.hidden = !showSide;
    inset.hidden = !(showSide && store.get().view !== 'journeys');
    Object.assign(legend.style, { right: `${A.pad.right + 16}px`, bottom: `${A.pad.bottom + 16}px` });
    Object.assign(inset.style, { right: `${A.pad.right + 16}px`, top: `${A.pad.top + 16 + zoomBox.offsetHeight + 12}px` });
    const exitW = exitBtn.offsetWidth + 8;
    zoomOut.disabled = A.k <= 1.001;
    zoomAll.disabled = A.k <= 1.001;
    zoomIn.disabled = A.k >= 5.999;
    if (A.m) {
      Object.assign(exitBtn.style, { left: '10px', top: `${A.pad.top + 8}px` });
      Object.assign(caption.style, { left: '10px', right: '10px', bottom: `${A.pad.bottom + 8}px`, top: 'auto' });
      Object.assign(heading.style, { left: `${10 + exitW}px`, top: `${A.pad.top + 8}px` });
      zoomBox.classList.toggle('sch-zoom--row', !!A.zoomRow);
      Object.assign(zoomBox.style, { right: '10px', left: 'auto', top: 'auto', bottom: `${A.pad.bottom + 8 + caption.offsetHeight + 10}px` });
      // leave the north arrow ("본문 기준 북", top right) clear
      Object.assign(banners.style, { left: '10px', right: '78px', top: `${A.pad.top + 60}px`, maxWidth: '' });
    } else {
      Object.assign(exitBtn.style, { left: `${A.pad.left + 16}px`, top: `${A.pad.top + 16}px` });
      Object.assign(caption.style, { left: `${A.pad.left + 16}px`, right: 'auto', bottom: `${A.pad.bottom + 16}px`, top: 'auto' });
      Object.assign(heading.style, { left: `${A.pad.left + 16 + exitW}px`, top: `${A.pad.top + 16}px` });
      zoomBox.classList.remove('sch-zoom--row');
      Object.assign(zoomBox.style, { right: `${A.pad.right + 16}px`, left: 'auto', bottom: 'auto', top: `${A.pad.top + 16}px` });
      // the banners end short of the zoom box (finding 8: on a tablet they ran under + / − / 전체)
      const room = A.W - (A.pad.left + 16) - (A.pad.right + 16 + zoomBox.offsetWidth + 12);
      Object.assign(banners.style, { left: `${A.pad.left + 16}px`, right: 'auto', top: `${A.pad.top + 60}px`, maxWidth: `${Math.max(240, Math.min(520, room))}px` });
    }
    // In narrow free areas (card open) the legend would cover the caption: lift it above.
    if (!legend.hidden) {
      const c = caption.getBoundingClientRect();
      const l = legend.getBoundingClientRect();
      if (c.width && l.width && l.left < c.right + 8 && l.bottom > c.top - 8) {
        legend.style.bottom = `${A.pad.bottom + 16 + c.height + 10}px`;
      }
    }
  }

  function buildLegend() {
    const sv = (w, h, kids, vb) => s('svg', { width: w, height: h, viewBox: vb || `0 0 ${w} ${h}`, 'aria-hidden': 'true' }, kids);
    const row = (icon, label) => [icon, el('span', { text: label })];
    legend.replaceChildren(
      el('b', { text: '범례' }),
      ...row(sv(26, 16, [s('path', { d: 'M-8 6 V-2 h2.5 v-2 h2 v2 h2 v-6 h3 v6 h2 v-2 h2 v2 h2.5 V6 Z', fill: BOM, stroke: '#111', 'stroke-width': 1.3 }), s('rect', { x: -1.5, y: 1.5, width: 3, height: 4.5, fill: '#fff' })], '-13 -8 26 16'), '성 (본문이 ‘성’이라 부르는 곳)'),
      ...row(sv(26, 14, [s('text', { x: 0, y: 11, 'font-size': 11, 'font-weight': 700, 'letter-spacing': 2, fill: '#444' }, [t('땅')])]), '땅 (자간을 벌린 이름)'),
      ...row(sv(26, 16, [s('path', { d: 'M-11 5 Q-4 -9 0 -8 Q5 -8 11 5 Z', fill: '#E1DFD8', stroke: '#555', 'stroke-width': 1.2 })], '-13 -9 26 16'), '언덕·산'),
      ...row(sv(26, 14, [s('ellipse', { cx: 13, cy: 7, rx: 10, ry: 4.8, fill: '#DCE6EC', stroke: SEA, 'stroke-width': 1.3 })]), '물'),
      ...row(sv(26, 10, [s('path', { d: 'M1 5h24', stroke: BOM, 'stroke-width': 3.4, 'stroke-linecap': 'round', 'stroke-dasharray': '0.1 7' })]), '여정 경로 (걸어서)'),
      ...row(sv(26, 8, [s('path', { d: 'M0 4h26', stroke: BOM, 'stroke-width': 2, 'stroke-dasharray': '5 4' })]), '해석에 따라 다름 · 위치 추정'),
      ...row(sv(26, 14, [s('rect', { x: 1, y: 2, width: 24, height: 10, fill: 'url(#sch-stp)', stroke: '#777', 'stroke-dasharray': '1 2' })]), '광야'),
      ...row(sv(26, 14, [s('path', { d: 'M4 12 L13 3 L22 12', fill: 'none', stroke: '#555', 'stroke-width': 1.2 })]), '높은 땅 (‘올라가다’)'),
    );
    const ref = (r) => el('a', { class: 'sch-ref', href: refUrl(r), target: '_blank', rel: 'noopener', text: r });
    inset.replaceChildren(
      el('div', { class: 'sch-inset__h' }, [el('b', { text: '높낮이' }), el('span', { text: '본문의 ‘올라가다·내려가다’' })]),
      sv(246, 104, [
        s('path', { d: 'M10 84 H96 L150 34 H236', fill: 'none', stroke: '#111', 'stroke-width': 1.5 }),
        s('path', { d: 'M150 34 V96 M96 84 V96', stroke: '#DADAD6' }),
        s('text', { x: 12, y: 76, 'font-size': 13, 'font-weight': 800 }, [t('제이라헤믈라')]),
        s('text', { x: 236, y: 26, 'font-size': 13, 'font-weight': 800, 'text-anchor': 'end' }, [t('니파이 땅')]),
        s('path', { d: 'M108 68 L138 40', stroke: BOM, 'stroke-width': 2 }), s('path', { d: 'M130 40 L138 40 L138 48', fill: 'none', stroke: BOM, 'stroke-width': 2 }),
        s('text', { x: 112, y: 50, 'font-size': 12, 'font-weight': 700, fill: BOM, 'text-anchor': 'end' }, [t('올라감')]),
        s('text', { x: 158, y: 62, 'font-size': 12, 'font-weight': 700, fill: '#5E5E5E' }, [t('내려옴')]),
        s('path', { d: 'M152 52 L128 76', stroke: '#5E5E5E', 'stroke-width': 1.5 }), s('path', { d: 'M128 68 L128 76 L136 76', fill: 'none', stroke: '#5E5E5E', 'stroke-width': 1.5 }),
      ]),
      el('div', { class: 'sch-inset__src' }, [
        el('span', { text: '올라감 ' }), ref('옴 1:27–28'), t(' '), ref('모사 7:1–4'), t(' '), ref('앨 17:8'), el('br'),
        el('span', { text: '내려옴 ' }), ref('옴 1:13'), t(' '), ref('모사 7:6'), el('span', { text: ' · 높이 차는 상대적' }),
      ]),
    );
  }

  // ---------- interaction ----------
  function activate(target) {
    const b = target.closest('.sch-badge');
    if (b && journey) {
      const i = Number(b.dataset.step);
      const steps = journey.stops.map((x, k) => (x.placeId === journey.stops[i].placeId ? k : -1)).filter(k => k >= 0);
      stopClick(steps.includes(i) ? [i] : steps);
      return true;
    }
    const jt = target.closest('.sch-jtag');
    if (jt) { store.set({ selectedJourneyId: jt.dataset.journey, step: 0, player: false }); return true; }
    const nd = target.closest('.sch-node');
    if (nd) {
      const id = nd.dataset.place;
      const st = store.get();
      store.set({ selectedPlaceId: id, player: false, ...(st.selectedJourneyId ? {} : { view: 'places' }) });
      return true;
    }
    return false;
  }
  svg.addEventListener('click', (e) => {
    if (dragged) { dragged = false; e.stopPropagation(); return; } // the end of a pan is not a click
    activate(e.target);
  });

  // ---------- zoom / pan ----------
  const html = document.documentElement;
  function setView(v) {
    view = v;
    render();
  }
  /** Eases to `target` (reduced motion: jumps). */
  function animateView(target, ms = 420) {
    cancelAnimationFrame(viewRaf);
    viewRaf = 0;
    if (!area) { view = { ...target }; return; }
    const from = { ...view };
    viewTo = clampView(target, area.base, area.free);
    if (reducedMotion() || ms <= 0) { setView(viewTo); return; }
    const t0 = performance.now();
    const tick = (now) => {
      const u = Math.min(1, (now - t0) / ms);
      setView(lerpView(from, viewTo, 1 - Math.pow(1 - u, 3)));
      viewRaf = u < 1 ? requestAnimationFrame(tick) : 0;
    };
    viewRaf = requestAnimationFrame(tick);
  }
  const freeCentre = () => [(area.free.L + area.free.R) / 2, (area.free.T + area.free.B) / 2];
  function zoomStep(f, at) {
    if (!area) return;
    autoFit = false;
    animateView(zoomAbout(view, f, at || freeCentre()), 260);
  }
  const local = (e) => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  // Zooming out past the fit folds back to the map (not with reduced motion: the button is the way out).
  let pull = 0;
  let pullTimer = 0;
  let wheelTrack = null;
  function showPinch(state, scale) {
    if (reducedMotion()) return;
    exitHint.hidden = state === 'none';
    exitHint.style.setProperty('--p', String(Math.min(1, Math.max(0, (1 - scale) / (1 - PINCH_EXIT)))));
  }
  function pullOut(f) {
    if (reducedMotion()) return;
    const r = exitPull(pull, view, f);
    pull = r.pull;
    exitHint.hidden = r.state === 'none';
    exitHint.style.setProperty('--p', String(Math.min(1, pull / 0.55)));
    clearTimeout(pullTimer);
    pullTimer = setTimeout(() => { pull = 0; exitHint.hidden = true; }, 700);
    if (r.state === 'exit') { pull = 0; exitHint.hidden = true; store.set({ surface: 'map' }); }
  }

  root.addEventListener('wheel', (e) => {
    if (html.dataset.surface !== 'schematic' || !area || e.target.closest('.sch-legend, .sch-inset, .sch-banners')) return;
    e.preventDefault();
    autoFit = false;
    // trackpad pinch arrives as ctrl+wheel with small deltas; a mouse wheel notch is ~100
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    const f = Math.exp(-dy * (e.ctrlKey ? 0.012 : 0.0022));
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5) { setView(clampView(panBy(view, -e.deltaX, 0), area.base, area.free)); return; }
    cancelAnimationFrame(viewRaf); viewRaf = 0;
    // only a wheel gesture that began at 1× pulls (momentum after zooming out does not)
    const wg = wheelGesture(wheelTrack, performance.now(), view.k);
    wheelTrack = wg.tracker;
    if (f < 1 && wg.counts) pullOut(f); else if (f >= 1) { pull = 0; exitHint.hidden = true; }
    if (html.dataset.surface !== 'schematic') return;
    setView(zoomAbout(view, f, local(e)));
  }, { passive: false });

  // pointers: one = pan (after a few px, so taps stay clicks), two = pinch about their midpoint
  const pts = new Map();
  let dragged = false;
  let gesture = null; // {x, y, d, view}
  let lastTap = null;
  const mid = () => { const [a, b] = [...pts.values()]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1])]; };
  svg.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || html.dataset.surface !== 'schematic') return;
    pts.set(e.pointerId, local(e));
    cancelAnimationFrame(viewRaf); viewRaf = 0;
    if (pts.size === 1) { const [x, y] = local(e); gesture = { x, y, view: { ...view }, moved: false, d: 0 }; dragged = false; }
    else if (pts.size === 2) { const [x, y, d] = mid(); gesture = { x, y, d, view: { ...view }, moved: true }; }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !gesture) return;
    pts.set(e.pointerId, local(e));
    if (pts.size >= 2) {
      const [x, y, d] = mid();
      const f = gesture.d ? d / gesture.d : 1;
      const z = zoomAbout(gesture.view, f, [gesture.x, gesture.y]);
      gesture.scale = f;
      showPinch(pinchExit(gesture.view.k, f), f);
      setView(clampView(panBy(z, x - gesture.x, y - gesture.y), area.base, area.free));
      dragged = true;
      autoFit = false;
      return;
    }
    const [x, y] = local(e);
    if (!gesture.moved && Math.hypot(x - gesture.x, y - gesture.y) < 5) return;
    if (!gesture.moved) { gesture.moved = true; svg.setPointerCapture(e.pointerId); }
    dragged = true;
    autoFit = false;
    setView(clampView(panBy(gesture.view, x - gesture.x, y - gesture.y), area.base, area.free));
  });
  const pointerEnd = (e) => {
    if (!pts.has(e.pointerId)) return;
    const wasTap = gesture && !gesture.moved && pts.size === 1;
    // a pinch begun at 1× and released well closed leaves the plate
    if (gesture && pts.size === 2 && gesture.d) {
      const out = pinchExit(gesture.view.k, gesture.scale ?? 1, true);
      exitHint.hidden = true;
      if (out === 'exit' && !reducedMotion()) { pts.clear(); gesture = null; store.set({ surface: 'map' }); return; }
    }
    pts.delete(e.pointerId);
    if (pts.size === 1) { const [p] = [...pts.values()]; gesture = { x: p[0], y: p[1], view: { ...view }, moved: true, d: 0 }; return; }
    if (pts.size === 0) gesture = null;
    // double-tap (touch) zooms in; mouse double-clicks come as dblclick
    if (wasTap && e.pointerType === 'touch') {
      const p = local(e);
      const now = performance.now();
      if (lastTap && now - lastTap.t < 320 && Math.hypot(p[0] - lastTap.p[0], p[1] - lastTap.p[1]) < 30) { lastTap = null; zoomStep(2, p); }
      else lastTap = { t: now, p };
    }
  };
  svg.addEventListener('pointerup', pointerEnd);
  svg.addEventListener('pointercancel', pointerEnd);
  svg.addEventListener('dblclick', (e) => { e.preventDefault(); zoomStep(2, local(e)); });
  // keys while the plate (or something on it) has focus
  root.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !area) return;
    if (e.target.closest('button, a, input')) return;
    const PAN = 80;
    const k = e.key;
    if (k === '+' || k === '=') zoomStep(1.6);
    else if (k === '-' || k === '_') zoomStep(1 / 1.6);
    else if (k.startsWith('Arrow') && view.k > 1.001) {
      const d = { ArrowLeft: [PAN, 0], ArrowRight: [-PAN, 0], ArrowUp: [0, PAN], ArrowDown: [0, -PAN] }[k];
      autoFit = false;
      animateView(panBy(view, d[0], d[1]), 160);
    } else return;
    e.preventDefault();
  });
  // The plate unfolds at 1× (Task 19): any zoom is dropped once it has folded away.
  new MutationObserver(() => {
    if (html.dataset.surface !== 'schematic') { cancelAnimationFrame(viewRaf); viewRaf = 0; view = { ...IDENTITY }; autoFit = false; pull = 0; exitHint.hidden = true; }
  }).observe(html, { attributes: true, attributeFilter: ['data-surface'] });

  /** Eases the view onto a grid box [x0, y0, x1, y1] (a played journey), once the plate is open. */
  function fitGrid(box, max) {
    if (!box || !area) return;
    if (html.classList.contains('surface-zoom-in')) { setTimeout(() => { if (journey && playerOpen && autoFit) fitGrid(journeyBox(), max); }, 200); return; }
    fitTarget = { box, max, key: areaKey(area.base, area.free) };
    animateView(gridFitView(box, max, area.base, area.free), 520);
  }
  /** Selecting a place off screen while zoomed: bring it to the middle of the free area. */
  let lastSel = store.get().selectedPlaceId;
  store.subscribe((st) => {
    if (st.selectedPlaceId === lastSel) return;
    lastSel = st.selectedPlaceId;
    const n = st.selectedPlaceId && nodeById.get(st.selectedPlaceId);
    if (!n || !area || view.k <= 1.001 || html.dataset.surface !== 'schematic') return;
    requestAnimationFrame(() => {
      if (!area) return;
      const [x, y] = nodeXY(n);
      const f = area.free;
      if (x > f.L + 30 && x < f.R - 30 && y > f.T + 30 && y < f.B - 30) return;
      const [cx, cy] = freeCentre();
      animateView(panBy(view, cx - x, cy - y));
    });
  });
  svg.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (activate(e.target)) { e.preventDefault(); e.stopPropagation(); }
  });

  // ---------- journey API (driven by the player) ----------
  function cancelAnim() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  let arrivalRaf = 0;
  let arrivalTimer = 0;
  function cancelArrivalAnim() { if (arrivalRaf) cancelAnimationFrame(arrivalRaf); arrivalRaf = 0; clearTimeout(arrivalTimer); }

  function swapJourneyLayer(tArr) {
    if (!area || !layers.journey) return;
    const fresh = drawJourney(tArr);
    // badges were lifted above the nodes; rebuild both parts in place
    for (const b of svg.querySelectorAll(':scope > .sch-badge')) b.remove();
    layers.journey.replaceWith(fresh);
    layers.journey = fresh;
    for (const b of [...fresh.querySelectorAll('.sch-badge')]) svg.append(b);
  }

  /** Duration of a leg animation: a little longer for long trails, never above 3.2 s. */
  const legMs = (px) => Math.min(3200, Math.round(1500 + 6 * Math.sqrt(px) * 10));

  const api = {
    root, heading,
    render,
    isSchematicId,
    showJourney(j) {
      cancelAnim();
      if (journey && journey !== j && playerOpen) { autoFit = true; fitTarget = null; requestAnimationFrame(() => fitGrid(journeyBox(), MAX_ZOOM)); }
      journey = j;
      legs = schematicLegs(j, sch);
      arrival = null;
      render();
    },
    clearJourney() {
      cancelAnim();
      journey = null;
      legs = [];
      if (autoFit) { autoFit = false; animateView(IDENTITY); }
      render();
    },
    /** Shows `stepN`; animates the arriving leg when asked. Returns the animation length in ms. */
    setStep(stepN, { player, animate }) {
      cancelAnim();
      step = stepN;
      const opened = !!player && !playerOpen;
      const closed = !player && playerOpen;
      playerOpen = !!player;
      // playing: ease onto the journey's part of the plate once; closing the player gives the plate back
      if (opened && journey) { autoFit = true; fitTarget = null; requestAnimationFrame(() => fitGrid(journeyBox(), MAX_ZOOM)); }
      if (closed && autoFit) { autoFit = false; animateView(IDENTITY); }
      if (document.documentElement.dataset.surface !== 'schematic' || !area) { render(); return 0; }
      render();
      const leg = legs.find(l => l.toIndex === stepN);
      if (!animate || !leg || !playerOpen || reducedMotion()) return 0;
      const ms = legMs(planarLength(leg.coords.map(P)));
      const t0 = performance.now();
      const tick = (now) => {
        const u = Math.min(1, (now - t0) / ms);
        swapJourneyLayer(0.5 - Math.cos(Math.PI * u) / 2);
        if (u < 1) raf = requestAnimationFrame(tick); else raf = 0;
      };
      swapJourneyLayer(0);
      raf = requestAnimationFrame(tick);
      return ms;
    },
    onStopClick(fn) { stopClick = fn; },
    /** Bridge landfall for `journeyId`: a ship sails in from the open sea to the dashed marker. */
    playArrival(journeyId) {
      cancelArrivalAnim();
      const a = (sch.arrivals || []).find(x => x.journeyId === journeyId);
      if (!a) return 0;
      arrival = { a, t: reducedMotion() ? 1 : 0 };
      render();
      if (arrival.t >= 1) return 0;
      if (a.area) {
        // the shaded land fades in (CSS); later renders draw it settled
        const ms = 1000;
        const mine = arrival;
        arrivalTimer = setTimeout(() => { if (arrival === mine) arrival.t = 1; }, ms);
        return ms;
      }
      const ms = 1800;
      const t0 = performance.now();
      const tick = (now) => {
        arrivalRaf = 0;
        if (!arrival) return;
        arrival.t = Math.min(1, (now - t0) / ms);
        drawShip(0.5 - Math.cos(Math.PI * arrival.t) / 2);
        if (arrival.t < 1) arrivalRaf = requestAnimationFrame(tick);
      };
      arrivalRaf = requestAnimationFrame(tick);
      return ms;
    },
    hasArrival: () => !!arrival,
    /** Ends the landfall: stops the sailing animation, removes the ship, restores the overview. */
    endArrival() {
      cancelArrivalAnim();
      if (!arrival) return;
      arrival = null;
      if (layers.ship) layers.ship.replaceChildren();
      render();
    },
    banners,
    exitButton: exitBtn,
  };

  /** Upright side-view vessel whose waterline sits on (x, y); mirrored when heading west. */
  function vessel(kind, x, y, face, color) {
    const v = VESSELS[kind];
    const k = area && area.m ? 0.85 : 1;
    const flip = face === 'L' ? ` translate(${v.w} 0) scale(-1 1)` : '';
    return s('g', { class: 'sch-vessel', transform: `translate(${fmt(x - (v.w * k) / 2)} ${fmt(y - 21 * k)}) scale(${k})${flip}` },
      vesselSvgParts(kind, color).map(p => s(p.tag, p.attrs)));
  }

  function drawShip(u) {
    const a = arrival && arrival.a;
    if (!a || a.x === undefined || !layers.ship || !area) return;
    const from = P(a.from), to = P([a.x, a.y]);
    const path = smoothPath([from, [from[0] + (to[0] - from[0]) * 0.55, from[1] + (to[1] - from[1]) * 0.35], to], 12);
    const ps = planarUpTo(path, Math.max(0.001, u));
    const end = planarPointAt(path, Math.min(u, 0.93));
    layers.ship.replaceChildren(
      s('path', { d: dOf(ps), fill: 'none', stroke: '#111', 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-dasharray': '0.1 6' }),
      vessel('ship', end.x, end.y, Math.cos((end.angle * Math.PI) / 180) < 0 ? 'L' : 'R', '#fff'),
    );
  }

  return api;
}
