import { journeyToGeoJSON, journeySegments, legHowUnlessNoted, formatSteps, mergeBadges, routeKey, legDetailZoom, stripNames, stayMs, stopStory, firstSentence } from '../core/journey.js';
import { placeCamera } from '../core/hash.js';
import { whenText } from '../core/chrono.js';
import {
  setJourney, setJourneyCurrent, setJourneyBadges, setPlaceFocus, onJourneyStopClick, fitTo, relativePadding,
  setCrossing, setJourneyTravel,
} from '../map/facade.js';
import { arrivalOf, bridgePhases, bridgeNext, IDLE, cancelsSailing, fadeAt } from '../core/bridge.js';
import { smoothPath, pointAlong } from '../core/path.js';
import { createTravel } from './travel.js';
import { isSchematicJourney } from '../core/schematic.js';
import { el, refEl } from './dom.js';
import { icon } from './icons.js';
import { photoFigure } from './photo.js';
import { routeKeyEl } from './routekey.js';
import { mapPadding } from './layout.js';
import { freeCamera } from '../core/padding.js';
import { isMobile, reducedMotion } from '../env.js';
import { setSheet } from './sheet.js';

const FIRST_MS = 2000; // pause on the first stop before autoplay moves on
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
export function renderPlayer(root, ds, index, store, map, { schematic = null, sch = null, journeyDetail = null, journeyMetrics = () => null } = {}) {
  const eventById = new Map(ds.events.map(e => [e.id, e]));
  const colorById = new Map(ds.collections.map(c => [c.id, c.color]));
  const { act } = store;

  // ---- "now" panel ----
  const kicker = el('div', { class: 'now__kicker' });
  const warn = el('p', { class: 'now__warn' });
  const count = el('span', { class: 'now__num num' });
  const stopName = el('span', { class: 'now__name' });
  // the stop list's certainty tag beside the name, so a stop with no map position says so at peek (UX 6)
  const flagEl = el('small', { class: 'stop__flag now__flag', hidden: true });
  const evTitle = el('div', { class: 'now__ev' });
  const noteEl = el('p', { class: 'now__note' });
  const storyEl = el('p', { class: 'now__note now__story' });
  const refsEl = el('div', { class: 'now__refs' });
  const certEl = el('p', { class: 'now__cert' });
  const cardBtn = el('button', { class: 'now__card', type: 'button', text: '장소 카드 보기' });
  const quoteEl = el('p', { class: 'now__quote' });
  // Last stop of a journey that crosses the sea (Lehi, …): it continues on the Book of Mormon schematic.
  const bridgeBtn = el('button', { class: 'now__bridge', type: 'button' }, [el('span', { text: '바다를 건너 — 개략도에서 이어 보기 →' })]);
  const photoSlot = el('div', { class: 'now__photo' });
  // F2: the journey's elevation profile, the current stop marked (filled in by renderNow)
  const profSlot = el('div', { class: 'now__prof' });
  const text = el('div', { class: 'now__text' }, [warn, evTitle, noteEl, storyEl, quoteEl, refsEl, certEl, profSlot, cardBtn]);
  // Head (which stop, from where): on phones it is what the peeking sheet shows above the controls.
  // The route legend and note sit in the head too (on phones: visible at peek), not over the map.
  const keySlot = el('div', { class: 'now__key' });
  // phones, the sheet at its lowest: what happened here, in place of the legend (css/player.css). The same words as
  // the text below, so not read twice; a tap raises the sheet to the whole of it
  const lead = el('p', { class: 'now__lead', 'aria-hidden': 'true' });
  lead.addEventListener('click', () => setSheet('half'));
  const head = el('div', { class: 'now__head sheet-drag' }, [el('div', { 'aria-live': 'polite' }, [kicker, el('h2', { class: 'now__h' }, [count, stopName, flagEl])]), lead, keySlot]);
  const now = el('div', { class: 'now' }, [el('div', { class: 'now__body' }, [text, photoSlot])]);

  // ---- stop strip + controls ----
  const strip = el('ol', { class: 'strip', 'aria-label': '정거장' });
  const stripBox = el('div', { class: 'strip-box' }, [strip]);
  const prevBtn = el('button', { class: 'pl-btn', type: 'button', 'aria-label': '이전 정거장' }, [icon('prev'), el('span', { class: 'pl-btn__t', text: '이전' })]);
  const playLabel = el('span', { class: 'pl-btn__t' });
  const playBtn = el('button', { class: 'pl-btn pl-play', type: 'button' }, [el('span', { class: 'pl-play__ic' }), playLabel]);
  const nextBtn = el('button', { class: 'pl-btn', type: 'button', 'aria-label': '다음 정거장' }, [el('span', { class: 'pl-btn__t', text: '다음' }), icon('next')]);
  const titleEl = el('b', { class: 'pl-title' });
  const info = el('div', { class: 'pl-info' }, [titleEl]);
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
  let toRead = ''; // what autoplay gives the time to read at this stop, when the reader asks for it (stay)
  let toldStep = -1;
  let lastTravelMs = 0;
  let onSchematic = false;
  // the open journey is drawn on the schematic, not the map
  let bridgeTimer = 0; // pending switch to the schematic after the ship sails off
  let bridgeSeq = IDLE; // core/bridge.js sequence: sail → zoom → arrive
  let sailRaf = 0;
  let crossingFor = null; // journey id whose crossing is drawn on the map
  /** Route legend of the open journey in the head; the sea crossing adds "경로 미상". */
  function showKey({ crossing = false } = {}) {
    const k = journey ? routeKey(journey, segs, { crossing }) : null;
    keySlot.replaceChildren(...(k ? [routeKeyEl(k, colorOf())] : []));
  }
  const travel = createTravel(map, { reducedMotion });

  const lastStep = () => (journey ? journey.stops.length - 1 : 0);

  function setPlayUi(on) {
    playLabel.textContent = on ? '일시정지' : '재생';
    playBtn.querySelector('.pl-play__ic').replaceChildren(icon(on ? 'pause' : 'play'));
    playBtn.setAttribute('aria-label', on ? '일시정지' : '재생');
  }

  function pause() {
    clearTimeout(timer);
    timer = 0;
    playing = false;
    setPlayUi(false);
  }

  // Autoplay waits for each leg's travel animation, then a short stay, before moving on.
  const stay = (travelMs = 0) => stayMs(toRead, travelMs, store.get().dwellByText);
  let since = 0; // when the wait at this stop began
  function schedule(ms) {
    clearTimeout(timer);
    since = performance.now();
    timer = setTimeout(advance, ms);
  }

  function advance() {
    timer = 0;
    if (!journey || !playing) return;
    const { step } = store.get();
    if (step >= lastStep()) { pause(); return; }
    act.nextStep();
    if (!playing) return; // something in between paused playback
    if (store.get().step >= lastStep()) pause();
    else schedule(lastTravelMs + stay(lastTravelMs));
  }

  function play() {
    if (!journey) return;
    if (store.get().step >= lastStep()) act.goToStep(0, lastStep());
    playing = true;
    setPlayUi(true);
    schedule(Math.max(FIRST_MS, stay()));
  }

  const togglePlay = () => {
    if (!store.get().player) { act.openPlayer(); return; } // opening the player starts playback
    if (playing) pause(); else play();
  };
  const goto = (n) => { if (journey) act.goToStep(n, lastStep()); };

  // the reader scrolls the text: they are reading, and the next stop would take it from them
  for (const t of ['wheel', 'touchmove']) now.addEventListener(t, () => { if (playing) pause(); }, { passive: true });
  // a tab out of sight plays to nobody: it waits where it was left
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });
  prevBtn.addEventListener('click', () => { pause(); goto(store.get().step - 1); });
  nextBtn.addEventListener('click', () => { pause(); goto(store.get().step + 1); });
  playBtn.addEventListener('click', togglePlay);
  closeBtn.addEventListener('click', () => act.closePlayer());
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
    showKey({ crossing: true });
    certEl.textContent = a.crossingNote;
    certEl.hidden = false;
    map.easeTo(freeCamera({ center: coords[Math.floor(coords.length * 0.6)], zoom: Math.min(map.getZoom(), isMobile() ? 2.6 : 3.4), duration: SAIL_MS, essential: true }, mapPadding()));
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
      act.crossToSchematic(id);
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
    if (stop) act.stopCardFromPlayer(stop.placeId);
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
    const names = stripNames(n, step, every);
    strip.replaceChildren(...journey.stops.map((s, i) => {
      const p = index.placeById.get(s.placeId);
      const state = i < step ? 'done' : i === step ? 'cur' : 'todo';
      const { named, up } = names[i];
      const b = el('button', {
        class: `st st--${state}${i === 0 ? ' st--start' : ''}${i === last ? ' st--end' : ''}${named ? '' : ' st--quiet'}${up ? ' st--up' : ''}`,
        type: 'button', style: `--c:${color};--i:${i}`, 'aria-current': i === step ? 'step' : 'false',
        'aria-label': `${i + 1}. ${p ? p.nameKo : s.placeId}`, 'data-refocus': `strip:${i}`,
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
      if (isMobile() && box.scrollWidth > box.clientWidth) box.scrollTo({ left: Math.max(0, left), behavior: reducedMotion() ? 'auto' : 'smooth' });
      else if (!isMobile()) box.scrollLeft = 0; // desktop: the strip fits; never shift it under its left edge
    }
  }

  function renderNow(step) {
    const stop = journey.stops[step];
    const place = index.placeById.get(stop.placeId);
    const prev = step > 0 ? index.placeById.get(journey.stops[step - 1].placeId) : null;
    const ev = stop.eventId ? eventById.get(stop.eventId) : null;
    const last = lastStep();
    // the leg's how, unless its note (shown right after) already says it (fix round 1)
    const word = step > 0 ? legHowUnlessNoted(journey.stops[step - 1]) : '';
    const how = word ? ` ${word}` : '';
    const from = step > 0 ? journey.stops[step - 1] : null;
    // F2: the leg just travelled, measured (약 n km, 직선 거리 기준)
    // (core/metrics.js and ui/profile.js come with the metrics file: `m.lib`)
    const m = journeyMetrics(journey);
    const lib = m && m.lib;
    const entry = lib && m.entry;
    const leg = from && entry ? lib.legFrom(entry, step - 1) : null;
    const legKm = leg ? [lib.kmLabel(leg.km), leg.straightLine ? lib.STRAIGHT_LINE_NOTE : ''].filter(Boolean).join(' ') : '';
    const legNote = from ? [legKm, from.duration, from.legNote].filter(Boolean).join(' · ') : '';
    const prof = entry ? lib.profileEl(entry, journey.stops.length, lib.markedStop(step, journey.stops.length)) : null;
    profSlot.replaceChildren(...(prof ? [prof] : []));
    profSlot.hidden = !prof;
    kicker.textContent = step === 0 ? '출발' : `${prev ? prev.nameKo : ''}에서${how} 이동${legNote ? ` · ${legNote}` : ''}${step === last ? ' · 도착' : ''}`;
    warn.textContent = journey.certainty === 'probable' && journey.collection === 'bom' ? PROBABLE_JOURNEY_NOTE : '';
    quoteEl.replaceChildren(...(from && from.legQuote ? [el('span', { text: `“${from.legQuote}” ` }), from.legRef ? refEl(from.legRef) : null].filter(Boolean) : []));
    quoteEl.hidden = !quoteEl.children.length;
    bridgeBtn.hidden = !(arrivalOf(sch, journey.id) && step === last && store.get().surface === 'map');
    warn.hidden = !warn.textContent;
    count.textContent = `${step + 1}/${journey.stops.length}`;
    stopName.textContent = place ? place.nameKo : stop.placeId;
    evTitle.textContent = ev ? `${ev.title} · ${whenText(ev)}` : '';
    evTitle.hidden = !ev;
    const story = stopStory(stop, ev);
    noteEl.textContent = story.note;
    noteEl.hidden = !story.note;
    storyEl.textContent = story.text;
    storyEl.hidden = !story.text;
    lead.replaceChildren(...[ev ? el('b', { text: ev.title }) : null, story.note, story.text].filter(Boolean).flatMap((x, i) => (i ? [' ', x] : [x])));
    // autoplay waits for the title, the note and the first sentence of the event; the rest is there for who stops to read
    toRead = [ev && ev.title, story.note, firstSentence(story.text)].filter(Boolean).join(' ');
    if (step !== toldStep) { toldStep = step; for (const n of [text, text.parentElement, card]) n.scrollTop = 0; }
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
    let flag = '';
    if (onSchematic) flag = cert ? '위치 추정' : '';
    else if (!place || !place.coord) flag = '위치 미상';
    else if (stop.certainty === 'probable' || place.certainty !== 'known') flag = '추정';
    flagEl.textContent = flag;
    flagEl.hidden = !flag;
    cardBtn.hidden = !place;
    const photo = place && place.photos && place.photos[0];
    // the same stop drawn again (its detail arrived): keep the photo as it is
    const shown = photoSlot.firstChild;
    if (!(photo && shown && shown.dataset.file === (photo.file || photo.url))) {
      photoSlot.replaceChildren(...[photoFigure(photo, { frameWidth: isMobile() ? 96 : 160, shape: 'square', caption: 'credit' })].filter(Boolean));
    }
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

  /** Free map area for a whole route: clear of the panels (the route legend is in the panel, not on the map). */
  const routePadding = () => mapPadding(72);

  // How far past a detail site's minzoom a leg between such sites may zoom in to fit.
  const DETAIL_ZOOM_ROOM = 2.5;

  /**
   * Keeps the animated leg in view: moves the camera only if the leg is not already inside the free area,
   * or if it joins detail sites (minzoom) the current zoom does not draw yet.
   */
  function frameLeg(legs) {
    const coords = legs.flatMap(s => s.coords);
    if (!coords.length) return map.getZoom();
    const pad = mapPadding();
    const c = map.getContainer();
    const inside = coords.every(([lng, lat]) => {
      const p = map.project([lng, lat]);
      return p.x >= pad.left && p.x <= c.clientWidth - pad.right && p.y >= pad.top && p.y <= c.clientHeight - pad.bottom;
    });
    // A leg to or from a detail site (inside Jerusalem) zooms in until those sites are drawn apart.
    const detail = legDetailZoom(legs.flatMap(s => [s.from, s.to]), map.getZoom());
    if (inside && detail === null) return map.getZoom();
    const b = new maplibregl.LngLatBounds(coords[0], coords[0]);
    for (const x of coords) b.extend(x);
    const maxZoom = detail === null ? Math.max(map.getZoom(), 6) : detail + DETAIL_ZOOM_ROOM;
    const cam = map.cameraForBounds(b, { padding: relativePadding(map, pad), maxZoom });
    if (!cam) return map.getZoom();
    if (detail !== null) cam.zoom = Math.max(cam.zoom, detail);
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
      const cam = freeCamera({ ...placeCamera(place, map.getZoom()), essential: true }, mapPadding());
      // reduced motion: there at once (easeTo, as jumpTo leaves out the offset)
      if (reducedMotion()) map.easeTo({ ...cam, duration: 0 }); else map.flyTo(cam);
    }
  }

  function open(j) {
    journey = j;
    if (journeyDetail) journeyDetail(j); // fetch what renderNow shows (event text, place notes)
    onSchematic = !!schematic && isSchematicJourney(j);
    segs = onSchematic ? [] : journeySegments(j, index.placeById);
    titleEl.textContent = j.title;
    if (onSchematic) {
      showKey();
      appliedPlayer = !!store.get().player;
      schematic.showJourney(j);
      applyStep(Math.min(store.get().step, lastStep()), { fly: false });
      return;
    }
    showKey();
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
    keySlot.replaceChildren();
  }

  // Numbered stop on the map (or the schematic): jump to that step (the next visit after the
  // current one, if repeated).
  const onStop = (steps) => {
    if (!journey) return;
    const cur = store.get().step;
    const step = steps.find(i => i > cur) ?? steps[0];
    pause();
    act.stopFromMap(step, journey.stops[step] ? journey.stops[step].placeId : null);
  };
  onJourneyStopClick(map, onStop);
  if (schematic) schematic.onStopClick(onStop);

  let lastId = null;
  let lastDetail = 0;
  let lastByText = store.get().dwellByText;
  /** The wait under way, measured again from when it began. */
  function retime() {
    if (!playing || !timer) return;
    const was = since;
    schedule(Math.max(0, lastTravelMs + stay(lastTravelMs) - (performance.now() - was)));
    since = was;
  }
  function onState(state) {
    // the stops' notes and place notes arrived (js/core/lazy.js): the current stop's text, drawn again
    if (state.detail !== lastDetail) {
      lastDetail = state.detail;
      if (journey && appliedStep >= 0 && state.selectedJourneyId === lastId) {
        renderNow(appliedStep);
        retime(); // the wait was measured without the text that has just come
      }
    }
    if (state.dwellByText !== lastByText) { lastByText = state.dwellByText; retime(); }
    if (state.selectedJourneyId !== lastId) {
      lastId = state.selectedJourneyId;
      if (journey) close();
      const j = lastId && index.journeyById.get(lastId);
      if (j) open(j);
      if (j && state.player && !state.playerHold) play();
      if (state.playerHold) act.releaseHold();
      return;
    }
    if (!journey) return;
    if (!!state.player !== appliedPlayer) {
      appliedPlayer = !!state.player;
      appliedStep = -1;
      if (!onSchematic) drawRoute(appliedPlayer);
      applyStep(Math.min(state.step, lastStep()), { fly: false });
      if (!onSchematic) fitJourney();
      if (appliedPlayer && !state.playerHold) play(); else pause();
      if (state.playerHold) act.releaseHold();
      return;
    }
    if (state.step !== appliedStep) {
      const step = Math.max(0, Math.min(lastStep(), state.step));
      if (step !== state.step) { act.goToStep(step, lastStep()); return; }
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
      if (journey) showKey();
    }
    if (crossingFor && bridgeSeq.phase !== 'sail' && state.bridge !== crossingFor) {
      bridgeSeq = IDLE;
      clearCrossing();
    }
  });
  store.subscribe(onState);
  onState(store.get());
}
