// The world map's way into the Book of Mormon schematic: a GL bracket + label beside the Americas,
// shown while zoomed out with the Americas in view (core/bridge.js), hidden while a journey from
// another collection is open. On wide screens, while the Americas are off screen (the default view opens on the Bible
// lands) an edge cue — a map-control-style button, focusable — points the way and runs the same
// zoom-through. While the portal itself is on screen, a map-control button (under the zoom buttons) is
// its keyboard twin. There is no top-bar switch (Task 24, addendum 7): these, the Book of Mormon places
// and journeys in the lists and search, and #view=schematic are the ways in.
import { portalVisible, portalCue } from '../core/bridge.js';
import { setPortal } from '../map/bridge.js';
import { el } from './dom.js';
import { mapPadding } from './layout.js';
import { isMobile } from '../env.js';

/** `enter({lngLat, point})` is called when the portal is clicked. */
export function mountPortal({ store, index, map, enter }) {
  let shown = null;
  let shownCompact = null;
  let raf = 0;
  const arrow = el('span', { class: 'portal-cue__arrow', 'aria-hidden': 'true' });
  // phones show the short label (CSS): a small tab instead of a wide button
  const cue = el('button', { type: 'button', class: 'portal-cue', hidden: true }, [
    arrow, el('span', { class: 'portal-cue__long' }, ['미 대륙 · 몰몬경 개략도']), el('span', { class: 'portal-cue__short' }, ['몰몬경']),
  ]);
  cue.addEventListener('click', () => enter({}));
  map.getContainer().append(cue);
  // keyboard twin of the GL portal, shown only while the portal is
  const key = el('button', { type: 'button', class: 'portal-key', title: '몰몬경 개략도로 들어가기' }, ['몰몬경 개략도']);
  key.addEventListener('click', () => enter({}));
  const keyBox = el('div', { class: 'maplibregl-ctrl maplibregl-ctrl-group portal-key-box', hidden: true }, [key]);
  map.addControl({ onAdd: () => keyBox, onRemove: () => keyBox.remove() }, 'top-right');
  let cueSide = null;
  function placeCue(side) {
    if (side !== cueSide) {
      cueSide = side;
      cue.hidden = !side;
      if (side) {
        cue.dataset.side = side;
        arrow.textContent = side === 'west' ? '◀' : '▶';
        cue.title = '미 대륙 쪽으로 가서 몰몬경 개략도 보기';
        if (side === 'west') cue.prepend(arrow); else cue.append(arrow);
      }
    }
    if (!side) return;
    // vertically centred in the map area left free by the panels (side bar, top chrome, phone sheet)
    const pad = mapPadding(0);
    const H = map.getContainer().clientHeight;
    const top = pad.top + (H - pad.top - pad.bottom) / 2 - cue.offsetHeight / 2;
    const left = side === 'west' ? pad.left + 10 : null;
    const right = side === 'east' ? pad.right + 10 : null;
    let y = Math.round(Math.max(pad.top + 8, top));
    // the selected place never sits under it (UI audit, finding 6): the cue moves to the top of the free
    // area when the place's point falls inside its box (with a margin for the ring and the label)
    const s = store.get();
    const place = s.selectedPlaceId && index.placeById.get(s.selectedPlaceId);
    if (place && Array.isArray(place.coord)) {
      const p = map.project(place.coord);
      const W = map.getContainer().clientWidth;
      const w = cue.offsetWidth;
      const x0 = left !== null ? left : W - right - w;
      const M = 28;
      const hits = (cy) => p.x > x0 - M && p.x < x0 + w + M && p.y > cy - M && p.y < cy + cue.offsetHeight + M;
      if (hits(y)) {
        const up = pad.top + 8;
        y = hits(up) ? Math.round(H - pad.bottom - cue.offsetHeight - 8) : up;
      }
    }
    cue.style.top = `${y}px`;
    cue.style.left = left !== null ? `${left}px` : '';
    cue.style.right = right !== null ? `${right}px` : '';
  }
  function update() {
    raf = 0;
    const s = store.get();
    const j = s.selectedJourneyId && index.journeyById.get(s.selectedJourneyId);
    const b = map.getBounds();
    const v = { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() };
    const opts = { journeyCollection: j ? j.collection : null };
    // (kept on while the schematic is up: the plate unfolds from and folds back into it)
    // not over a journey being played: its own last stop offers the way on (the bridge button); it keeps
    // clear of the selected place (placeCue)
    // phones (and phones held sideways): no floating cue at all — the list drawer's 「몰몬경 개략도 ›」 row is
    // the permanent way in there (owner, Task 43); the GL bracket beside the Americas stays
    placeCue(s.surface === 'map' && !s.player && !isMobile() ? portalCue(v, map.getZoom(), opts) : null);
    const on = portalVisible(v, map.getZoom(), opts);
    keyBox.hidden = !(on && s.surface === 'map' && !s.player);
    const compact = isMobile();
    if (on === shown && compact === shownCompact) return;
    shown = on;
    shownCompact = compact;
    setPortal(map, { visible: on, compact });
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
  setPortal(map, {
    visible: false,
    onClick: (e) => { if (shown) enter({ lngLat: [e.lngLat.lng, e.lngLat.lat], point: [e.point.x, e.point.y] }); },
  });
  map.on('move', schedule);
  map.on('resize', schedule);
  // phones: the sheet settled on another height — centre the cue again in the map left free
  addEventListener('sheet:snap', schedule);
  let last = null;
  store.subscribe((s) => {
    const key = `${s.selectedJourneyId}|${s.surface}|${s.selectedPlaceId}|${s.player}`;
    if (key !== last) { last = key; schedule(); }
  });
  schedule();
}
