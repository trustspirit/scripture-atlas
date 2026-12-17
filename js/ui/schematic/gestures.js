// Using the plate: clicks and Enter on stops, journey titles and places; zoom and pan by wheel, trackpad
// pinch, drag, touch pinch, double-click or double-tap, the zoom buttons and keys; zooming out past the
// fit leaves the plate. A played journey is eased into view (fitGrid).
import { IDENTITY, zoomAbout, panBy, clampView, lerpView, exitPull, pinchExit, wheelGesture, PINCH_EXIT } from '../../core/zoom.js';
import { reducedMotion } from '../../env.js';
import { plane } from './svg.js';

/**
 * Binds the plate's input over the view state `S` (schematic.js). `render` redraws; `journeyBox`,
 * `areaKey`, `gridFitView` come from the layout. Returns {zoomStep, animateView, fitGrid}.
 */
export function mountGestures(S, { render, journeyBox, areaKey, gridFitView }) {
  const { root, svg, store, act, nodeById } = S;
  const { exitHint } = S.dom;
  const { nodeXY } = plane(S);

  // ---------- interaction ----------
  function activate(target) {
    const b = target.closest('.sch-badge');
    if (b && S.journey) {
      const i = Number(b.dataset.step);
      const steps = S.journey.stops.map((x, k) => (x.placeId === S.journey.stops[i].placeId ? k : -1)).filter(k => k >= 0);
      S.stopClick(steps.includes(i) ? [i] : steps);
      return true;
    }
    const jt = target.closest('.sch-jtag');
    if (jt) { act.openJourney(jt.dataset.journey); return true; }
    const nd = target.closest('.sch-node');
    if (nd) {
      act.placeFromMap(nd.dataset.place);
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
    S.view = v;
    render();
  }
  /** Eases to `target` (reduced motion: jumps). */
  function animateView(target, ms = 420) {
    cancelAnimationFrame(S.viewRaf);
    S.viewRaf = 0;
    if (!S.area) { S.view = { ...target }; return; }
    const from = { ...S.view };
    S.viewTo = clampView(target, S.area.base, S.area.free);
    if (reducedMotion() || ms <= 0) { setView(S.viewTo); return; }
    const t0 = performance.now();
    const tick = (now) => {
      const u = Math.min(1, (now - t0) / ms);
      setView(lerpView(from, S.viewTo, 1 - Math.pow(1 - u, 3)));
      S.viewRaf = u < 1 ? requestAnimationFrame(tick) : 0;
    };
    S.viewRaf = requestAnimationFrame(tick);
  }
  const freeCentre = () => [(S.area.free.L + S.area.free.R) / 2, (S.area.free.T + S.area.free.B) / 2];
  function zoomStep(f, at) {
    if (!S.area) return;
    S.autoFit = false;
    animateView(zoomAbout(S.view, f, at || freeCentre()), 260);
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
    const r = exitPull(pull, S.view, f);
    pull = r.pull;
    exitHint.hidden = r.state === 'none';
    exitHint.style.setProperty('--p', String(Math.min(1, pull / 0.55)));
    clearTimeout(pullTimer);
    pullTimer = setTimeout(() => { pull = 0; exitHint.hidden = true; }, 700);
    if (r.state === 'exit') { pull = 0; exitHint.hidden = true; act.showMap(); }
  }

  root.addEventListener('wheel', (e) => {
    if (html.dataset.surface !== 'schematic' || !S.area || e.target.closest('.sch-legend, .sch-inset, .sch-banners')) return;
    e.preventDefault();
    S.autoFit = false;
    // trackpad pinch arrives as ctrl+wheel with small deltas; a mouse wheel notch is ~100
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    const f = Math.exp(-dy * (e.ctrlKey ? 0.012 : 0.0022));
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5) { setView(clampView(panBy(S.view, -e.deltaX, 0), S.area.base, S.area.free)); return; }
    cancelAnimationFrame(S.viewRaf); S.viewRaf = 0;
    // only a wheel gesture that began at 1× pulls (momentum after zooming out does not)
    const wg = wheelGesture(wheelTrack, performance.now(), S.view.k);
    wheelTrack = wg.tracker;
    if (f < 1 && wg.counts) pullOut(f); else if (f >= 1) { pull = 0; exitHint.hidden = true; }
    if (html.dataset.surface !== 'schematic') return;
    setView(zoomAbout(S.view, f, local(e)));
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
    cancelAnimationFrame(S.viewRaf); S.viewRaf = 0;
    if (pts.size === 1) { const [x, y] = local(e); gesture = { x, y, view: { ...S.view }, moved: false, d: 0 }; dragged = false; }
    else if (pts.size === 2) { const [x, y, d] = mid(); gesture = { x, y, d, view: { ...S.view }, moved: true }; }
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
      setView(clampView(panBy(z, x - gesture.x, y - gesture.y), S.area.base, S.area.free));
      dragged = true;
      S.autoFit = false;
      return;
    }
    const [x, y] = local(e);
    if (!gesture.moved && Math.hypot(x - gesture.x, y - gesture.y) < 5) return;
    if (!gesture.moved) { gesture.moved = true; svg.setPointerCapture(e.pointerId); }
    dragged = true;
    S.autoFit = false;
    setView(clampView(panBy(gesture.view, x - gesture.x, y - gesture.y), S.area.base, S.area.free));
  });
  const pointerEnd = (e) => {
    if (!pts.has(e.pointerId)) return;
    const wasTap = gesture && !gesture.moved && pts.size === 1;
    // a pinch begun at 1× and released well closed leaves the plate
    if (gesture && pts.size === 2 && gesture.d) {
      const out = pinchExit(gesture.view.k, gesture.scale ?? 1, true);
      exitHint.hidden = true;
      if (out === 'exit' && !reducedMotion()) { pts.clear(); gesture = null; act.showMap(); return; }
    }
    pts.delete(e.pointerId);
    if (pts.size === 1) { const [p] = [...pts.values()]; gesture = { x: p[0], y: p[1], view: { ...S.view }, moved: true, d: 0 }; return; }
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
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !S.area) return;
    if (e.target.closest('button, a, input')) return;
    const PAN = 80;
    const k = e.key;
    if (k === '+' || k === '=') zoomStep(1.6);
    else if (k === '-' || k === '_') zoomStep(1 / 1.6);
    else if (k.startsWith('Arrow') && S.view.k > 1.001) {
      const d = { ArrowLeft: [PAN, 0], ArrowRight: [-PAN, 0], ArrowUp: [0, PAN], ArrowDown: [0, -PAN] }[k];
      S.autoFit = false;
      animateView(panBy(S.view, d[0], d[1]), 160);
    } else return;
    e.preventDefault();
  });
  // The plate unfolds at 1× (Task 19): any zoom is dropped once it has folded away.
  new MutationObserver(() => {
    if (html.dataset.surface !== 'schematic') { cancelAnimationFrame(S.viewRaf); S.viewRaf = 0; S.view = { ...IDENTITY }; S.autoFit = false; pull = 0; exitHint.hidden = true; }
  }).observe(html, { attributes: true, attributeFilter: ['data-surface'] });

  /** Eases the view onto a grid box [x0, y0, x1, y1] (a played journey), once the plate is open. */
  function fitGrid(box, max) {
    if (!box || !S.area) return;
    if (html.classList.contains('surface-zoom-in')) { setTimeout(() => { if (S.journey && S.playerOpen && S.autoFit) fitGrid(journeyBox(), max); }, 200); return; }
    S.fitTarget = { box, max, key: areaKey(S.area.base, S.area.free) };
    animateView(gridFitView(box, max, S.area.base, S.area.free), 520);
  }
  /** Selecting a place off screen while zoomed: bring it to the middle of the free area. */
  let lastSel = store.get().selectedPlaceId;
  store.subscribe((st) => {
    if (st.selectedPlaceId === lastSel) return;
    lastSel = st.selectedPlaceId;
    const n = st.selectedPlaceId && nodeById.get(st.selectedPlaceId);
    if (!n || !S.area || S.view.k <= 1.001 || html.dataset.surface !== 'schematic') return;
    requestAnimationFrame(() => {
      if (!S.area) return;
      const [x, y] = nodeXY(n);
      const f = S.area.free;
      if (x > f.L + 30 && x < f.R - 30 && y > f.T + 30 && y < f.B - 30) return;
      const [cx, cy] = freeCentre();
      animateView(panBy(S.view, cx - x, cy - y));
    });
  });
  svg.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (activate(e.target)) { e.preventDefault(); e.stopPropagation(); }
  });

  return { zoomStep, animateView, fitGrid };
}
