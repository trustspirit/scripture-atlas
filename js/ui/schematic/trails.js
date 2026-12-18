// Journeys on the plate: the overview's trails with their titles, the open journey (travelled and untravelled
// legs, arrows, footprints where the text says they went on foot, duration tags, the ink dot of a leg being
// travelled otherwise, numbered stops) and the ship of a landfall.
import { schematicLegs, planarPointAt, planarUpTo, planarFootprints, planarLength } from '../../core/schematic.js';
import { smoothPath } from '../../core/path.js';
import { VESSELS, vesselSvgParts } from '../../core/vessel.js';
import { trackOf } from '../../core/vehicles.js';
import { s, t, fmt, dOf, textWidth, plane, BOM, TODO, PRINT_PX } from './svg.js';

/** Box (left, top-centre) beside the leg at fraction f, on side ±1, `gap` px from the line. */
export function besideLeg(ps, f, side, gap, w, h) {
  const p = planarPointAt(ps, f);
  const a = (p.angle * Math.PI) / 180;
  const nx = -Math.sin(a) * side, ny = Math.cos(a) * side;
  const reach = Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2;
  const cx = p.x + nx * (gap + reach), cy = p.y + ny * (gap + reach);
  return { x: cx - w / 2, y: cy };
}

/**
 * Journey layers drawn from the view state `S` (schematic.js, read-only); `tagAt(key)` is a duration tag's
 * place from the layout. Owns the overview's screen trails (allLegs), read by the layout.
 */
/** True when the stop's leg is recorded as travelled on foot (core/vehicles.js; the schematic has no modes). */
export const onFoot = (stop) => !!stop && typeof stop.vehicle === 'string' && trackOf(stop.vehicle) === 'foot';

