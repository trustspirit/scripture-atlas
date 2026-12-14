// The world map's way into the Book of Mormon schematic: a GL bracket + label beside the Americas,
// shown while zoomed out with the Americas in view (core/bridge.js), hidden while a journey from
// another collection is open. The keyboard equivalent is the top bar's "몰몬경 개략도" switch, which
// runs the same transition.
import { portalVisible } from '../core/bridge.js';
import { setPortal } from '../map/map.js';

/** `enter({lngLat, point})` is called when the portal is clicked. */
export function mountPortal({ store, index, map, enter }) {
  let shown = null;
  let raf = 0;
  function update() {
    raf = 0;
    const s = store.get();
    const j = s.selectedJourneyId && index.journeyById.get(s.selectedJourneyId);
    const b = map.getBounds();
    // (kept on while the schematic is up: the plate unfolds from and folds back into it)
    const on = portalVisible(
      { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() },
      map.getZoom(),
      { journeyCollection: j ? j.collection : null },
    );
    if (on === shown) return;
    shown = on;
    setPortal(map, { visible: on });
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
  setPortal(map, {
    visible: false,
    onClick: (e) => { if (shown) enter({ lngLat: [e.lngLat.lng, e.lngLat.lat], point: [e.point.x, e.point.y] }); },
  });
  map.on('move', schedule);
  map.on('resize', schedule);
  let last = null;
  store.subscribe((s) => {
    const key = `${s.selectedJourneyId}`;
    if (key !== last) { last = key; schedule(); }
  });
  schedule();
}
