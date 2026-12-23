// While a search is in use the map shows the places of its results (main.js renderMap). When none of them is on screen
// the map goes to them, once the typing pauses, and comes back to where the reader was when the search is cleared.
// A map the reader has since moved, and a view opened from a result, are left as they are.
import { outOfView } from '../core/padding.js';
import { mapPadding } from './layout.js';

const PAUSE_MS = 600; // a word is typed in several strokes: not a move for each
const NEAREST = 7; // one place alone is shown with the land around it

/** `coordsFor(state)`: the [lng, lat] of what the search shows on the map. */
export function mountSearchMap({ store, map, coordsFor }) {
  let timer = 0;
  let from = null; // the reader's own view, while the map is where a search took it
  // nothing open frames the map for itself
  const free = (s) => s.surface === 'map' && !s.selectedPlaceId && !s.selectedTempleId && !s.selectedJourneyId && !s.selectedPersonId;

  function go() {
    const s = store.get();
    if (!s.queryLive || !free(s)) return;
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const p = mapPadding(0);
    const sw = map.unproject([p.left, h - p.bottom]);
    const ne = map.unproject([w - p.right, p.top]);
    const box = outOfView(coordsFor(s), [[sw.lng, sw.lat], [ne.lng, ne.lat]]);
    if (!box) return;
    from ||= { center: map.getCenter(), zoom: map.getZoom() };
    map.fitBounds(box, { padding: mapPadding(48), maxZoom: NEAREST, duration: 900 });
  }

  map.on('movestart', (e) => { if (e.originalEvent) from = null; });
  let last = '';
  store.subscribe((s) => {
    const now = s.queryLive ? s.query.trim() : '';
    if (!free(s)) from = null;
    if (now === last) return;
    last = now;
    clearTimeout(timer);
    if (now) { timer = setTimeout(go, PAUSE_MS); return; }
    if (from && !(s.query || '').trim()) map.easeTo({ ...from, duration: 600 });
    from = null;
  });
}
