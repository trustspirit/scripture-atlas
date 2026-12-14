import { journeyToGeoJSON, journeySegments, legHowKo, formatSteps, mergeBadges } from '../core/journey.js';
import { formatYear } from '../core/commons.js';
import {
  setJourney, setJourneyCurrent, setJourneyBadges, setPlaceFocus, setRouteLegend, onJourneyStopClick, fitTo, relativePadding,
  setCrossing, setJourneyTravel,
} from '../map/map.js';
import { arrivalOf, bridgePhases, bridgeNext, IDLE, cancelsSailing, fadeAt } from '../core/bridge.js';
import { smoothPath, pointAlong } from '../core/path.js';
import { createTravel } from './travel.js';
import { isSchematicJourney } from '../core/schematic.js';
import { el, refEl } from './dom.js';
import { icon } from './icons.js';
import { photoFigure } from './photo.js';
import { mapPadding } from './layout.js';
import { isMobile } from './sheet.js';

const FIRST_MS = 2000; // pause on the first stop before autoplay moves on
const DWELL_MS = 1800; // reading time at each stop after the travel animation ends
const APPROX_NOTE = '경로는 대략적인 묘사입니다.';
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const PROBABLE_JOURNEY_NOTE = '교회가 공식적으로 정한 위치는 없습니다. 지도의 점은 학자들이 제안한 후보지입니다.';
const NO_COORD_NOTE = '위치 미상 — 지도에는 표시되지 않습니다.';

const isTyping = (t) =>
  !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
// Space on these already means something (press, or a slider step), so it must not toggle playback.
const isActivatable = (t) => !!t && (['BUTTON', 'A', 'SUMMARY'].includes(t.tagName) || t.getAttribute('role') === 'slider');

/**
 * Journey drawing + playback. A selected journey is drawn in its colour; with the player open the
 * route turns grey and the part reached so far is drawn in colour, the current stop ringed.
 * Driven by store.selectedJourneyId / step / player.
 */
