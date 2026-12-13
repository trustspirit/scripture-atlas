// Switching between the world map and the Book of Mormon schematic: cross-fade, focus and
// announcement, URL hash + browser history, the one-time explainer and the Lehi bridge panel.
import { parseHash, hashFor } from '../core/hash.js';
import { settleInitial } from '../core/surface.js';
import { el } from './dom.js';
import { icon } from './icons.js';

const INTRO_KEY = 'scripture-atlas.schematic-intro.v1';
// Owner correction (2026-12-14): the places are not "unset by the Church" — their real locations are
// not known, and the Church takes no position on specific geography (주제 및 질문 「몰몬경의 지리」).
const INTRO_TEXT = '몰몬경 미 대륙 장소는 실제 위치가 알려져 있지 않아, 본문의 묘사로 그린 개략도에서 보여 드립니다. 교회는 구체적인 지리적 위치에 대해 어떤 입장도 취하지 않습니다.';
const ANNOUNCE = { schematic: '몰몬경 개략도로 전환됨', map: '세계 지도로 전환됨' };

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
  const intro = el('div', { class: 'sch-banner sch-banner--intro', role: 'note' }, [el('p', { text: INTRO_TEXT }), introBtn]);
  introBtn.addEventListener('click', () => { rememberIntro(); intro.remove(); view.render(); });

  const arrival = sch.arrival;
  const backBtn = el('button', { class: 'sch-bridge__back', type: 'button' }, [el('span', { text: '← 세계 지도로' })]);
  const bridge = el('div', { class: 'sch-banner sch-bridge' }, [
    el('p', {}, [
      el('b', { text: '바다를 건너 약속의 땅에 도착' }),
      el('span', { text: ` · ${arrival ? `${arrival.note}, ${arrival.refs.join('; ')}` : ''}` }),
    ]),
    backBtn,
  ]);
  backBtn.addEventListener('click', () => {
    const j = arrival && index.journeyById.get(arrival.journeyId);
    if (!j) { store.set({ surface: 'map', bridge: null }); return; }
    store.set({ surface: 'map', bridge: null, selectedJourneyId: j.id, step: j.stops.length - 1, player: true, playerHold: true, selectedPlaceId: null });
  });

  function renderBanners(s) {
    const kids = [];
    if (s.surface === 'schematic' && !seenIntro()) kids.push(intro);
    if (s.surface === 'schematic' && s.bridge) kids.push(bridge);
    view.banners.replaceChildren(...kids);
  }

  // ---------- switching ----------
  let applied = null;
  let fromHistory = false;
  function applySurface(s, { initial = false } = {}) {
    const prev = applied;
    applied = s.surface;
    html.dataset.surface = s.surface;
    html.classList.toggle('surface-instant', initial || reducedMotion());
    if (prev === 'schematic' && s.surface !== 'schematic' && !seenIntro()) rememberIntro();
    if (s.surface === 'schematic') view.render();
    else map.resize();
    if (initial) return;
    live.textContent = ANNOUNCE[s.surface];
    const target = s.surface === 'schematic' ? view.heading : mapHeading;
    target.focus({ preventScroll: true });
    if (s.surface === 'schematic' && s.bridge) view.playArrival();
  }

  // ---------- URL hash + history ----------
  function syncHash(s, surfaceChanged) {
    const h = hashFor(s);
    const cur = location.hash === '#' ? '' : location.hash;
    if (h === cur) return;
    const url = h || `${location.pathname}${location.search}`;
    if (surfaceChanged && !fromHistory) history.pushState({ surface: s.surface }, '', url);
    else history.replaceState({ surface: s.surface }, '', url);
  }
  addEventListener('popstate', () => {
    const h = parseHash(location.hash);
    fromHistory = true;
    store.set({
      surface: h.surface,
      selectedPlaceId: h.placeId && index.placeById.has(h.placeId) ? h.placeId : null,
      selectedJourneyId: h.journeyId && index.journeyById.has(h.journeyId) ? h.journeyId : null,
      player: false, step: 0, bridge: null,
    });
    const fix = settleInitial(store.get(), ctx);
    if (fix) store.set(fix);
    fromHistory = false;
  });

  let lastKeys = null;
  store.subscribe((s) => {
    const changed = s.surface !== applied;
    // The Lehi landfall (ship + banner) lasts only while the bridge state is on the schematic.
    if (view.hasArrival() && (s.surface !== 'schematic' || !s.bridge)) view.endArrival();
    if (changed) applySurface(s);
    renderBanners(s);
    const keys = [s.surface, s.selectedPlaceId, s.selectedJourneyId].join('|');
    if (keys !== lastKeys) { syncHash(s, changed); lastKeys = keys; }
  });
  const s0 = store.get();
  applySurface(s0, { initial: true });
  renderBanners(s0);
  lastKeys = [s0.surface, s0.selectedPlaceId, s0.selectedJourneyId].join('|');
  history.replaceState({ surface: s0.surface }, '', hashFor(s0) || `${location.pathname}${location.search}`);
}
