import { journeyToGeoJSON } from '../core/journey.js';
import { formatYear } from '../core/commons.js';
import { setJourney, setJourneyProgress, fitTo } from '../map/map.js';
import { el } from './dom.js';
import { sourceGroupsEl } from './sources.js';
import { getSheet, setSheet, isMobile } from './sheet.js';

const STEP_MS = 3500;
const PROBABLE_JOURNEY_NOTE = '교회가 공식적으로 정한 위치는 없습니다. 지도의 점은 학자들이 제안한 후보지입니다.';
const NO_COORD_NOTE = '위치 미상 — 지도에는 표시되지 않습니다.';

const isTyping = (t) =>
  !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
const isActivatable = (t) => !!t && ['BUTTON', 'A', 'SUMMARY'].includes(t.tagName);

/**
 * Journey playback: draws the route (faint) and the part reached so far (solid), steps through
 * stops with a caption, and keeps the place detail in sync. Driven by store.selectedJourneyId/step.
 */
export function renderPlayer(root, ds, index, store, map) {
  const eventById = new Map(ds.events.map(e => [e.id, e]));
  const colorById = new Map(ds.collections.map(c => [c.id, c.color]));

  const title = el('div', { class: 'pl-title' });
  const closeBtn = el('button', { class: 'pl-btn pl-close', type: 'button', text: '닫기 ×', 'aria-label': '여정 닫기' });
  const warn = el('p', { class: 'pl-warn' });
  const stopName = el('div', { class: 'pl-stop' });
  const meta = el('div', { class: 'pl-meta' });
  const noteEl = el('p', { class: 'pl-note' });
  const certEl = el('p', { class: 'pl-cert' });
  const caption = el('div', { class: 'pl-caption', 'aria-live': 'polite' }, [warn, stopName, meta, noteEl, certEl]);
  const prevBtn = el('button', { class: 'pl-btn', type: 'button', text: '◀ 이전' });
  const playBtn = el('button', { class: 'pl-btn pl-play', type: 'button', text: '▶ 재생' });
  const nextBtn = el('button', { class: 'pl-btn', type: 'button', text: '다음 ▶' });
  const counter = el('span', { class: 'pl-count' });
  const controls = el('div', { class: 'pl-controls' }, [prevBtn, playBtn, nextBtn, counter, closeBtn]);
  const srcBody = el('div', { class: 'pl-sources__body' });
  const srcBox = el('details', { class: 'pl-sources' }, [el('summary', { text: '여정 출처' }), srcBody]);
  const card = el('section', { class: 'pl-card', 'aria-label': '여정 재생' }, [title, caption, controls, srcBox]);
  root.replaceChildren(card);
  card.hidden = true;

  let journey = null;
  let timer = null;
  let appliedStep = -1;

  const lastStep = () => (journey ? journey.stops.length - 1 : 0);
  const mapPadding = () => {
    const pl = card.offsetHeight + 24;
    if (!isMobile()) return { top: 60, left: 40, right: 40, bottom: pl + 30 };
    const sheet = document.getElementById('sidebar').offsetHeight;
    return { top: 50, left: 30, right: 30, bottom: sheet + pl };
  };

  function pause() {
    if (timer) clearInterval(timer);
    timer = null;
    playBtn.textContent = '▶ 재생';
    playBtn.setAttribute('aria-pressed', 'false');
  }

  function play() {
    if (!journey) return;
    if (isMobile() && getSheet() === 'full') setSheet('half');
    if (store.get().step >= lastStep()) store.set({ step: 0 });
    playBtn.textContent = '❚❚ 일시정지';
    playBtn.setAttribute('aria-pressed', 'true');
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      const { step } = store.get();
      if (step >= lastStep()) { pause(); return; }
      store.set({ step: step + 1 });
      if (step + 1 >= lastStep()) pause();
    }, STEP_MS);
  }

  const togglePlay = () => (timer ? pause() : play());
  const goto = (n) => { if (journey) store.set({ step: Math.max(0, Math.min(lastStep(), n)) }); };

  prevBtn.addEventListener('click', () => { pause(); goto(store.get().step - 1); });
  nextBtn.addEventListener('click', () => { pause(); goto(store.get().step + 1); });
  playBtn.addEventListener('click', togglePlay);
  closeBtn.addEventListener('click', () => store.set({ selectedJourneyId: null, step: 0 }));

  document.addEventListener('keydown', (e) => {
    if (!journey || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      pause();
      goto(store.get().step + (e.key === 'ArrowRight' ? 1 : -1));
    } else if (e.key === ' ' && !isActivatable(e.target)) {
      e.preventDefault();
      togglePlay();
    }
  });

  function renderCaption(step) {
    const stop = journey.stops[step];
    const place = index.placeById.get(stop.placeId);
    const ev = stop.eventId ? eventById.get(stop.eventId) : null;
    warn.textContent = journey.certainty === 'probable' && journey.collection === 'bom' ? PROBABLE_JOURNEY_NOTE : '';
    warn.hidden = !warn.textContent;
    stopName.textContent = place ? place.nameKo : stop.placeId;
    const bits = [];
    if (ev) {
      bits.push(ev.title);
      if (ev.refs && ev.refs.length) bits.push(ev.refs.join(' · '));
      bits.push(formatYear(ev.year, ev.circa));
    }
    meta.textContent = bits.join(' · ');
    meta.hidden = !bits.length;
    noteEl.textContent = stop.note || '';
    noteEl.hidden = !stop.note;
    let cert = '';
    if (place && (place.certainty === 'probable' || place.certainty === 'unknown')) {
      cert = place.certaintyNote || (place.certainty === 'unknown' ? NO_COORD_NOTE : '');
    } else if (place && !place.coord) {
      cert = NO_COORD_NOTE;
    }
    certEl.textContent = cert;
    certEl.hidden = !cert;
    counter.textContent = `${step + 1} / ${journey.stops.length}`;
    prevBtn.disabled = step <= 0;
    nextBtn.disabled = step >= lastStep();
  }

  function applyStep(step, { fly }) {
    appliedStep = step;
    renderCaption(step);
    setJourneyProgress(map, journeyToGeoJSON(journey, index.placeById, step));
    const place = index.placeById.get(journey.stops[step].placeId);
    if (place && store.get().selectedPlaceId !== place.id) store.set({ selectedPlaceId: place.id });
    if (fly && place && place.coord) {
      map.flyTo({ center: place.coord, zoom: Math.max(map.getZoom(), 6), padding: mapPadding(), essential: true });
    }
  }

  function open(j) {
    journey = j;
    title.textContent = j.title;
    const srcEl = sourceGroupsEl(j.sources, 'd-sources');
    srcBody.replaceChildren(...(srcEl ? [srcEl] : []));
    srcBox.hidden = !srcEl;
    srcBox.open = false;
    card.hidden = false;
    document.documentElement.dataset.journey = 'true';
    const color = colorById.get(j.collection) || '#111111';
    setJourney(map, journeyToGeoJSON(j, index.placeById), color,
      { progressFc: journeyToGeoJSON(j, index.placeById, 0) });
    const coords = j.stops.map(s => index.placeById.get(s.placeId)).filter(p => p && p.coord).map(p => p.coord);
    // Let the layout (player height, sheet) settle before computing padding.
    requestAnimationFrame(() => fitTo(map, coords, { padding: mapPadding() }));
    applyStep(Math.min(store.get().step, lastStep()), { fly: false });
  }

  function close() {
    pause();
    journey = null;
    appliedStep = -1;
    card.hidden = true;
    delete document.documentElement.dataset.journey;
    setJourney(map, null);
  }

  let lastId = null;
  function onState(state) {
    if (state.selectedJourneyId !== lastId) {
      lastId = state.selectedJourneyId;
      if (journey) close();
      const j = lastId && index.journeyById.get(lastId);
      if (j) open(j);
      return;
    }
    if (journey && state.step !== appliedStep) {
      const step = Math.max(0, Math.min(lastStep(), state.step));
      if (step !== state.step) { store.set({ step }); return; }
      applyStep(step, { fly: true });
    }
  }
  store.subscribe(onState);
  onState(store.get());
}
