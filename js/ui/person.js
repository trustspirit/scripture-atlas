// F3 the person view on the map: the open person's events as numbered badges (js/map/person.js), the event
// shown ringed and brought into the free map as the reader steps (a Book of Mormon event shows on the
// schematic instead: core/surface.js switches the view, js/ui/schematic.js marks its place). A tap on a badge
// goes to that event. While a person is open the other places are hidden, as a journey hides what is not its own
// (core/people.js personFocus). Every person is in the core from the first frame (their text lands later with
// data/people.json); an unknown id closes the view, and a linked person's first event settles its view.
import { personMarks, personFocus, mergeMarks, stepFromMark, stepForPlace, hasShownEvent } from '../core/people.js';
import { placeCamera } from '../core/hash.js';
import { eventZoom } from '../core/closeup.js';
import { freeCamera } from '../core/padding.js';
import { setPersonMarks, setPlaceFocus } from '../map/facade.js';
import { mapPadding, snapFramer, homeBounds } from './layout.js';

/**
 * `people()`: the people index (null only in tests); `need()` fetches the people's text; `personStops(id)`: the
 * person's events (core/people.js personStops); `colorOf(person)`: their badge colour. A step with no place puts no note over
 * the map: the card's event block already says 장소 기록 없음 / 위치 미상 (owner 2026-12-20).
 * `linked`: the person a #person= link opened at startup, settled here when this module (loaded on first use)
 * arrives.
 */
export function mountPersonLayer({ store, map, people, need, personStops, colorOf, linked = null }) {
  const { act } = store;
  let drawn = null;
  let framed = null;
  // the startup link's person, still open when this module lands: settled below even when the file came first
  // (the store's own rule then ran without this module)
  const start = linked && store.get().selectedPersonId === linked ? linked : null;
  let seen = start; // the person id last seen open
  let waiting = start; // a person opened before the file was in: settled once it is (review M2)
  const frame = snapFramer(); // the event's place, framed again on phones once the sheet settles
  // badges that would overlap at this zoom are combined (core/people.js mergeMarks), again after each zoom
  let shown = null;
  function placeMarks() {
    if (!shown) { setPersonMarks(map, null); return; }
    const screen = shown.marks.map(m => { const pt = map.project(m.coord); return { ...m, x: pt.x, y: pt.y }; });
    setPersonMarks(map, mergeMarks(screen), shown.color, shown.onClick);
  }
  map.on('zoomend', () => { if (shown) placeMarks(); });
  // the reader set the zoom (the wheel, a pinch, a double click, + and −): theirs until another person is opened. Told by
  // their hand on the map just before: MapLibre names no event for the wheel, and the app moves the map too (the plate
  // folding away, a card opened)
  let byHand = false;
  let handAt = -Infinity;
  const hand = (e) => {
    if (e.type === 'touchmove' && e.touches.length < 2) return;
    if (e.type === 'click' && !e.target.closest('.maplibregl-ctrl-zoom-in, .maplibregl-ctrl-zoom-out')) return;
    if (e.type === 'keydown' && !['+', '=', '-', '_'].includes(e.key)) return;
    handAt = performance.now();
  };
  const box = map.getContainer();
  for (const t of ['wheel', 'dblclick', 'touchmove', 'click', 'keydown']) if (box.addEventListener) box.addEventListener(t, hand, { capture: true, passive: true });
  map.on('zoomstart', () => { if (shown && performance.now() - handAt < 600) byHand = true; });
  /** The camera for event `step` of `stops` in the map the panels leave free; null when it is not on the map. */
  function cameraAt(stops, step) {
    const t = stops[step];
    if (!t || t.view !== 'map') return null;
    const pad = mapPadding();
    const room = 0.42 * Math.max(120, Math.min(box.clientWidth - pad.left - pad.right, box.clientHeight - pad.top - pad.bottom));
    const now = map.getZoom();
    const cam = placeCamera(t.place, byHand ? now : eventZoom(stops, step, { now, room }), 5);
    return cam && freeCamera(cam, pad);
  }
  function sync(s) {
    const id = s.selectedPersonId;
    if (id) need();
    const idx = people();
    const p = id && idx ? idx.byId.get(id) : null;
    if (id && idx && !p) { act.closePerson(); return; }
    const stops = p ? personStops(p.id) : [];
    const last = Math.max(0, stops.length - 1);
    const step = Math.min(s.personStep || 0, last);
    const key = p ? `${p.id}|${step}` : '';
    if (key !== drawn) {
      drawn = key;
      shown = p ? {
        marks: personMarks(stops, step),
        color: colorOf(p),
        onClick: (steps) => {
          const n = stepFromMark(steps, store.get().personStep || 0);
          const t = stops[n];
          act.personStepTo(n, last, t && t.place ? t.place.id : null);
        },
      } : null;
      placeMarks();
    }
    if (id !== seen) { byHand = false; seen = id; waiting = id && !idx ? id : null; }
    if (!p) { framed = null; return; }
    // a person opened before the file was in (a #person= link): its event's view now (the store rule needs the
    // file); with a linked place (#person=…&place=…), the first of its events there, so card and step agree
    if (waiting === p.id) {
      waiting = null;
      // (a step the reader already took is kept: only the view is settled then)
      const at = step === 0 ? stepForPlace(stops, s.selectedPlaceId) : -1;
      act.personStepTo(at >= 0 ? at : step, last, s.selectedPlaceId); // a linked place card stays as it is
      return; // that update calls sync again
    }
    // the event shown comes into the free map (once per step; again on phones once the sheet has settled); a
    // person with no event to show brings the default view
    const t = stops[step];
    if (framed === key || s.surface !== 'map') return;
    framed = key;
    if (!hasShownEvent(stops)) { map.fitBounds(homeBounds(), { padding: mapPadding(16), duration: map.atlasLoaded ? 600 : 0 }); return; }
    if (!t || t.view !== 'map') return;
    frame(() => {
      const cam = cameraAt(stops, step);
      if (cam) map.easeTo({ ...cam, duration: map.atlasLoaded ? 600 : 0 });
    }, () => drawn === key);
  }
  // The places kept on the map (personFocus): set after every other listener of the same change has run (a
  // microtask), so a journey closing as the person comes back (Back), or opening from the person, never leaves
  // the other's focus behind. A journey owns the focus while it is open (js/ui/player.js).
  let focused = ''; // the person whose places the map keeps ('' none; 'journey' while a journey has it)
  let queued = false;
  function syncFocus() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      const s = store.get();
      if (s.selectedJourneyId) { focused = 'journey'; return; }
      const idx = people();
      const p = s.selectedPersonId && idx ? idx.byId.get(s.selectedPersonId) : null;
      const key = p ? p.id : '';
      if (key === focused) return;
      focused = key;
      setPlaceFocus(map, p ? personFocus(personStops(p.id)) : null);
    });
  }
  store.subscribe(sync);
  store.subscribe(syncFocus);
  sync(store.get());
  syncFocus();
  return {
    /** Where the event shown is framed now; null when it is not on the world map. */
    camera() {
      const s = store.get();
      const stops = s.selectedPersonId ? personStops(s.selectedPersonId) : [];
      return stops.length ? cameraAt(stops, Math.min(s.personStep || 0, stops.length - 1)) : null;
    },
  };
}
