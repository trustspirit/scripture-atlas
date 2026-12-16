// Switching between the world map and the Book of Mormon schematic: zoom-through (cross-fade under
// reduced motion), focus and announcement, URL hash + browser history, the one-time explainer and the
// Lehi bridge panel.
import { parseHash, hashFor, placeCamera } from '../core/hash.js';
import { settleInitial } from '../core/surface.js';
import { zoomTimeline, AMERICAS_VIEW, PORTAL_ANCHOR, nearestCopy, arrivalOf, bridgeFromHistory } from '../core/bridge.js';
import { relativePadding } from '../map/map.js';
import { mapPadding } from './layout.js';
import { freeCamera, NO_PADDING } from '../core/padding.js';
import { el } from './dom.js';
import { icon } from './icons.js';

const INTRO_KEY = 'scripture-atlas.schematic-intro.v1';
// Owner correction (2026-12-14): the places are not "unset by the Church" — their real locations are
// not known, and the Church takes no position on specific geography (주제 및 질문 「몰몬경의 지리」).
const INTRO_TEXT = '몰몬경 미 대륙 장소는 실제 위치가 알려져 있지 않아, 본문의 묘사로 그린 개략도에서 보여 드립니다. 교회는 구체적인 지리적 위치에 대해 어떤 입장도 취하지 않습니다.';
const ANNOUNCE = { schematic: '몰몬경 개략도로 전환됨', map: '세계 지도로 전환됨' };

const HOME_VIEW = [[20, 27.5], [48.5, 41.5]]; // the Bible lands (main.js first view)
const THROUGH_ZOOM = 1.4; // how far the map zooms on into the portal while the plate unfolds
const PLATE_SCALE = 0.06; // the plate's size at the portal (folded)
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const seenIntro = () => { try { return localStorage.getItem(INTRO_KEY) === '1'; } catch { return false; } };
const rememberIntro = () => { try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* private mode */ } };

/** Initial {surface, selectedPlaceId, selectedJourneyId} from the URL hash (unknown ids dropped). */
export function stateFromHash(hash, index) {
  const h = parseHash(hash);
  return {
    surface: h.surface,
    selectedPlaceId: h.placeId && index.placeById.has(h.placeId) ? h.placeId : null,
    selectedJourneyId: h.journeyId && index.journeyById.has(h.journeyId) ? h.journeyId : null,
  };
}