export function renderPlayer(root, ds, index, store, map, { schematic = null, sch = null } = {}) {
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
  const quoteEl = el('p', { class: 'now__quote' });
  // Last stop of a journey that crosses the sea (Lehi, …): it continues on the Book of Mormon schematic.
  const bridgeBtn = el('button', { class: 'now__bridge', type: 'button' }, [el('span', { text: '바다를 건너 — 개략도에서 이어 보기 →' })]);
  const photoSlot = el('div', { class: 'now__photo' });
  const text = el('div', { class: 'now__text' }, [warn, evTitle, noteEl, quoteEl, refsEl, certEl, cardBtn]);
  // Head (which stop, from where): on phones it is what the peeking sheet shows above the controls.
  const head = el('div', { class: 'now__head sheet-drag', 'aria-live': 'polite' }, [kicker, el('h2', { class: 'now__h' }, [count, stopName])]);
  const now = el('div', { class: 'now' }, [el('div', { class: 'now__body' }, [text, photoSlot])]);

  // ---- stop strip + controls ----
  const strip = el('ol', { class: 'strip', 'aria-label': '정거장' });
  const stripBox = el('div', { class: 'strip-box' }, [strip]);
  const prevBtn = el('button', { class: 'pl-btn', type: 'button', 'aria-label': '이전 정거장' }, [icon('prev'), el('span', { class: 'pl-btn__t', text: '이전' })]);
  const playLabel = el('span', { class: 'pl-btn__t' });
  const playBtn = el('button', { class: 'pl-btn pl-play', type: 'button' }, [el('span', { class: 'pl-play__ic' }), playLabel]);
  const nextBtn = el('button', { class: 'pl-btn', type: 'button', 'aria-label': '다음 정거장' }, [el('span', { class: 'pl-btn__t', text: '다음' }), icon('next')]);
  const titleEl = el('b', { class: 'pl-title' });
  const legend = el('span', { class: 'pl-legend' });
  const approxEl = el('span', { class: 'pl-approx', text: APPROX_NOTE });
  const info = el('div', { class: 'pl-info' }, [titleEl, legend, approxEl]);
  const closeBtn = el('button', { class: 'pl-btn pl-close', type: 'button', 'aria-label': '재생 끝내기' }, [el('span', { class: 'pl-btn__t', text: '재생 끝내기' }), icon('close')]);
  // The way on over the sea (last stop of Lehi's journey) sits with the controls: never below the fold.
  const controls = el('div', { class: 'pl-controls peek-end' }, [el('div', { class: 'pl-btns' }, [prevBtn, playBtn, nextBtn]), bridgeBtn, info, closeBtn]);
  const card = el('section', { class: 'player', 'aria-label': '여정 재생' }, [head, controls, now, stripBox]);
  root.replaceChildren(card);

  let journey = null;
  let segs = [];
  let playing = false;
  let timer = 0;
  let appliedStep = -1;
  let appliedPlayer = false;
  let lastTravelMs = 0;
  let onSchematic = false;
  // the open journey is drawn on the schematic, not the map
  let bridgeTimer = 0; // pending switch to the schematic after the ship sails off
  let bridgeSeq = IDLE; // core/bridge.js sequence: sail → zoom → arrive
  let sailRaf = 0;
  let crossingFor = null; // journey id whose crossing is drawn on the map
  let legendNow = null; // route legend of the open journey (the crossing adds "경로 미상")
  const travel = createTravel(map, { reducedMotion });

  const lastStep = () => (journey ? journey.stops.length - 1 : 0);

  function setPlayUi(on) {
    playLabel.textContent = on ? '일시정지' : '재생';
    playBtn.querySelector('.pl-play__ic').replaceChildren(icon(on ? 'pause' : 'play'));
    playBtn.setAttribute('aria-pressed', String(on));
    playBtn.setAttribute('aria-label', on ? '일시정지' : '재생');
  }

  function pause() {
    clearTimeout(timer);
    timer = 0;
    playing = false;
    setPlayUi(false);
  }

  // Autoplay waits for each leg's travel animation, then a short dwell, before moving on.
  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(advance, ms);
  }

  function advance() {
    timer = 0;
    if (!journey || !playing) return;
    const { step } = store.get();
    if (step >= lastStep()) { pause(); return; }
    store.set({ step: step + 1 });
    if (!playing) return; // something in between paused playback
    if (store.get().step >= lastStep()) pause();
    else schedule(lastTravelMs + DWELL_MS);
  }

  function play() {
    if (!journey) return;
    if (store.get().step >= lastStep()) store.set({ step: 0 });
    playing = true;
    setPlayUi(true);
    schedule(FIRST_MS);
  }

  const togglePlay = () => {
    if (!store.get().player) { store.set({ player: true }); return; } // opening the player starts playback
    if (playing) pause(); else play();
  };
  const goto = (n) => { if (journey) store.set({ step: Math.max(0, Math.min(lastStep(), n)) }); };

  prevBtn.addEventListener('click', () => { pause(); goto(store.get().step - 1); });
  nextBtn.addEventListener('click', () => { pause(); goto(store.get().step + 1); });
  playBtn.addEventListener('click', togglePlay);
  closeBtn.addEventListener('click', () => store.set({ player: false }));
  const SAIL_MS = 2600;
  function stopSailing() {
    clearTimeout(bridgeTimer);
    bridgeTimer = 0;
    if (sailRaf) cancelAnimationFrame(sailRaf);
    sailRaf = 0;
  }
  function clearCrossing() {
    if (!crossingFor) return;
    crossingFor = null;
    setCrossing(map, null);
  }
  /**
   * The ship sails off from the last stop out to open sea and fades away along a dotted line that fades
   * too (route and landing unknown: the label, legend and note say so; it never reaches a coast) while
   * the camera follows. The zoom-through into the schematic then continues the story. Returns ms.
   */
  function sail(a) {
    const coords = smoothPath(a.crossing, 10);
    const color = colorOf();
    crossingFor = journey.id;
    setJourneyTravel(map, undefined, null); // the ship leaves the port marker for the crossing
    if (legendNow) setRouteLegend(map, { ...legendNow, unknown: true });
    certEl.textContent = a.crossingNote;
    certEl.hidden = false;
        map.easeTo({ center: coords[Math.floor(coords.length * 0.6)], zoom: Math.min(map.getZoom(), isMobile() ? 2.6 : 3.4), padding: mapPadding(), duration: SAIL_MS, essential: true });
    const label = a.crossingLabel;
    const t0 = performance.now();
    const tick = (now) => {
      const u = Math.min(1, (now - t0) / SAIL_MS);
      const f = 0.5 - Math.cos(Math.PI * u) / 2;
      const p = pointAlong(coords, f);
      setCrossing(map, { coords, color, label, ship: { coord: p.coord, bearing: p.bearing, opacity: fadeAt(f) } });
      sailRaf = u < 1 ? requestAnimationFrame(tick) : 0;
    };
    setCrossing(map, { coords, color, label, ship: { coord: coords[0], bearing: 120 } });
    sailRaf = requestAnimationFrame(tick);
    return SAIL_MS;
  }
  bridgeBtn.addEventListener('click', () => {
    if (!journey) return;
    pause();
    stopSailing();
    const a = arrivalOf(sch, journey.id);
    if (!a) return;
    const id = journey.id;
    bridgeSeq = bridgeNext(IDLE, { type: 'start', journeyId: id, phases: bridgePhases(a, { reduced: reducedMotion() }) });
    // Zoom-through into the schematic (js/ui/surface.js), where the landfall plays.
    const cross = () => {
      const st = store.get();
      // Only continue if nothing else was chosen while the ship sailed.
      if (bridgeSeq.journeyId !== id || bridgeSeq.phase !== 'zoom' || st.selectedJourneyId !== id || st.surface !== 'map') return;
      store.set({ surface: 'schematic', bridge: id, selectedJourneyId: null, player: false, step: 0 });
    };
    if (bridgeSeq.phase === 'sail') {
      const ms = sail(a);
      bridgeTimer = setTimeout(() => {
        bridgeTimer = 0;
        bridgeSeq = bridgeNext(bridgeSeq, { type: 'done', phase: 'sail' });
        cross();
      }, ms);
    } else cross();
  });
  cardBtn.addEventListener('click', () => {
    const stop = journey && journey.stops[store.get().step];
    if (stop) store.set({ player: false, selectedPlaceId: stop.placeId });
  });

  document.addEventListener('keydown', (e) => {
    if (!journey || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (e.target.closest?.('canvas')) return; // the focused map pans with the arrows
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
    // Names run level (d1), alternating below and above the line; when stops are close only every
    // `every`-th is named (plus the current stop and both ends) — the rest on hover and in the list.
    const slot = (strip.clientWidth || 600) / Math.max(1, last);
    const every = Math.max(1, Math.ceil(92 / (2 * slot)));
    strip.replaceChildren(...journey.stops.map((s, i) => {
      const p = index.placeById.get(s.placeId);
      const state = i < step ? 'done' : i === step ? 'cur' : 'todo';
      const named = i % every === 0 || i === step || i === 0 || i === last;
      const up = Math.floor(i / every) % 2 === 1;
      const b = el('button', {
        class: `st st--${state}${i === 0 ? ' st--start' : ''}${i === last ? ' st--end' : ''}${named ? '' : ' st--quiet'}${up ? ' st--up' : ''}`,
        type: 'button', style: `--c:${color};--i:${i}`, 'aria-current': i === step ? 'step' : 'false',
        'aria-label': `${i + 1}. ${p ? p.nameKo : s.placeId}`,
      }, [
        el('span', { class: 'st__n num', text: String(i + 1) }),
        el('span', { class: 'st__nm', text: p ? p.nameKo : s.placeId }),
      ]);
      b.addEventListener('click', () => { pause(); goto(i); });
      // Schematic journeys: the text-given duration of the leg to the next stop ("8일").
      const dur = i < last && s.duration ? el('span', { class: `st-dur${i < step ? ' st-dur--done' : ''}`, text: s.duration }) : null;
      return el('li', { class: `st-li st-li--${i < step ? 'done' : 'todo'}`, style: `--c:${color};--i:${i}` }, [b, dur]);
    }));
    const cur = strip.children[step];
    if (cur) {
      // Keep the current stop visible in the horizontally scrolling strip (phones).
      const box = stripBox;
      const left = cur.offsetLeft - box.clientWidth / 2 + cur.offsetWidth / 2;
      if (isMobile() && box.scrollWidth > box.clientWidth) box.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
      else if (!isMobile()) box.scrollLeft = 0; // desktop: the strip fits; never shift it under its left edge
    }
  }

  function renderNow(step) {
    const stop = journey.stops[step];
    const place = index.placeById.get(stop.placeId);
    const prev = step > 0 ? index.placeById.get(journey.stops[step - 1].placeId) : null;
    const ev = stop.eventId ? eventById.get(stop.eventId) : null;
    const last = lastStep();
    const word = step > 0 ? legHowKo(journey.stops[step - 1]) : '';
    const how = word ? ` ${word}` : '';
    const from = step > 0 ? journey.stops[step - 1] : null;
    const legNote = from ? [from.duration, from.legNote].filter(Boolean).join(' · ') : '';
    kicker.textContent = step === 0 ? '출발' : `${prev ? prev.nameKo : ''}에서${how} 이동${legNote ? ` · ${legNote}` : ''}${step === last ? ' · 도착' : ''}`;
    warn.textContent = journey.certainty === 'probable' && journey.collection === 'bom' ? PROBABLE_JOURNEY_NOTE : '';
    quoteEl.replaceChildren(...(from && from.legQuote ? [el('span', { text: `“${from.legQuote}” ` }), from.legRef ? refEl(from.legRef) : null].filter(Boolean) : []));
    quoteEl.hidden = !quoteEl.children.length;
    bridgeBtn.hidden = !(arrivalOf(sch, journey.id) && step === last && store.get().surface === 'map');
    warn.hidden = !warn.textContent;
    count.textContent = `${step + 1}/${journey.stops.length}`;
    stopName.textContent = place ? place.nameKo : stop.placeId;
    evTitle.textContent = ev ? `${ev.title} · ${formatYear(ev.year, ev.circa)}` : '';
    evTitle.hidden = !ev;
    noteEl.textContent = stop.note || (ev && ev.text) || '';
    noteEl.hidden = !noteEl.textContent;
    refsEl.replaceChildren(...((ev && ev.refs) || stop.refs || []).map(r => refEl(r)));
    refsEl.hidden = !refsEl.children.length;
    let cert = '';
    if (onSchematic) {
      const node = sch && sch.nodes.find(n => n.placeId === stop.placeId);
      cert = node && node.disputed ? '위치 추정 — 개략도의 자리는 본문 해석입니다.' : '';
    } else if (place && (place.certainty === 'probable' || place.certainty === 'unknown')) {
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

  const colorOf = () => colorById.get(journey.collection) || '#111111';

  function drawRoute(playerOpen) {
    setJourney(map, journeyToGeoJSON(journey, index.placeById), colorOf(),
      playerOpen ? { progressFc: { type: 'FeatureCollection', features: [] } } : {});
  }

  /** Numbered markers grouped by place ("1·5" for a place visited twice), and the dimming focus. */
  function drawStops(step, playerOpen) {
    const last = lastStep();
    const groups = new Map();
    journey.stops.forEach((s, i) => {
      const p = index.placeById.get(s.placeId);
      if (!p || !p.coord) return;
      if (!groups.has(p.id)) groups.set(p.id, { place: p, steps: [] });
      groups.get(p.id).steps.push(i);
    });
    const badges = [];
    const full = [];
    const half = [];
    for (const { place, steps } of groups.values()) {
      const start = steps.includes(0);
      const end = steps.includes(last) && last > 0;
      let state = 'all';
      if (playerOpen) state = steps.includes(step) ? 'cur' : steps.some(i => i < step) ? 'done' : 'todo';
      badges.push({
        coord: place.coord, placeId: place.id, name: place.nameKo, steps, state,
        label: formatSteps(steps),
        role: start && end ? 'startend' : start ? 'start' : end ? 'end' : 'mid',
      });
      (state === 'todo' ? half : full).push(place.id);
    }
    shownBadges = badges;
    placeBadges();
    setPlaceFocus(map, { full, half });
  }

  // Badges that would overlap at the current zoom are combined into one ("3·5·7·9", "2–9").
  let shownBadges = null;
  function placeBadges() {
    if (!shownBadges) { setJourneyBadges(map, null); return; }
    const screen = shownBadges.map(b => { const p = map.project(b.coord); return { ...b, x: p.x, y: p.y }; });
    setJourneyBadges(map, mergeBadges(screen));
  }
  map.on('zoomend', () => { if (journey && shownBadges) placeBadges(); });
  // Phones: once the sheet settles on another height, frame the route again in the map left free.
  addEventListener('sheet:snap', () => { if (journey && !onSchematic && !playing && isMobile()) fitJourney(); });

  function fitJourney() {
    // the route in order (fitTo unwraps it across the antimeridian), then any stop no leg reaches
    const coords = segs.flatMap(s => s.coords);
    const onRoute = new Set(segs.flatMap(s => [s.from, s.to]));
    for (const s of journey.stops) {
      const p = index.placeById.get(s.placeId);
      if (p && p.coord && !onRoute.has(p)) coords.push(p.coord);
    }
    // Let the layout (panels, sheet) settle before measuring the free map area.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      // A journey with a single mapped place (the rest unknown) frames that place, not a street.
      const single = coords.every(c => c[0] === coords[0][0] && c[1] === coords[0][1]);
      fitTo(map, coords, { padding: routePadding(), maxZoom: single ? 5 : 11 });
    }));
  }

  /** Free map area for a whole route: clear of the panels and of the route legend (top right). */
  function routePadding() {
    const pad = mapPadding(72);
    const legendEl = map.getContainer().querySelector('.atl-legend:not([hidden])');
    if (legendEl) {
      const top = legendEl.getBoundingClientRect().bottom - map.getContainer().getBoundingClientRect().top;
      pad.top = Math.max(pad.top, Math.round(top + 16));
    }
    return pad;
  }

  /** Keeps the animated leg in view: moves the camera only if the leg is not already inside the free area. */
  function frameLeg(legs) {
    const coords = legs.flatMap(s => s.coords);
    if (!coords.length) return map.getZoom();
    const pad = mapPadding();
    const c = map.getContainer();
    const inside = coords.every(([lng, lat]) => {
      const p = map.project([lng, lat]);
      return p.x >= pad.left && p.x <= c.clientWidth - pad.right && p.y >= pad.top && p.y <= c.clientHeight - pad.bottom;
    });
    if (inside) return map.getZoom();
    const b = new maplibregl.LngLatBounds(coords[0], coords[0]);
    for (const x of coords) b.extend(x);
    const maxZoom = Math.max(map.getZoom(), 6);
    const cam = map.cameraForBounds(b, { padding: relativePadding(map, pad), maxZoom });
    if (!cam) return map.getZoom();
    map.easeTo({ ...cam, duration: reducedMotion() ? 0 : 700, essential: true });
    return cam.zoom;
  }

  function applyStep(step, { fly, animate = false }) {
    const prev = appliedStep;
    appliedStep = step;
    const { player } = store.get();
    lastTravelMs = 0;
    if (onSchematic) {
      if (player) { renderNow(step); renderStrip(step); }
      lastTravelMs = schematic.setStep(step, { player, animate: animate && step === prev + 1 });
      return;
    }
    if (player) {
      renderNow(step);
      renderStrip(step);
      const legs = segs.filter(s => s.toIndex === step);
      // Only a single step forward animates; going back or jumping shows the final state at once.
      if (animate && step === prev + 1 && legs.length && !reducedMotion()) {
        const zoom = frameLeg(legs);
        lastTravelMs = travel.animate(segs, step, { zoom });
        fly = false;
      } else {
        travel.show(segs, step);
      }
    } else {
      travel.clear();
    }
    drawStops(step, player);
    const place = index.placeById.get(journey.stops[step].placeId);
    setJourneyCurrent(map, player && place && place.coord ? place.coord : null);
    if (fly && place && place.coord) {
      map.flyTo({ center: place.coord, zoom: Math.max(map.getZoom(), 6), padding: mapPadding(), essential: true });
    }
  }

  function open(j) {
    journey = j;
    onSchematic = !!schematic && isSchematicJourney(j);
    segs = onSchematic ? [] : journeySegments(j, index.placeById);
    const color = colorOf();
    titleEl.textContent = j.title;
    if (onSchematic) {
      legend.replaceChildren(el('span', { class: 'dash', style: `--c:${color}`, 'aria-hidden': 'true' }), el('span', { text: '해석에 따라 다름' }));
      approxEl.textContent = '개략도 · 본문 해석';
      approxEl.hidden = false;
      appliedPlayer = !!store.get().player;
      schematic.showJourney(j);
      applyStep(Math.min(store.get().step, lastStep()), { fly: false });
      return;
    }
    approxEl.textContent = APPROX_NOTE;
    const dashed = segs.some(s => s.dashed && s.mode === 'land');
    const sea = segs.some(s => s.mode !== 'land');
    const land = segs.some(s => s.mode === 'land' && !s.dashed);
    const approx = j.stops.some(s => Array.isArray(s.via) && s.via.length);
    legend.replaceChildren(...(dashed ? [el('span', { class: 'dash', style: `--c:${color}`, 'aria-hidden': 'true' }), el('span', { text: '불확실 구간' })] : []));
    approxEl.hidden = !approx;
    legendNow = segs.length ? { color, land, sea, dashed, approx } : null;
    setRouteLegend(map, legendNow);
    appliedPlayer = !!store.get().player;
    drawRoute(appliedPlayer);
    fitJourney();
    applyStep(Math.min(store.get().step, lastStep()), { fly: false });
  }

  function close() {
    pause();
    if (onSchematic) {
      onSchematic = false;
      journey = null;
      appliedStep = -1;
      schematic.clearJourney();
      return;
    }
    travel.clear();
    journey = null;
    segs = [];
    appliedStep = -1;
    setJourney(map, null);
    shownBadges = null;
    setJourneyBadges(map, null);
    setPlaceFocus(map, null);
    setRouteLegend(map, null);
    legendNow = null;
  }

  // Numbered stop on the map (or the schematic): jump to that step (the next visit after the
  // current one, if repeated).
  const onStop = (steps) => {
    if (!journey) return;
    const cur = store.get().step;
    const step = steps.find(i => i > cur) ?? steps[0];
    pause();
    if (store.get().player) store.set({ step });
    else store.set({ step, selectedPlaceId: journey.stops[step].placeId });
  };
  onJourneyStopClick(map, onStop);
  if (schematic) schematic.onStopClick(onStop);

  let lastId = null;
  function onState(state) {
    if (state.selectedJourneyId !== lastId) {
      lastId = state.selectedJourneyId;
      if (journey) close();
      const j = lastId && index.journeyById.get(lastId);
      if (j) open(j);
      if (j && state.player && !state.playerHold) play();
      if (state.playerHold) store.set({ playerHold: false });
      return;
    }
    if (!journey) return;
    if (!!state.player !== appliedPlayer) {
      appliedPlayer = !!state.player;
      appliedStep = -1;
      if (!onSchematic) drawRoute(appliedPlayer);
      applyStep(Math.min(state.step, lastStep()), { fly: false });
      if (!onSchematic) fitJourney();
      if (appliedPlayer) play(); else pause();
      return;
    }
    if (state.step !== appliedStep) {
      const step = Math.max(0, Math.min(lastStep(), state.step));
      if (step !== state.step) { store.set({ step }); return; }
      applyStep(step, { fly: true, animate: true });
    }
  }
  setPlayUi(false);
  // Any new choice while the ship sails on cancels the pending switch to the schematic; the drawn
  // crossing goes once that bridge is over (back on the map, or another choice).
  store.subscribe((state, patch) => {
    if (cancelsSailing(bridgeSeq, patch)) {
      stopSailing();
      bridgeSeq = bridgeNext(bridgeSeq, { type: 'cancel' });
      clearCrossing();
      if (legendNow) setRouteLegend(map, legendNow);
    }
    if (crossingFor && bridgeSeq.phase !== 'sail' && state.bridge !== crossingFor) {
      bridgeSeq = IDLE;
      clearCrossing();
    }
  });
  store.subscribe(onState);
  onState(store.get());
}
