// Where everything goes on the plate: the free area and the fitted, zoomed plate (computeArea), journey
// titles and duration tags beside their legs, place names on their clearest side, relation markers, the
// landfall label and chip, and the HTML overlays (heading, exit, zoom, caption, legend, banners).
import { fitGrid as fitGridBox } from '../../core/zoom.js';
import { planarPointAt, planarLength } from '../../core/schematic.js';
import { isMobile } from '../../env.js';
import { mapPadding } from '../layout.js';
import { fmt, plane } from './svg.js';
import { besideLeg } from './trails.js';

/**
 * Layout over the view state `S` (schematic.js, read-only). `legScreen` gives the open journey's legs in
 * px and `allLegs()` every overview trail (trails.js); `camera` is settled into each new area. Owns the
 * duration tags' positions (tagAt).
 */
export function createLayout(S, { legScreen, allLegs, camera }) {
  const { root, svg, store, index, nodeById, layer } = S;
  let tagPos = new Map(); // duration tag positions chosen once per layout (placeTags), reused by every animation frame
  const { heading, caption, legend, inset, banners, originBtn, exitBtn, zoomBox, zoomIn, zoomOut, zoomAll } = S.dom;
  const { Y } = plane(S);

  // The plate is a fixed-shape drawing: one grid unit is ASPECT times wider than tall at every size,
  // so it is only ever scaled uniformly (never stretched to the free area).
  const ASPECT = 1.1;
  const SIDE_PANEL_W = 230; // the legend's width beside the plate, with its margin
  const LITE_PLATE_W = 480;

  /** Grid bbox [x0, y0, x1, y1] of the shown journey (stops + trail), or null. */
  function journeyBox() {
    if (!S.journey) return null;
    const pts = [];
    for (const st of S.journey.stops) { const n = nodeById.get(st.placeId); if (n) pts.push([n.x, n.y]); }
    for (const l of S.legs) pts.push(...l.coords);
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
    if (m && S.arrival && bannerH) bannerH += 52;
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
    const view = camera.settle(base, free, areaKey(base, free), gridFitView);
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
    if (S.area.R - S.area.L < TITLE_MIN_PLATE) { for (const t of tags) t.setAttribute('display', 'none'); return; }
    const sb = svg.getBoundingClientRect();
    const boxes = [...overlayBoxes()];
    for (const n of svg.querySelectorAll('.sch-reg, .sch-lbl, .sch-sea, .sch-nodes text, .sch-arrival text, .sch-river text')) {
      if (n.closest('[display="none"]')) continue;
      const r = n.getBoundingClientRect();
      if (r.width && r.height) boxes.push({ l: r.left - sb.left - 2, t: r.top - sb.top - 2, r: r.right - sb.left + 2, b: r.bottom - sb.top + 2 });
    }
    // route lines, sampled into small squares
    const lines = [];
    for (const ls of allLegs().values()) for (const l of ls) {
      const n = Math.max(2, Math.ceil(planarLength(l.ps) / 6));
      for (let k = 0; k <= n; k++) { const p = planarPointAt(l.ps, k / n); lines.push({ l: p.x - 3, t: p.y - 3, r: p.x + 3, b: p.y + 3 }); }
    }
    const ov = (a, o) => Math.max(0, Math.min(a.r, o.r) - Math.max(a.l, o.l)) * Math.max(0, Math.min(a.b, o.b) - Math.max(a.t, o.t));
    const placed = [];
    const FS = [0.5, 0.35, 0.65, 0.22, 0.78, 0.1, 0.9];
    for (const tag of tags) {
      const ls = allLegs().get(tag.dataset.journey) || [];
      const w = Number(tag.dataset.w), h = 20;
      let best = null;
      search: for (const gap of [6, 16, 30]) for (const f of FS) for (const l of ls) for (const side of [1, -1]) {
        const p = besideLeg(l.ps, f, side, gap, w, h);
        const b = { l: p.x - 2, t: p.y - h / 2 - 2, r: p.x + w + 2, b: p.y + h / 2 + 2 };
        // inside the free area: not under the index, the card or the ruler
        const inside = b.l >= S.area.pad.left + 4 && b.r <= S.area.W - S.area.pad.right - 4 && b.t >= S.area.pad.top + 4 && b.b <= S.area.H - S.area.pad.bottom - 4;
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

  const TAG_TRIES = [];
  for (const gap of [8, 20, 34, 50]) for (const f of [0.5, 0.36, 0.64, 0.24, 0.76, 0.12, 0.88]) for (const side of [1, -1]) TAG_TRIES.push({ f, side, gap });
  const TAG_SLIDE = [0, -14, 14, -28, 28, -42, 42]; // px a tag may slide sideways when no spot beside its leg is clear
  const TAG_SEA_K = 6; // a px² over a sea name costs this many over a place name (Task 47 re-review m-1)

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
        const inside = b.l >= S.area.pad.left + 4 && b.r <= S.area.W - S.area.pad.right - 4 && b.t >= S.area.pad.top + 4 && b.b <= S.area.H - S.area.pad.bottom - 4;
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
        const out = Math.max(0, 4 - b.l) + Math.max(0, b.r - (S.area.W - 4)) + Math.max(0, 4 - b.t) + Math.max(0, b.b - (S.area.H - 4));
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
      const quiet = (it.pri <= 1 && !it.land) || (S.area.c && it.pri <= 4);
      if (quiet && S.area.k < LABEL_QUIET_K && best.c > (S.area.c ? 0.04 : 0.3) * area0) { el.setAttribute('display', 'none'); continue; }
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
    const ms = [...layer('rel').querySelectorAll('g[transform]')].map(g => {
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
    const texts = [...svg.querySelectorAll('text')].filter(t => !layer('rel').contains(t) && t.getAttribute('display') !== 'none')
      .map(t => t.getBoundingClientRect()).filter(r => r.width && r.height)
      .map(r => ({ l: r.left - sb.left, t: r.top - sb.top, r: r.right - sb.left, b: r.bottom - sb.top }));
    const onText = (x, y) => texts.some(t => meets(box(x, y), t));
    const textOver = (x, y) => { const b = box(x, y); return texts.reduce((a, t) => a + Math.max(0, Math.min(b.r, t.r) - Math.max(b.l, t.l)) * Math.max(0, Math.min(b.b, t.b) - Math.max(b.t, t.t)), 0); };
    const inside = ([x, y]) => x > 12 && y > 12 && x < S.area.W - 12 && y < S.area.H - 12;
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
    const lbls = layer('landing') ? [...layer('landing').querySelectorAll('.sch-landing__lbl')] : [];
    if (!lbls.length) return;
    const others = [...svg.querySelectorAll('text')].filter(n => !layer('landing').contains(n)).map(boxOf);
    for (let k = 0; k < 4; k++) {
      const mine = lbls.map(boxOf);
      const clash = others.filter(o => mine.some(m => hits(m, o, 2)));
      if (!clash.length) return;
      const dy = Math.max(...clash.map(o => o.b)) - Math.min(...mine.map(m => m.t)) + 4;
      for (const n of lbls) n.setAttribute('y', String(+n.getAttribute('y') + dy));
    }
  }

  function placeOrigin() {
    const a = S.arrival && S.arrival.a;
    const place = a && index.placeById.get(a.origin);
    originBtn.hidden = !place;
    if (!place) return;
    originBtn.dataset.place = place.id;
    // (the visible text is the accessible name: no aria-label that would differ from it)
    originBtn.textContent = `← 세계 지도의 ${place.nameKo}에서`;
    originBtn.title = `세계 지도로 돌아가 ${place.nameKo} 보기`;
    const A = S.area;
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
    const A = S.area;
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

  return { tagAt: (key) => tagPos.get(key), journeyBox, areaKey, gridFitView, computeArea, placeTitles, placeTags, settleLabels, settleMarkers, placeOverlays };
}