export function mountSurface({ store, index, sch, map, view, stage, ctx }) {
  const html = document.documentElement;
  const mapHeading = el('h2', { class: 'sr-only map-title', tabindex: '-1', text: '세계 지도' });
  const live = el('div', { class: 'sr-only', 'aria-live': 'polite', role: 'status' });
  stage.prepend(mapHeading);
  stage.append(live);

  // ---------- banners on the schematic: explainer, Lehi bridge ----------
  const introBtn = el('button', { class: 'sch-banner__close', type: 'button', 'aria-label': '안내 닫기' }, [icon('close')]);
  // Phones: one compact line that opens to the full note (the plate keeps its height); wide screens: the note.
  const introFull = el('p', { class: 'sch-banner__full', id: 'sch-intro-full', text: INTRO_TEXT });
  const introMore = el('button', { class: 'sch-banner__more', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'sch-intro-full' }, [
    el('span', { class: 'sch-banner__short', text: '실제 위치가 알려져 있지 않아 본문 묘사로 그린 개략도입니다.' }),
    el('span', { class: 'sch-banner__toggle', text: '자세히' }),
  ]);
  introMore.addEventListener('click', () => {
    const open = intro.classList.toggle('is-open');
    introMore.setAttribute('aria-expanded', String(open));
    introMore.lastChild.textContent = open ? '접기' : '자세히';
    view.render();
  });
  const intro = el('div', { class: 'sch-banner sch-banner--intro', role: 'note' }, [introMore, introFull, introBtn]);
  introBtn.addEventListener('click', () => { rememberIntro(); intro.remove(); view.render(); });

  // Bridge banner: which crossing has just landed, and the way back to that journey's last stop.
  let arrival = null;
  const bridgeHead = el('b');
  const bridgeNote = el('span');
  const backBtn = el('button', { class: 'sch-bridge__back', type: 'button' }, [el('span', { text: '← 세계 지도로' })]);
  const bridge = el('div', { class: 'sch-banner sch-bridge' }, [el('p', {}, [bridgeHead, bridgeNote]), backBtn]);
  backBtn.addEventListener('click', () => {
    const j = arrival && index.journeyById.get(arrival.journeyId);
    if (!j) { store.set({ surface: 'map', bridge: null }); return; }
    store.set({ surface: 'map', bridge: null, selectedJourneyId: j.id, step: j.stops.length - 1, player: true, playerHold: true, selectedPlaceId: null });
  });
  function fillBridge(a) {
    arrival = a;
    if (!a) return;
    bridgeHead.textContent = a.title || '바다를 건너 약속의 땅에 도착';
    bridgeNote.textContent = ` · ${a.note}, ${a.refs.join('; ')}`;
  }

  function renderBanners(s) {
    const kids = [];
    if (s.surface === 'schematic' && !seenIntro()) kids.push(intro);
    fillBridge(s.surface === 'schematic' && s.bridge ? arrivalOf(sch, s.bridge) : null);
    if (arrival) kids.push(bridge);
    view.banners.replaceChildren(...kids);
  }

  // ---------- switching ----------
  // Zoom-through: entering, the map flies toward the Americas and the plate unfolds from the portal while
  // the map zooms on into it; leaving, the plate folds back into the portal and the map zooms out to
  // where it was (or to the place/journey just chosen). Reduced motion: a plain cross-fade.
  const plate = view.root;
  let applied = null;
  let fromHistory = false;
  let token = 0; // bumps on every switch: stale timers and animations stop
  let timers = [];
  let anim = null;
  let saved = null; // map camera before zooming in, restored on the way out
  let pendingOrigin = null; // [lng, lat] the user clicked (the portal)
  let zoomedIn = false; // the map sits zoomed into the portal (left that way by zoomIn)

  const later = (ms, fn) => { const t = token; timers.push(setTimeout(() => { if (t === token) fn(); }, ms)); };
  function stopZoom() {
    token++;
    for (const t of timers) clearTimeout(t);
    timers = [];
    if (anim) { anim.cancel(); anim = null; }
    html.classList.remove('surface-zoom-in', 'surface-zoom-out');
    plate.style.transformOrigin = '';
  }
  const cameraNow = () => ({ center: map.getCenter().toArray(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), padding: { ...NO_PADDING } });

  /** Camera framing both continents (and the portal) in the free map area. */
  function americasCamera() {
    const b = new maplibregl.LngLatBounds(AMERICAS_VIEW[0], AMERICAS_VIEW[1]);
    return map.cameraForBounds(b, { padding: relativePadding(map, mapPadding(24)) });
  }
  /** The portal (or the clicked point) on the world copy in view, and where it is on screen. */
  function originNow() {
    const [lng0, lat] = pendingOrigin || PORTAL_ANCHOR;
    const lngLat = [nearestCopy(lng0, map.getCenter().lng), lat];
    const p = map.project(lngLat);
    return { lngLat, x: p.x, y: p.y };
  }
  const FOLDED = { opacity: 0, transform: `scale(${PLATE_SCALE})` };
  /**
   * The plate as it is on screen right now, while it is still unfolding (null once open): the running
   * animation's computed state, or folded when it has not started yet.
   */
  function plateMidway() {
    if (!html.classList.contains('surface-zoom-in')) return null;
    if (!anim) return { ...FOLDED };
    const cs = getComputedStyle(plate);
    return { opacity: Number(cs.opacity), transform: cs.transform === 'none' ? 'scale(1)' : cs.transform };
  }
  function animatePlate(o, opening, ms, from = null) {
    plate.style.transformOrigin = `${Math.round(o.x)}px ${Math.round(o.y)}px`;
    const folded = FOLDED;
    const open = from || { opacity: 1, transform: 'scale(1)' };
    anim = plate.animate(opening ? [folded, open] : [open, folded], {
      duration: ms, easing: opening ? 'cubic-bezier(.22,.7,.25,1)' : 'cubic-bezier(.55,0,.8,.3)', fill: 'both',
    });
    return anim;
  }

  function zoomIn(s) {
    const tl = zoomTimeline('in', { reduced: reducedMotion() });
    if (tl.kind === 'fade') return tl.total;
    saved = saved || cameraNow();
    zoomedIn = true;
    html.classList.add('surface-zoom-in');
    const cam = americasCamera();
    if (cam) map.flyTo({ ...cam, duration: tl.fly[1], essential: true });
    later(tl.plate[0], () => {
      const o = originNow();
      map.easeTo({ zoom: map.getZoom() + THROUGH_ZOOM, around: o.lngLat, duration: tl.plate[1], essential: true });
      animatePlate(o, true, tl.plate[1]).finished.then(() => { if (anim) { anim.cancel(); anim = null; } html.classList.remove('surface-zoom-in'); plate.style.transformOrigin = ''; }, () => {});
    });
    pendingOrigin = null;
    return tl.total;
  }

  /** Where the map ends up after leaving the schematic: null when the player frames a journey itself. */
  function returnCamera(s, { reduced }) {
    if (s.selectedJourneyId) return null;
    const place = s.selectedPlaceId && index.placeById.get(s.selectedPlaceId);
    const pc = place && placeCamera(place, 0);
    if (pc) return freeCamera({ ...pc, bearing: 0, pitch: 0 }, mapPadding());
    if (saved) return saved;
    if (reduced) return null; // the camera never moved
    const b = new maplibregl.LngLatBounds(HOME_VIEW[0], HOME_VIEW[1]);
    return map.cameraForBounds(b, { padding: relativePadding(map, mapPadding(16)) });
  }

  /** `midway`: the plate's state when a zoom-in was cut short (plateMidway), so the fold starts there. */
  function zoomOut(s, midway = null) {
    const reduced = reducedMotion();
    const tl = zoomTimeline('out', { reduced });
    const target = returnCamera(s, { reduced });
    saved = null;
    if (tl.kind === 'fade') {
      zoomedIn = false;
      // jumpTo ignores `offset`, so an instant easeTo: unlike jumpTo it fires movestart/move/moveend (once
      // each, synchronously) and honours `essential` — listeners see an ordinary, finished camera move
      if (target) map.easeTo({ ...target, duration: 0 });
      return tl.total;
    }
    // Opened straight into the schematic (deep link): start from the portal as if we had zoomed in.
    if (!zoomedIn) {
      const cam = americasCamera();
      if (cam) map.jumpTo(cam);
      const o = originNow();
      map.jumpTo({ zoom: map.getZoom() + THROUGH_ZOOM, around: o.lngLat });
    }
    zoomedIn = false;
    if (midway && midway.opacity < 0.05) {
      // the plate never showed: no fold, only the flight back
      later(0, () => { if (target) map.flyTo({ ...target, duration: tl.fly[1], essential: true }); });
      return tl.fly[1];
    }
    html.classList.add('surface-zoom-out');
    const foldMs = midway ? Math.max(120, Math.round(tl.plate[1] * midway.opacity)) : tl.plate[1];
    animatePlate(originNow(), false, foldMs, midway).finished.then(() => { if (anim) { anim.cancel(); anim = null; } html.classList.remove('surface-zoom-out'); plate.style.transformOrigin = ''; }, () => {});
    later(tl.fly[0], () => { if (target) map.flyTo({ ...target, duration: tl.fly[1], essential: true }); });
    return tl.total;
  }

  function applySurface(s, { initial = false } = {}) {
    const prev = applied;
    applied = s.surface;
    html.dataset.surface = s.surface;
    html.classList.toggle('surface-instant', initial);
    if (prev === 'schematic' && s.surface !== 'schematic' && !seenIntro()) rememberIntro();
    if (s.surface === 'schematic') view.render();
    else map.resize();
    if (initial) return;
    const midway = s.surface !== 'schematic' ? plateMidway() : null; // read before stopZoom cancels it
    stopZoom();
    let ms = 0;
    if (s.surface === 'schematic') ms = zoomIn(s);
    else ms = zoomOut(s, midway);
    live.textContent = ANNOUNCE[s.surface];
    const target = s.surface === 'schematic' ? view.heading : mapHeading;
    target.focus({ preventScroll: true });
    // The landfall plays once the plate is open.
    if (s.surface === 'schematic' && s.bridge) later(ms, () => { const b = store.get().bridge; if (b) view.playArrival(b); });
  }

  // ---------- URL hash + history ----------
  function syncHash(s, surfaceChanged) {
    const h = hashFor(s);
    const cur = location.hash === '#' ? '' : location.hash;
    if (h === cur) return;
    const url = h || `${location.pathname}${location.search}`;
    // the entry remembers a landfall on show, so Back/Forward bring it back (bridgeFromHistory)
    const st = { surface: s.surface, bridge: s.bridge || null };
    if (surfaceChanged && !fromHistory) history.pushState(st, '', url);
    else history.replaceState(st, '', url);
  }
  addEventListener('popstate', (e) => {
    const h = parseHash(location.hash);
    fromHistory = true;
    store.set({
      surface: h.surface,
      selectedPlaceId: h.placeId && index.placeById.has(h.placeId) ? h.placeId : null,
      selectedJourneyId: h.journeyId && index.journeyById.has(h.journeyId) ? h.journeyId : null,
      player: false, step: 0, bridge: bridgeFromHistory(e.state, h.surface, sch),
    });
    const fix = settleInitial(store.get(), ctx);
    if (fix) store.set(fix);
    fromHistory = false;
  });

  let lastKeys = null;
  let lastBridge = store.get().bridge || null;
  store.subscribe((s) => {
    const changed = s.surface !== applied;
    // The Lehi landfall (ship + banner) lasts only while the bridge state is on the schematic.
    if (view.hasArrival() && (s.surface !== 'schematic' || !s.bridge)) view.endArrival();
    if (changed) applySurface(s);
    renderBanners(s);
    const keys = [s.surface, s.selectedPlaceId, s.selectedJourneyId].join('|');
    if (keys !== lastKeys) { syncHash(s, changed); lastKeys = keys; }
    else if ((s.bridge || null) !== lastBridge && !fromHistory) {
      // the landfall ended (or began) with the hash unchanged: this entry must not bring it back
      history.replaceState({ ...(history.state || {}), surface: s.surface, bridge: s.bridge || null }, '', location.href);
    }
    lastBridge = s.bridge || null;
  });
  const s0 = store.get();
  applySurface(s0, { initial: true });
  renderBanners(s0);
  lastKeys = [s0.surface, s0.selectedPlaceId, s0.selectedJourneyId].join('|');
  history.replaceState({ surface: s0.surface }, '', hashFor(s0) || `${location.pathname}${location.search}`);

  return {
    /** Enter the schematic from the world map, unfolding from `lngLat` (the portal that was clicked). */
    enter({ lngLat } = {}) {
      if (store.get().surface !== 'map') return;
      pendingOrigin = lngLat || null;
      store.set({ surface: 'schematic' });
    },
  };
}
