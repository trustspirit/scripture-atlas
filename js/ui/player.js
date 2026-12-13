import { journeyToGeoJSON } from '../core/journey.js';
import { formatYear } from '../core/commons.js';
import { setJourney, setJourneyProgress, setJourneyCurrent, fitTo } from '../map/map.js';
import { el } from './dom.js';
import { icon } from './icons.js';
import { photoFigure } from './photo.js';
import { mapPadding } from './layout.js';
import { isMobile } from './sheet.js';

const STEP_MS = 3500;
const PROBABLE_JOURNEY_NOTE = '교회가 공식적으로 정한 위치는 없습니다. 지도의 점은 학자들이 제안한 후보지입니다.';
const NO_COORD_NOTE = '위치 미상 — 지도에는 표시되지 않습니다.';
const MODE_KICKER = { land: '걸어서', sea: '배로', river: '강으로' };

const isTyping = (t) =>
  !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
// Space on these already means something (press, or a slider step), so it must not toggle playback.
const isActivatable = (t) => !!t && (['BUTTON', 'A', 'SUMMARY'].includes(t.tagName) || t.getAttribute('role') === 'slider');

/**
 * Journey drawing + playback. A selected journey is drawn in its colour; with the player open the
 * route turns grey and the part reached so far is drawn in colour, the current stop ringed.
 * Driven by store.selectedJourneyId / step / player.
 */
