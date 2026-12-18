// F3 the person view on the map: the open person's events as numbered badges (js/map/person.js), the event
// shown ringed and brought into the free map as the reader steps (a Book of Mormon event shows on the
// schematic instead: core/surface.js switches the view, js/ui/schematic.js marks its place). A tap on a badge
// goes to that event. data/people.json is fetched for a person opened before it was in (a #person= link); an
// id the file does not have closes the view once it is in, and a linked person's first event settles its view.
import { personMarks, stepFromMark, stepForPlace, hasShownEvent, NO_PLACE_NOTE } from '../core/people.js';
import { placeCamera } from '../core/hash.js';
import { freeCamera } from '../core/padding.js';
import { setPersonMarks } from '../map/facade.js';
import { mapPadding } from './layout.js';
import { isMobile } from '../env.js';
import { el } from './dom.js';

const HOME_VIEW = [[20, 27.5], [48.5, 41.5]]; // the Bible lands (main.js first view)

/**
 * `people()`: the people index or null while the file is not in; `need()` fetches it; `personStops(id)`: the
 * person's events (core/people.js personStops); `colorOf(person)`: their badge colour; `stage`: where the note
 * 「지도에 표시할 장소가 없는 사건입니다」 shows (over the map or the schematic) while the event shown has no place.
 */
export function mountPersonLayer({ store, map, people, need, personStops, colorOf, stage }) {
  const { act } = store;
  let drawn = null;
  let framed = null;
  let seen = null; // the person id last seen open
  let waiting = null; // a person opened before the file was in: settled once it is (review M2)
  // the note, as the tile note (css/pwa.css .map-offline): ink on paper, in the free part of the map
  const note = el('p', { class: 'person-note', role: 'status', text: NO_PLACE_NOTE });
  note.hidden = true;
  if (stage) stage.append(note);
  const placeNote = () => {
    if (note.hidden) return;
    const pad = mapPadding(0);
    note.style.left = `${pad.left}px`;
    note.style.right = `${pad.right}px`;
    note.style.top = `${pad.top + 12}px`;
  };
  addEventListener('sheet:snap', placeNote);
  new ResizeObserver(() => placeNote()).observe(stage || document.body);
  function showNote(on) {
    if (note.hidden === !on) return;
    note.hidden = !on;
    requestAnimationFrame(placeNote);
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
      setPersonMarks(map, p ? personMarks(stops, step) : null, p ? colorOf(p) : undefined, (steps) => {
        const n = stepFromMark(steps, store.get().personStep || 0);
        const t = stops[n];
        act.personStepTo(n, last, t && t.place ? t.place.id : null);
      });
    }
    if (id !== seen) { seen = id; waiting = id && !idx ? id : null; }
    showNote(!!p && !!stops.length && (!stops[step] || stops[step].view === 'none'));
    if (!p) { framed = null; return; }
    // a person opened before the file was in (a #person= link): its event's view now (the store rule needs the
    // file); with a linked place (#person=…&place=…), the first of its events there, so card and step agree
    if (waiting === p.id) {
      waiting = null;
      const at = stepForPlace(stops, s.selectedPlaceId);
      act.personStepTo(at >= 0 ? at : step, last, s.selectedPlaceId); // a linked place card stays as it is
      return; // that update calls sync again
    }
    // the event shown comes into the free map (once per step; again on phones once the sheet has settled); a
    // person with no event to show brings the default view
    const t = stops[step];
    if (framed === key || s.surface !== 'map') return;
    framed = key;
    if (!hasShownEvent(stops)) { map.fitBounds(HOME_VIEW, { padding: mapPadding(16), duration: map.atlasLoaded ? 600 : 0 }); return; }
    if (!t || t.view !== 'map') return;
    const ease = () => {
      const cam = placeCamera(t.place, map.getZoom(), 5);
      if (cam) map.easeTo(freeCamera({ ...cam, duration: map.atlasLoaded ? 600 : 0 }, mapPadding()));
    };
    ease();
    if (isMobile()) addEventListener('sheet:snap', () => { if (drawn === key) ease(); }, { once: true });
  }
  store.subscribe(sync);
  sync(store.get());
}
