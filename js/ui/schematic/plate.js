// The static plate: sea, land, relief, the wilderness strip, lettering and the river; the place
// nodes and their names; landfalls; the numbered relations of a chosen place; the legend and the
// 높낮이 inset.
import { relationsOf, refUrl, RELIEF } from '../../core/schematic.js';
import { smoothPath } from '../../core/path.js';
import { templePath } from '../../core/glyphs.js';
import { el } from '../dom.js';
import { s, t, tspan, fmt, dOf, closedCurve, plane, BOM, SEA, PLATE } from './svg.js';

/** Plate layers drawn from the view state `S` (schematic.js). */
export function createPlate(S) {
  const { sch, index, nodeById, featureById, pointArrivals } = S;
  const { X, Y, P, nodeXY } = plane(S);

  // ---------- the ground: seas, land, relief, coast ----------
  // As the world map (js/map/style.js): flat pale seas (the #schematic background) with two faint water lines along
  // the coast, white paper land under a light relief (scripts/build-relief.mjs: the text's ups and downs), a thin
  // blue-grey coast. The land northward has no drawn end (owner 2026-12-20): its coasts run on north and fade into
  // the sea, as the text names no north coast (scholars read Hel 3:8's sea north as figurative or literal: we draw
  // neither). Drawn once per layout at the 1× fit and only moved after (a pan or zoom sets its transform): redrawing
  // the relief and its mask on every frame made panning on a phone drop to ~30 fps (owner 2026-12-20).
  let ground = null; // {key, g}
  function placeGround() {
    const A = S.area;
    const b = A.base;
    const key = [b.L, b.T, b.R, b.B, A.c].join(' ');
    if (!ground || ground.key !== key) {
      const X0 = (x) => b.L + (x / 100) * (b.R - b.L);
      const Y0 = (y) => b.T + (y / 100) * (b.B - b.T);
      const landD = dOf(closedCurve(sch.shapes.land).map(([x, y]) => [X0(x), Y0(y)]), true);
      const nf = sch.shapes.northFade;
      const thin = { 'vector-effect': 'non-scaling-stroke', fill: 'none', 'stroke-linejoin': 'round' };
      const ring = (off, w, op) => [
        s('path', { d: landD, ...thin, stroke: PLATE.waterLine, 'stroke-width': off * 2 + w, 'stroke-opacity': op }),
        s('path', { d: landD, ...thin, stroke: PLATE.water, 'stroke-width': off * 2 - w }),
      ];
      const [rx0, ry0, rx1, ry1] = RELIEF.box;
      const sc = sch.shapes.southCoast;
      // the land southward is closed (Alma 22:32: nearly surrounded by water), but where and how its south coast runs
      // the text does not say: south of sc.from the coast is dashed and has no water lines (owner 2026-12-20)
      const span = { x: X0(-60), width: X0(160) - X0(-60) };
      const defs = s('defs', {}, [
        s('clipPath', { id: 'sch-groundclip' }, [s('path', { d: landD })]),
        s('clipPath', { id: 'sch-known' }, [s('rect', { ...span, y: Y0(-80), height: Y0(sc ? sc.from : 200) - Y0(-80) })]),
        s('clipPath', { id: 'sch-unknown' }, [s('rect', { ...span, y: Y0(sc ? sc.from : 200), height: Y0(220) - Y0(sc ? sc.from : 200) })]),
      ]);
      // the fade: the flat sea colour laid over the land's north end, clear at nf.from, whole at nf.to (a mask did the
      // same at many times the cost: the zoomed plate's whole mask buffer on every frame)
      if (nf) {
        defs.append(s('linearGradient', { id: 'sch-nfade-g', gradientUnits: 'userSpaceOnUse', x1: 0, y1: Y0(nf.to), x2: 0, y2: Y0(nf.from) }, [
          s('stop', { offset: 0, 'stop-color': PLATE.water, 'stop-opacity': 1 }), s('stop', { offset: 1, 'stop-color': PLATE.water, 'stop-opacity': 0 }),
        ]));
      }
      const top = Math.min(...sch.shapes.land.map(p => p[1])) - 6;
      const g = s('g', { class: 'sch-ground', 'aria-hidden': 'true' }, [defs,
        s('g', { 'clip-path': 'url(#sch-known)' }, [...ring(9, 0.6, 0.35), ...ring(4, 0.7, 0.6)]),
        s('path', { d: landD, fill: PLATE.land }),
        s('image', { href: RELIEF.file, x: X0(rx0), y: Y0(ry0), width: X0(rx1) - X0(rx0), height: Y0(ry1) - Y0(ry0), preserveAspectRatio: 'none', 'clip-path': 'url(#sch-groundclip)', opacity: 0.85 }),
        s('path', { d: landD, ...thin, stroke: PLATE.coast, 'stroke-width': 1, 'stroke-opacity': 0.9, 'clip-path': 'url(#sch-known)' }),
        s('path', { d: landD, ...thin, stroke: PLATE.coast, 'stroke-width': 1.2, 'stroke-opacity': 0.8, 'stroke-dasharray': '5 4', 'clip-path': 'url(#sch-unknown)' }),
        nf ? s('rect', { x: X0(-20), y: Y0(top), width: X0(120) - X0(-20), height: Y0(nf.from) - Y0(top), fill: 'url(#sch-nfade-g)' }) : null,
      ]);
      ground = { key, g };
    }
    // the view: X = k·X0 + tx (layout.js computeArea)
    const tx = A.L - A.k * b.L, ty = A.T - A.k * b.T;
    ground.g.setAttribute('transform', `translate(${fmt(tx)} ${fmt(ty)}) scale(${A.k})`);
    return ground.g;
  }

  // ---------- static plate ----------
  function drawBase() {
    const A = S.area;
    const g = s('g', { class: 'sch-base', 'aria-hidden': 'true' });
    const rfs = A.c ? 11 : 13;
    const landPts = closedCurve(sch.shapes.land).map(P);
    const landD = dOf(landPts, true);
    const defs = s('defs', {}, [
      s('pattern', { id: 'sch-stp', width: 7, height: 7, patternUnits: 'userSpaceOnUse' }, [
        s('circle', { cx: 1.5, cy: 1.5, r: 0.9, fill: '#86867E' }), s('circle', { cx: 5, cy: 4.8, r: 0.7, fill: '#86867E' }),
      ]),
      s('clipPath', { id: 'sch-landclip' }, [s('path', { d: landD })]),
    ]);
    const nf = sch.shapes.northFade;
    g.append(defs);
    // the two notes on what the text leaves open: with the full lettering, or once zoomed in (a small plate keeps them
    // off its edges, where the explainer and the heading sit; the legend's dashed line says it meanwhile)
    const notes = !A.lite || A.k >= 1.5;
    const sc = sch.shapes.southCoast;
    if (sc && sc.note && notes) {
      g.append(s('text', { x: X(50), y: Y(sc.from + 11), 'text-anchor': 'middle', 'font-size': A.c ? 11 : 12, fill: PLATE.coast, class: 'sch-lbl sch-scoast-note' }, [t(sc.note)]));
    }
    if (nf && nf.note && notes) {
      g.append(s('text', { x: X(50), y: Y((nf.from + nf.to) / 2), 'text-anchor': 'middle', 'font-size': 12, fill: PLATE.coast, class: 'sch-nfade-note' }, [t(nf.note)]));
    }
    // wilderness strip (앨 22:27)
    const st = sch.shapes.strip;
    const tp = smoothPath(st.top, 10).map(P);
    const bp = smoothPath(st.bottom, 10).map(P);
    g.append(s('g', { 'clip-path': 'url(#sch-landclip)' }, [
      s('path', { d: dOf([...tp, ...bp], true), fill: 'url(#sch-stp)' }),
      s('path', { d: dOf(tp), fill: 'none', stroke: '#777', 'stroke-dasharray': '1 3' }),
      s('path', { d: dOf(bp), fill: 'none', stroke: '#777', 'stroke-dasharray': '1 3' }),
    ]));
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
      } else if (lb.kind === 'neck' && !(A.c && S.journey)) {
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
    const A = S.area;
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
    const k = S.area.m ? 0.8 : 1;
    switch (n.kind) {
      case 'city': return s('g', { transform: `translate(${cx} ${cy}) scale(${k})`, opacity: op }, [
        s('path', { d: 'M-8 6 V-2 h2.5 v-2 h2 v2 h2 v-6 h3 v6 h2 v-2 h2 v2 h2.5 V6 Z', fill: n.disputed ? '#fff' : BOM, stroke: '#111', 'stroke-width': 1.3, 'stroke-dasharray': dash }),
        s('rect', { x: -1.5, y: 1.5, width: 3, height: 4.5, fill: '#fff' }),
      ]);
      case 'hill': return s('path', { transform: `translate(${cx} ${cy}) scale(${k})`, d: 'M-11 5 Q-4 -9 0 -8 Q5 -8 11 5 Z', fill: '#E1DFD8', stroke: '#555', 'stroke-width': 1.2, 'stroke-dasharray': dash, opacity: op });
      case 'water': return s('ellipse', { cx, cy, rx: 10 * k, ry: 4.8 * k, fill: PLATE.water, stroke: PLATE.coast, 'stroke-width': 1, 'stroke-dasharray': dash, opacity: op });
      case 'valley': return s('path', { transform: `translate(${cx} ${cy}) scale(${k})`, d: 'M-10 -4 Q-4 -3 0 4 Q4 -3 10 -4', fill: 'none', stroke: '#555', 'stroke-width': 1.4, 'stroke-dasharray': dash, opacity: op });
      // the atlas's own temple symbol (js/core/glyphs.js): a building with one spire, the door cut out
      case 'temple': return s('path', { transform: `translate(${cx} ${cy}) scale(${k * 1.15})`, d: templePath(), fill: BOM, 'fill-rule': 'evenodd', stroke: '#111', 'stroke-width': 1, 'stroke-linejoin': 'round', opacity: op });
      case 'spot': return s('circle', { cx, cy, r: 5, fill: '#fff', stroke: BOM, 'stroke-width': 1.8, 'stroke-dasharray': '3 2.4', opacity: op });
      case 'way': return s('path', { transform: `translate(${cx} ${cy})`, d: 'M-7 0 H7 M-7 -4 V4 M7 -4 V4', stroke: '#555', 'stroke-width': 1.4, 'stroke-dasharray': '2 1.5', opacity: op });
      default: return null;
    }
  }

  // ---------- place nodes ----------
  function drawNodes(ctx) {
    const A = S.area;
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
        class: `sch-node${isFocus ? ' is-focus' : ''}`, 'data-place': id, role: 'button', tabindex: isStop ? -1 : 0, 'data-refocus': `sch:${id}`,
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
      const landfallHere = !!S.arrival && S.arrival.a.placeId === id && S.arrival.a.x !== undefined; // the bridge labels it
      // the overview names only the major places until zoomed in (owner 2026-12-20: every name at once overlapped)
      const minor = ctx.overview && A.k < 2 && !ctx.major.has(id);
      const showLabel = !landfallHere && !minor && !(A.lite && ctx.focus && !isFocus) && !(dim && (A.lite || (ctx.quiet && A.k < 2)) && !isStop);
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
        const showRef = !A.lite && (!ctx.quiet || A.k >= 2.5) && !(ctx.overview && A.k < 2) && !ctx.focus && ['hill', 'water', 'temple'].includes(n.kind);
        const kids = [t(name)];
        if (n.alt && !A.lite) kids.push(tspan(`(${n.alt})`, { 'font-weight': 600, fill: '#555', dx: 4 }));
        if (n.disputed && !A.lite && !ctx.journeyShown && !(ctx.overview && A.k < 2)) kids.push(tspan('위치 추정', { class: 'sch-est', 'font-size': fs - 3, 'font-weight': 600, fill: '#5E5E5E', 'letter-spacing': 0, dx: 5 }));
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
    const A = S.area;
    const g = s('g', { class: 'sch-arrival' });
    for (const a of pointArrivals) {
      const [cx, cy] = P([a.x, a.y]);
      const big = !!S.arrival && S.arrival.a === a;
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
    const a = S.arrival && S.arrival.a;
    if (!a || !a.area) return null;
    const pts = closedCurve(a.area).map(P);
    const xs = pts.map(p => p[0]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    // label in the middle of the land, clear of the region lettering and the banners above
    const top = Y(LANDING_LABEL_Y) - 22;
    const g = s('g', { class: `sch-landing${S.arrival.t < 1 ? ' is-new' : ''}` });
    g.append(
      s('path', { d: dOf(pts, true), fill: BOM, 'fill-opacity': 0.13, stroke: BOM, 'stroke-width': 2, 'stroke-dasharray': '7 5', 'clip-path': 'url(#sch-landclip)' }),
      s('text', { x: cx, y: top + 22, 'text-anchor': 'middle', class: 'sch-lbl sch-landing__lbl', 'font-size': S.area.m ? 13 : 15, 'font-weight': 800, fill: '#135A25' }, [
        // phones: the banner above already gives the note and references
        t(a.label), ...(S.area.m ? [] : [tspan(` (${a.note}, ${a.refs.join('; ')})`, { 'font-weight': 600, fill: '#444', 'font-size': 12.5 })]),
      ]),
    );
    if (!S.area.m) g.append(s('text', { x: cx, y: top + 40, 'text-anchor': 'middle', class: 'sch-lbl sch-landing__lbl', 'font-size': 12, fill: '#444' }, [t(a.hint)]));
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

  return { placeGround, drawBase, drawRiver, drawNodes, drawArrival, drawLanding, drawRelations };
}

/**
 * The legend (symbols) and the 높낮이 inset beside the plate. `footprints`: some journey on the plate has a leg the
 * text says was travelled on foot (Task 61 fix round 1), which alone earns the footprint row.
 */
export function buildLegend(legend, inset, { footprints = false } = {}) {
  const sv = (w, h, kids, vb) => s('svg', { width: w, height: h, viewBox: vb || `0 0 ${w} ${h}`, 'aria-hidden': 'true' }, kids);
  const row = (icon, label) => [icon, el('span', { text: label })];
  legend.replaceChildren(
    el('b', { text: '범례' }),
    ...row(sv(26, 16, [s('path', { d: 'M-8 6 V-2 h2.5 v-2 h2 v2 h2 v-6 h3 v6 h2 v-2 h2 v2 h2.5 V6 Z', fill: BOM, stroke: '#111', 'stroke-width': 1.3 }), s('rect', { x: -1.5, y: 1.5, width: 3, height: 4.5, fill: '#fff' })], '-13 -8 26 16'), '성 (본문이 ‘성’이라 부르는 곳)'),
    ...row(sv(26, 14, [s('text', { x: 0, y: 11, 'font-size': 11, 'font-weight': 700, 'letter-spacing': 2, fill: '#444' }, [t('땅')])]), '땅 (자간을 벌린 이름)'),
    ...row(sv(26, 16, [s('path', { d: 'M-11 5 Q-4 -9 0 -8 Q5 -8 11 5 Z', fill: '#E1DFD8', stroke: '#555', 'stroke-width': 1.2 })], '-13 -9 26 16'), '언덕·산'),
    ...row(sv(26, 14, [s('ellipse', { cx: 13, cy: 7, rx: 10, ry: 4.8, fill: PLATE.water, stroke: PLATE.coast, 'stroke-width': 1 })]), '물'),
    ...row(sv(26, 10, [s('path', { d: 'M1 5h24', stroke: BOM, 'stroke-width': 3.4, 'stroke-linecap': 'round', 'stroke-dasharray': '0.1 7' })]), '여정 경로'),
    ...(footprints ? row(sv(26, 12, [-1, 1].map((side, k) => s('g', { transform: `translate(${8 + k * 10} ${6 + side * 2.6}) rotate(90)` }, [
      s('ellipse', { cx: 0, cy: -1, rx: 1.7, ry: 2.6, fill: '#3B3B36' }), s('ellipse', { cx: 0, cy: 2.6, rx: 1.2, ry: 1.2, fill: '#3B3B36' }),
    ]))), '발자국 (본문이 행군했다고 한 길)') : []),
    ...row(sv(26, 8, [s('path', { d: 'M0 4h26', stroke: BOM, 'stroke-width': 2, 'stroke-dasharray': '5 4' })]), '해석에 따라 다름 · 위치 추정'),
    ...row(sv(26, 14, [s('rect', { x: 1, y: 2, width: 24, height: 10, fill: 'url(#sch-stp)', stroke: '#777', 'stroke-dasharray': '1 2' })]), '광야'),
    // a corner of the relief itself: the strip's ridge (scripts/build-relief.mjs)
    ...row(sv(26, 14, [s('rect', { width: 26, height: 14, fill: PLATE.land }), s('image', { href: RELIEF.file, x: -150, y: -268, width: 330, height: 390, preserveAspectRatio: 'none' })]), '지형 음영 (본문의 ‘올라가다·내려오다’, 높이는 상대적)'),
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