export function renderPlayer(root, ds, index, store, map) {
  const eventById = new Map(ds.events.map(e => [e.id, e]));
  const colorById = new Map(ds.collections.map(c => [c.id, c.color]));

  // ---- "now" panel ----
  const kicker = el('div', { class: 'now__kicker' });
  const warn = el('p', { class: 'now__warn' });
  const count = el('span', { class: 'now__num num' });
  const stopName = el('span', { class: 'now__name' });
  const evTitle = el('div', { class: 'now__ev' });
  const noteEl = el('p', { class: 'now__note' });
  const refsEl = el('div', { class: 'now__refs' });
  const certEl = el('p', { class: 'now__cert' });
  const cardBtn = el('button', { class: 'now__card', type: 'button', text: '장소 카드 보기' });
  const photoSlot = el('div', { class: 'now__photo' });
  const text = el('div', { class: 'now__text' }, [
    warn, el('h2', { class: 'now__h' }, [count, stopName]), evTitle, noteEl, refsEl, certEl, cardBtn,
  ]);
  const now = el('div', { class: 'now', 'aria-live': 'polite' }, [kicker, el('div', { class: 'now__body' }, [text, photoSlot])]);

  // ---- stop strip + controls ----
  const strip = el('ol', { class: 'strip', 'aria-label': '정거장' });
  const stripBox = el('div', { class: 'strip-box' }, [strip]);
  const prevBtn = el('button', { class: 'pl-btn', type: 'button', 'aria-label': '이전 정거장' }, [icon('prev'), el('span', { class: 'pl-btn__t', text: '이전' })]);
  const playLabel = el('span', { class: 'pl-btn__t' });
  const playBtn = el('button', { class: 'pl-btn pl-play', type: 'button' }, [el('span', { class: 'pl-play__ic' }), playLabel]);
  const nextBtn = el('button', { class: 'pl-btn', type: 'button', 'aria-label': '다음 정거장' }, [el('span', { class: 'pl-btn__t', text: '다음' }), icon('next')]);
  const titleEl = el('b', { class: 'pl-title' });
  const legend = el('span', { class: 'pl-legend' });
  const info = el('div', { class: 'pl-info' }, [titleEl, legend]);
  const closeBtn = el('button', { class: 'pl-btn pl-close', type: 'button', 'aria-label': '재생 끝내기' }, [el('span', { class: 'pl-btn__t', text: '재생 끝내기' }), icon('close')]);
  const controls = el('div', { class: 'pl-controls' }, [prevBtn, playBtn, nextBtn, info, closeBtn]);
  const track = el('div', { class: 'track' }, [stripBox, controls]);
  const card = el('section', { class: 'player', 'aria-label': '여정 재생' }, [now, track]);
  root.replaceChildren(card);

  let journey = null;
  let timer = null;
  let appliedStep = -1;
  let appliedPlayer = false;

  const lastStep = () => (journey ? journey.stops.length - 1 : 0);

  function setPlayUi(on) {
    playLabel.textContent = on ? '일시정지' : '재생';
    playBtn.querySelector('.pl-play__ic').replaceChildren(icon(on ? 'pause' : 'play'));
    playBtn.setAttribute('aria-pressed', String(on));
    playBtn.setAttribute('aria-label', on ? '일시정지' : '재생');
  }

  function pause() {
    if (timer) clearInterval(timer);
    timer = null;
    setPlayUi(false);
  }

  function play() {
    if (!journey) return;
    if (store.get().step >= lastStep()) store.set({ step: 0 });
    setPlayUi(true);
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      const { step } = store.get();
      if (step >= lastStep()) { pause(); return; }
      store.set({ step: step + 1 });
      if (step + 1 >= lastStep()) pause();
    }, STEP_MS);
  }

  const togglePlay = () => {
    if (!store.get().player) { store.set({ player: true }); return; } // opening the player starts playback
    if (timer) pause(); else play();
  };
  const goto = (n) => { if (journey) store.set({ step: Math.max(0, Math.min(lastStep(), n)) }); };

  prevBtn.addEventListener('click', () => { pause(); goto(store.get().step - 1); });
  nextBtn.addEventListener('click', () => { pause(); goto(store.get().step + 1); });
  playBtn.addEventListener('click', togglePlay);
  closeBtn.addEventListener('click', () => store.set({ player: false }));
  cardBtn.addEventListener('click', () => {
    const stop = journey && journey.stops[store.get().step];
    if (stop) store.set({ player: false, selectedPlaceId: stop.placeId });
  });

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

  function renderStrip(step) {
    const color = colorById.get(journey.collection) || '#111';
    const n = journey.stops.length;
    const last = n - 1;
    strip.style.setProperty('--n', String(Math.max(1, last)));
    strip.replaceChildren(...journey.stops.map((s, i) => {
      const p = index.placeById.get(s.placeId);
      const state = i < step ? 'done' : i === step ? 'cur' : 'todo';
      const b = el('button', {
        class: `st st--${state}${i === 0 ? ' st--start' : ''}${i === last ? ' st--end' : ''}`,
        type: 'button', style: `--c:${color};--i:${i}`, 'aria-current': i === step ? 'step' : 'false',
        'aria-label': `${i + 1}. ${p ? p.nameKo : s.placeId}`,
      }, [
        el('span', { class: 'st__n num', text: String(i + 1) }),
        el('span', { class: 'st__nm', text: p ? p.nameKo : s.placeId }),
      ]);
      b.addEventListener('click', () => { pause(); goto(i); });
      return el('li', { class: `st-li st-li--${i < step ? 'done' : 'todo'}`, style: `--c:${color};--i:${i}` }, [b]);
    }));
    const cur = strip.children[step];
    if (cur) {
      // Keep the current stop visible in the horizontally scrolling strip (phones).
      const box = stripBox;
      const left = cur.offsetLeft - box.clientWidth / 2 + cur.offsetWidth / 2;
      if (box.scrollWidth > box.clientWidth) box.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
    }
  }

  function renderNow(step) {
    const stop = journey.stops[step];
    const place = index.placeById.get(stop.placeId);
    const prev = step > 0 ? index.placeById.get(journey.stops[step - 1].placeId) : null;
    const ev = stop.eventId ? eventById.get(stop.eventId) : null;
    const last = lastStep();
    const how = step > 0 && journey.stops[step - 1].mode ? ` ${MODE_KICKER[journey.stops[step - 1].mode] || ''}` : '';
    kicker.textContent = step === 0 ? '출발' : `${prev ? prev.nameKo : ''}에서${how} 이동${step === last ? ' · 도착' : ''}`;
    warn.textContent = journey.certainty === 'probable' && journey.collection === 'bom' ? PROBABLE_JOURNEY_NOTE : '';
    warn.hidden = !warn.textContent;
    count.textContent = `${step + 1}/${journey.stops.length}`;
    stopName.textContent = place ? place.nameKo : stop.placeId;
    evTitle.textContent = ev ? `${ev.title} · ${formatYear(ev.year, ev.circa)}` : '';
    evTitle.hidden = !ev;
    noteEl.textContent = stop.note || (ev && ev.text) || '';
    noteEl.hidden = !noteEl.textContent;
    refsEl.replaceChildren(...((ev && ev.refs) || []).map(r => el('span', { class: 'pc-ref', text: r })));
    refsEl.hidden = !refsEl.children.length;
    let cert = '';
    if (place && (place.certainty === 'probable' || place.certainty === 'unknown')) {
      cert = place.certaintyNote || (place.certainty === 'unknown' ? NO_COORD_NOTE : '');
    } else if (place && !place.coord) {
      cert = NO_COORD_NOTE;
    }
    certEl.textContent = cert;
    certEl.hidden = !cert;
    cardBtn.hidden = !place;
    const photo = place && place.photos && place.photos[0];
    photoSlot.replaceChildren(...[photoFigure(photo, { frameWidth: isMobile() ? 96 : 160, shape: 'square', caption: 'credit' })].filter(Boolean));
    photoSlot.hidden = !photo;
    prevBtn.disabled = step <= 0;
    nextBtn.disabled = step >= last;
  }

  const routeFc = () => journeyToGeoJSON(journey, index.placeById);

  function drawRoute(playerOpen) {
    const color = colorById.get(journey.collection) || '#111111';
    setJourney(map, routeFc(), color, playerOpen ? { progressFc: journeyToGeoJSON(journey, index.placeById, store.get().step) } : {});
  }

  function fitJourney() {
    const coords = journey.stops.map(s => index.placeById.get(s.placeId)).filter(p => p && p.coord).map(p => p.coord);
    // Let the layout (panels, sheet) settle before measuring the free map area.
    requestAnimationFrame(() => requestAnimationFrame(() => fitTo(map, coords, { padding: mapPadding() })));
  }

  function applyStep(step, { fly }) {
    appliedStep = step;
    const { player } = store.get();
    if (player) {
      renderNow(step);
      renderStrip(step);
      setJourneyProgress(map, journeyToGeoJSON(journey, index.placeById, step));
    }
    const place = index.placeById.get(journey.stops[step].placeId);
    setJourneyCurrent(map, player && place && place.coord ? place.coord : null);
    if (fly && place && place.coord) {
      map.flyTo({ center: place.coord, zoom: Math.max(map.getZoom(), 6), padding: mapPadding(), essential: true });
    }
  }

  function open(j) {
    journey = j;
    const color = colorById.get(j.collection) || '#111';
    titleEl.textContent = j.title;
    const dashed = journeyToGeoJSON(j, index.placeById).features.some(f => f.properties.dashed);
    legend.replaceChildren(...(dashed ? [el('span', { class: 'dash', style: `--c:${color}`, 'aria-hidden': 'true' }), el('span', { text: '추정 구간' })] : []));
    appliedPlayer = !!store.get().player;
    drawRoute(appliedPlayer);
    fitJourney();
    applyStep(Math.min(store.get().step, lastStep()), { fly: false });
  }

  function close() {
    pause();
    journey = null;
    appliedStep = -1;
    setJourney(map, null);
  }

  let lastId = null;
  function onState(state) {
    if (state.selectedJourneyId !== lastId) {
      lastId = state.selectedJourneyId;
      if (journey) close();
      const j = lastId && index.journeyById.get(lastId);
      if (j) open(j);
      if (j && state.player) play();
      return;
    }
    if (!journey) return;
    if (!!state.player !== appliedPlayer) {
      appliedPlayer = !!state.player;
      drawRoute(appliedPlayer);
      applyStep(Math.min(state.step, lastStep()), { fly: false });
      fitJourney();
      if (appliedPlayer) play(); else pause();
      return;
    }
    if (state.step !== appliedStep) {
      const step = Math.max(0, Math.min(lastStep(), state.step));
      if (step !== state.step) { store.set({ step }); return; }
      applyStep(step, { fly: true });
    }
  }
  setPlayUi(false);
  store.subscribe(onState);
  onState(store.get());
}
