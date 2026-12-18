// F3 the person view on the map: the open person's events as numbered badges (js/map/person.js), the event
// shown ringed and brought into the free map as the reader steps (a Book of Mormon event shows on the
// schematic instead: core/surface.js switches the view, js/ui/schematic.js marks its place). A tap on a badge
// goes to that event. data/people.json is fetched for a person opened before it was in (a #person= link); an
// id the file does not have closes the view once it is in, and a linked person's first event settles its view.
import { personMarks, stepFromMark } from '../core/people.js';
import { placeCamera } from '../core/hash.js';
import { freeCamera } from '../core/padding.js';
import { setPersonMarks } from '../map/facade.js';
import { mapPadding } from './layout.js';
import { isMobile } from '../env.js';

/**
 * `people()`: the people index or null while the file is not in; `need()` fetches it; `personStops(id)`: the
 * person's events (core/people.js personStops); `colorOf(person)`: their badge colour.
 */
export function mountPersonLayer({ store, map, people, need, personStops, colorOf }) {
  const { act } = store;
  let drawn = null;
  let framed = null;
  let settled = null;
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
    if (!p) { framed = null; settled = null; return; }
    // a person opened before the file was in: its event's view now (the store rule needs the file)
    if (settled !== p.id) {
      settled = p.id;
      act.personStepTo(step, last, s.selectedPlaceId); // a linked place card stays as it is
      return; // that update calls sync again
    }
    // the event shown comes into the free map (once per step; again on phones once the sheet has settled)
    const t = stops[step];
    if (framed === key || s.surface !== 'map') return;
    framed = key;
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
