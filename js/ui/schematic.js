// Book of Mormon schematic ("몰몬경 개략도"): an illustrated, text-derived diagram drawn in SVG (not a
// geographic map — no MapLibre). Grid 0–100 from data/schematic/bom.json is fitted into the area the
// panels leave free. Places open the normal place card; journeys are drawn and animated here when
// the player drives a `view: "schematic"` journey.
// Zoom and pan (Task 24): wheel / trackpad pinch around the cursor, drag, touch pinch, double-click or
// double-tap, the +/−/전체 보기 buttons and +/−/arrow keys. The plate is redrawn through the view
// (core/zoom.js), so labels and strokes keep their screen size; minor labels come in when zoomed.
// Leaving: the 「← 세계 지도로」 button or Escape (js/main.js); zooming out stops at the fit.
// The plate's parts live in js/ui/schematic/: svg.js (drawing kit), plate.js (the static plate and its
// places), trails.js (journeys and the ship), layout.js (fitting and lettering placement), gestures.js
// (clicks, zoom and pan), camera.js (the zoom / pan view). Each part owns what it writes: this controller
// the journey state, the camera its view, the layout its tag positions, the trails their screen legs; the
// parts read the rest through S, a frozen view of the controller's state (getters, no setters).
import { visiblePlaces, mapFilterState } from '../core/query.js';
import { schematicLegs, relationsOf, planarLength, majorPlaces } from '../core/schematic.js';
import { IDENTITY } from '../core/zoom.js';
import { el, focusKey, refocus } from './dom.js';
import { reducedMotion } from '../env.js';
import { s, plane } from './schematic/svg.js';
import { createPlate, buildLegend } from './schematic/plate.js';
import { createTrails, onFoot } from './schematic/trails.js';
import { createLayout } from './schematic/layout.js';
import { mountGestures } from './schematic/gestures.js';
import { createCamera } from './schematic/camera.js';

const MAX_ZOOM = 2.2; // a played journey is fitted up to this zoom