export function createTrails(S, { tagAt }) {
  const { ds, sch, index, nodeById, layer } = S;
  let allLegs = new Map(); // journey id → screen legs, for title placement
  const { X, Y, P, nodeXY } = plane(S);

  // ---------- journeys ----------
  const legScreen = () => S.legs.map(l => ({ ...l, ps: l.coords.map(P) }));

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
  function durationTag(leg, stop, done) {
    if (!stop.duration) return null;
    const label = S.area.m ? stop.duration : `${stop.duration} · ${stop.legRef}`;
    const w = textWidth(label, 12.5) + 12;
    const pos = tagAt(leg.index) || besideLeg(leg.ps, 0.5, 1, 8, w, 20);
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
      s('circle', { cx, cy, r: S.area.m ? 22 : 18, fill: 'transparent' }),
      end ? s('rect', { x: cx - r, y: cy - r, width: r * 2, height: r * 2, fill, stroke: col, 'stroke-width': 2 })
        : s('circle', { cx, cy, r, fill, stroke: col, 'stroke-width': 2, 'stroke-dasharray': disputed ? '4 3' : null }),
      s('text', { x: cx, y: cy + 4.5, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 700, fill: tcol }, [t(i + 1)]),
    ]);
  }

  /** Journey layer at `step`; `tArr` = how far along the leg arriving at `step` (1 = arrived). */
  function drawJourney(tArr = 1) {
    const g = s('g', { class: 'sch-journey' });
    if (!S.journey) return g;
    const L = legScreen();
    const last = S.journey.stops.length - 1;
    const fgPrints = [];
    L.forEach((leg) => {
      const stop = S.journey.stops[leg.index];
      const op = leg.disputed ? 0.6 : 0.95;
      if (!S.playerOpen) {
        g.append(...trail(leg.ps, BOM, leg.disputed ? 0.6 : 0.9), arrow(leg.ps, 0.5, BOM));
        g.append(durationTag(leg, stop, false) || '');
        return;
      }
      g.append(...trail(leg.ps, TODO, leg.disputed ? 0.6 : 0.9, 3));
      if (leg.toIndex < S.step) g.append(...trail(leg.ps, BOM, op));
      else if (leg.toIndex === S.step && tArr > 0) g.append(...trail(planarUpTo(leg.ps, tArr), BOM, op));
      for (const f of [0.3, 0.72]) {
        if (leg.toIndex === S.step && f < tArr + 0.05) continue;
        g.append(arrow(leg.ps, f, leg.toIndex < S.step ? BOM : '#8A8A8A'));
      }
      // Task 61 fix round 1: footprints only where the text says they went on foot (e.g. 「행군하여」)
      if (leg.toIndex <= S.step && onFoot(stop)) {
        const prints = planarFootprints(leg.ps, PRINT_PX);
        const upto = leg.toIndex === S.step ? tArr * planarLength(leg.ps) : Infinity;
        for (const p of prints) if (p.d <= upto) fgPrints.push(footprint(p, leg.toIndex === S.step ? 0.95 : 0.45));
      }
      // Phones: only the leg being walked carries its tag (the strip lists every duration).
      if (!S.area.m || leg.toIndex === S.step) g.append(durationTag(leg, stop, leg.toIndex <= S.step && (leg.toIndex < S.step || tArr >= 1)) || '');
    });
    g.append(...fgPrints);
    // "경로 방향: 해석에 따라 다름" next to the first disputed leg (desktop)
    const di = L.find(l => l.disputed);
    if (di && !S.area.m) {
      const NOTE = '경로 방향: 해석에 따라 다름';
      const pos = tagAt('note') || besideLeg(di.ps, 0.5, -1, 8, textWidth(NOTE, 12) + 4, 16);
      g.append(s('text', { x: fmt(pos.x + 2), y: fmt(pos.y + 4), class: 'sch-lbl sch-dnote', 'data-leg': di.index, 'data-w': fmt(textWidth(NOTE, 12) + 4), 'font-size': 12, 'font-weight': 700, fill: '#444' }, [t(NOTE)]));
    }
    // the traveller of a leg whose way is not recorded: a neutral ink dot at the head of the line, while
    // moving (a walk shows only its footprints)
    if (S.playerOpen && tArr < 1) {
      const leg = L.find(l => l.toIndex === S.step);
      if (leg && !onFoot(S.journey.stops[leg.index])) {
        const p = planarPointAt(leg.ps, tArr);
        g.append(s('circle', { class: 'sch-walker', cx: fmt(p.x), cy: fmt(p.y), r: 4.5, fill: '#1B1E23', stroke: '#fff', 'stroke-width': 2 }));
      }
    }
    // numbered stops (a place visited twice keeps its first badge position; numbers per stop)
    const seen = new Map();
    S.journey.stops.forEach((st, i) => {
      const n = nodeById.get(st.placeId);
      if (!n) return;
      let [cx, cy] = n.placeId === 'river-sidon' ? [X(n.x), Y(n.y)] : nodeXY(n);
      const k = seen.get(st.placeId) || 0;
      seen.set(st.placeId, k + 1);
      cx += k * 28;
      const arrived = i < S.step || (i === S.step && tArr >= 1);
      const state = !S.playerOpen ? 'all' : i === S.step ? 'cur' : arrived ? 'done' : 'todo';
      const place = index.placeById.get(st.placeId);
      g.append(badge(i, last, state, cx, cy, n.disputed, place ? place.nameKo : st.placeId));
    });
    return g;
  }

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
      if (!S.area.m) {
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

  /** Upright side-view vessel whose waterline sits on (x, y); mirrored when heading west. */
  function vessel(kind, x, y, face, color) {
    const v = VESSELS[kind];
    const k = S.area && S.area.m ? 0.85 : 1;
    const flip = face === 'L' ? ` translate(${v.w} 0) scale(-1 1)` : '';
    return s('g', { class: 'sch-vessel', transform: `translate(${fmt(x - (v.w * k) / 2)} ${fmt(y - 21 * k)}) scale(${k})${flip}` },
      vesselSvgParts(kind, color).map(p => s(p.tag, p.attrs)));
  }

  function drawShip(u) {
    const a = S.arrival && S.arrival.a;
    if (!a || a.x === undefined || !layer('ship') || !S.area) return;
    const from = P(a.from), to = P([a.x, a.y]);
    const path = smoothPath([from, [from[0] + (to[0] - from[0]) * 0.55, from[1] + (to[1] - from[1]) * 0.35], to], 12);
    const ps = planarUpTo(path, Math.max(0.001, u));
    const end = planarPointAt(path, Math.min(u, 0.93));
    layer('ship').replaceChildren(
      s('path', { d: dOf(ps), fill: 'none', stroke: '#111', 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-dasharray': '0.1 6' }),
      vessel('ship', end.x, end.y, Math.cos((end.angle * Math.PI) / 180) < 0 ? 'L' : 'R', '#fff'),
    );
  }

  return { allLegs: () => allLegs, legScreen, drawJourney, drawAllJourneys, drawShip };
}