export function createSchematicView(root, { ds, index, sch, store, personFocus = () => null, places = (s) => visiblePlaces(index, ds, mapFilterState(s)) }) {
  const nodeById = new Map(sch.nodes.map(n => [n.placeId, n]));
  const featureById = new Map((sch.features || []).map(f => [f.id, f]));
  const isSchematicId = (id) => nodeById.has(id);
  // the places the overview names before zooming in (core/schematic.js majorPlaces)
  const major = majorPlaces(sch, ds.events, ds.journeys);
  const { act } = store;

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
    if (id) act.placeFromLandfall(id);
  });
  // Way out (Task 24 addendum 7): back to the world map, folding the plate into the portal.
  const exitBtn = el('button', { class: 'sch-exit', type: 'button', 'aria-label': '세계 지도로 돌아가기' }, [el('span', { 'aria-hidden': 'true', text: '←' }), el('span', { text: '세계 지도로' })]);
  exitBtn.addEventListener('click', () => act.showMap());
  const zbtn = (label, text, fn, cls = '') => { const b = el('button', { class: `sch-zoom__b ${cls}`, type: 'button', 'aria-label': label, text }); b.addEventListener('click', fn); return b; };
  const zoomIn = zbtn('확대', '+', () => gestures.zoomStep(1.6));
  const zoomOut = zbtn('축소', '−', () => gestures.zoomStep(1 / 1.6));
  const zoomAll = zbtn('전체 보기', '전체', () => camera.animateView(IDENTITY), 'sch-zoom__all');
  const zoomBox = el('div', { class: 'sch-zoom', role: 'group', 'aria-label': '개략도 확대·축소' }, [zoomIn, zoomOut, zoomAll]);
  root.replaceChildren(svg, heading, exitBtn, banners, caption, legend, inset, zoomBox, originBtn);
  // the plate is fitted below the banners: refit when one appears or is dismissed
  { let seenH = -1; new ResizeObserver(() => { const h = banners.offsetHeight; if (h !== seenH) { seenH = h; requestAnimationFrame(render); } }).observe(banners); }
  // footprints only where the text says a leg was travelled on foot (Task 61 fix round 1)
  buildLegend(legend, inset, { footprints: ds.journeys.some(j => j.view === 'schematic' && j.stops.some(onFoot)) });

  let raf = 0;
  const pointArrivals = (sch.arrivals || []).filter(a => a.x !== undefined);
  const layers = {}; // the drawn layers of the last render (base, river, rel, journey, arrival, nodes, landing, ship)
  // What this controller owns and writes; the parts read it through S.
  const own = {
    area: null, // the current layout (layout.js computeArea)
    journey: null, // schematic journey being shown
    legs: [], // grid legs from core
    step: 0,
    playerOpen: false,
    arrival: null, // {a, t} while a bridge landfall plays (a = sch.arrivals entry); t = 1 once arrived
  };
  let stopClick = () => {};
  // The view state the plate's parts share (js/ui/schematic/*.js), read-only: the fixed parts, then getters.
  const S = Object.freeze({
    root, svg, store, act, ds, index, sch, nodeById, featureById, pointArrivals,
    dom: Object.freeze({ heading, caption, legend, inset, banners, originBtn, exitBtn, zoomBox, zoomIn, zoomOut, zoomAll }),
    layer: (name) => layers[name] || null,
    get area() { return own.area; },
    get journey() { return own.journey; },
    get legs() { return own.legs; },
    get step() { return own.step; },
    get playerOpen() { return own.playerOpen; },
    get arrival() { return own.arrival; },
  });
  const camera = createCamera({ area: () => own.area, render: () => render() });
  const { P } = plane(S);
  const { placeGround, drawBase, drawRiver, drawNodes, drawArrival, drawLanding, drawRelations } = createPlate(S);
  const trails = createTrails(S, { tagAt: (key) => layout.tagAt(key) });
  const { legScreen, drawJourney, drawShip } = trails;
  const layout = createLayout(S, { legScreen, camera });
  const { journeyBox, areaKey, gridFitView, computeArea, placeTags, settleLabels, settleMarkers, placeOverlays } = layout;

  // ---------- full render ----------
  function context() {
    const st = store.get();
    // F3: with no card open, the open person's event on the plate is in focus (`personFocus`, main.js)
    const pick = st.selectedPlaceId || personFocus();
    const focus = pick && nodeById.has(pick) && !(S.journey && S.playerOpen) ? pick : null;
    const journeyShown = !!S.journey;
    const stopSteps = new Map();
    if (S.journey) S.journey.stops.forEach((x, i) => { if (!stopSteps.has(x.placeId)) stopSteps.set(x.placeId, []); stopSteps.get(x.placeId).push(i); });
    const focusRel = new Set(focus && !journeyShown ? relationsOf(sch, focus).map(r => r.other) : []);
    // the overview is the same in either tab (owner 2026-12-20): the places, not every journey at once
    const quiet = journeyShown;
    const { unmapped } = places(st);
    const visible = new Set(unmapped.map(p => p.id));
    const dim = (id) => {
      if (journeyShown) return !stopSteps.has(id);
      if (focus) return id !== focus && !focusRel.has(id);
      return !visible.has(id);
    };
    // nothing picked: only the major places are named until the reader zooms in (plate.js drawNodes)
    const overview = !journeyShown && !focus && !S.arrival && !st.bridge;
    return { focus: journeyShown ? null : focus, focusRel, journeyShown, stopSteps, quiet, dim, overview, major, playerOpen: S.playerOpen, step: S.step };
  }

  function render() {
    if (!root.isConnected || document.documentElement.dataset.surface !== 'schematic') return;
    own.area = computeArea();
    const A = own.area;
    if (A.W < 10 || A.H < 10) return;
    svg.setAttribute('width', A.W);
    svg.setAttribute('height', A.H);
    svg.setAttribute('viewBox', `0 0 ${A.W} ${A.H}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const ctx = context();
    const st = store.get();
    layers.ground = placeGround();
    layers.base = drawBase();
    layers.river = drawRiver(ctx.quiet, ctx.dim('river-sidon') && !ctx.focus, ctx.focus);
    layers.rel = ctx.focus ? drawRelations(ctx.focus) : null;
    layers.journey = S.journey ? drawJourney(1) : null;
    layers.arrival = drawArrival(ctx);
    layers.nodes = drawNodes(ctx);
    layers.landing = drawLanding();
    layers.ship = s('g', { class: 'sch-ship' });
    // the place or stop the keyboard is on is drawn anew too (a zoom, a pan): it keeps the focus
    const had = focusKey(svg);
    svg.replaceChildren(...[layers.ground, layers.base, layers.river, layers.rel, layers.journey, layers.arrival, layers.nodes, layers.landing, layers.ship].filter(Boolean));
    // nodes above the journey trail, but journey badges above nodes' labels
    if (layers.journey) {
      const badges = [...layers.journey.querySelectorAll('.sch-badge')];
      for (const b of badges) svg.append(b);
    }
    placeOverlays(ctx);
    settleLabels();
    if (layers.rel) settleMarkers();
    if (layers.journey) placeTags();
    if (had) refocus(svg, [had], { preventScroll: true });
    // A running leg animation keeps going: its next frame redraws the (new) journey layer.
    if (S.arrival) drawShip(S.arrival.t >= 1 ? 1 : 0.5 - Math.cos(Math.PI * S.arrival.t) / 2);
  }

  const gestures = mountGestures(S, { camera, onStop: (steps) => stopClick(steps), journeyBox, areaKey, gridFitView });
  const { fitGrid } = gestures;

  // ---------- journey API (driven by the player) ----------
  function cancelAnim() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  let arrivalRaf = 0;
  let arrivalTimer = 0;
  function cancelArrivalAnim() { if (arrivalRaf) cancelAnimationFrame(arrivalRaf); arrivalRaf = 0; clearTimeout(arrivalTimer); }

  let heldFocus = null; // the stop badge that had the focus when a leg began to run
  function swapJourneyLayer(tArr) {
    if (!S.area || !layers.journey) return;
    heldFocus = focusKey(svg) || heldFocus;
    const fresh = drawJourney(tArr);
    // badges were lifted above the nodes; rebuild both parts in place
    for (const b of svg.querySelectorAll(':scope > .sch-badge')) b.remove();
    layers.journey.replaceWith(fresh);
    layers.journey = fresh;
    for (const b of [...fresh.querySelectorAll('.sch-badge')]) svg.append(b);
    // given back once the leg has arrived, not on every frame of it (a screen reader would say it each time)
    if (tArr >= 1) { if (heldFocus && document.activeElement === document.body) refocus(svg, [heldFocus], { preventScroll: true }); heldFocus = null; }
  }

  /** Duration of a leg animation: a little longer for long trails, never above 3.2 s. */
  const legMs = (px) => Math.min(3200, Math.round(1500 + 6 * Math.sqrt(px) * 10));

  const api = {
    root, heading,
    render,
    isSchematicId,
    showJourney(j) {
      cancelAnim();
      // a journey picked (played or not) is brought into view, zoomed to its part of the plate (owner 2026-12-20)
      const fresh = own.journey !== j;
      own.journey = j;
      own.legs = schematicLegs(j, sch);
      own.arrival = null;
      render();
      if (fresh) { camera.follow(); requestAnimationFrame(() => fitGrid(journeyBox(), MAX_ZOOM)); }
    },
    clearJourney() {
      cancelAnim();
      own.journey = null;
      own.legs = [];
      // the player goes with its journey: the next one is not "the player closed" (setStep)
      own.playerOpen = false;
      own.step = 0;
      camera.letGo();
      render();
    },
    /** Shows `stepN`; animates the arriving leg when asked. Returns the animation length in ms. */
    setStep(stepN, { player, animate }) {
      cancelAnim();
      own.step = stepN;
      const opened = !!player && !own.playerOpen;
      const closed = !player && own.playerOpen;
      own.playerOpen = !!player;
      // playing: ease onto the journey's part of the plate once; closing the player gives the plate back
      if (opened && own.journey) { camera.follow(); requestAnimationFrame(() => fitGrid(journeyBox(), MAX_ZOOM)); }
      if (closed) camera.letGo();
      if (document.documentElement.dataset.surface !== 'schematic' || !S.area) { render(); return 0; }
      render();
      const leg = S.legs.find(l => l.toIndex === stepN);
      if (!animate || !leg || !S.playerOpen || reducedMotion()) return 0;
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
      own.arrival = { a, t: reducedMotion() ? 1 : 0 };
      render();
      if (S.arrival.t >= 1) return 0;
      if (a.area) {
        // the shaded land fades in (CSS); later renders draw it settled
        const ms = 1000;
        const mine = own.arrival;
        arrivalTimer = setTimeout(() => { if (own.arrival === mine) own.arrival.t = 1; }, ms);
        return ms;
      }
      const ms = 1800;
      const t0 = performance.now();
      const tick = (now) => {
        arrivalRaf = 0;
        if (!S.arrival) return;
        own.arrival.t = Math.min(1, (now - t0) / ms);
        drawShip(0.5 - Math.cos(Math.PI * S.arrival.t) / 2);
        if (S.arrival.t < 1) arrivalRaf = requestAnimationFrame(tick);
      };
      arrivalRaf = requestAnimationFrame(tick);
      return ms;
    },
    hasArrival: () => !!S.arrival,
    /** Ends the landfall: stops the sailing animation, removes the ship, restores the overview. */
    endArrival() {
      cancelArrivalAnim();
      if (!own.arrival) return;
      own.arrival = null;
      if (layers.ship) layers.ship.replaceChildren();
      render();
    },
    banners,
    exitButton: exitBtn,
  };

  return api;
}
