// Pointer events on the map: hover cursor and clicks on place dots and names (with a tolerance and a
// zoom-in for dense clusters), numbered journey stops and the Book of Mormon portal.
import { pickPlace, shouldZoomIn } from '../core/pick.js';
import { coarsePointer } from '../env.js';
import { stateOf } from './state.js';
import { portalAt, portalState } from './bridge.js';
import { TEMPLE_LAYERS } from './temples.js';
import { PERSON_LAYERS } from './person.js';

const PLACE_LAYERS = ['places-symbol', 'places-label', 'places-selected-label'];
// The fallback name layer holds an invisible name for every place; only a shown one is a hit.
const shownHit = (f) => (f.layer.id !== 'places-selected-label' || !!(f.state && f.state.selected && f.state.fallback))
  && !(f.layer.id === 'places-label' && f.state && f.state.inRing);
const TOL_MOUSE = 12;
const TOL_TOUCH = 22;
const CLUSTER_ZOOM_STEP = 2;

const isTouch = (e) =>
  (e.originalEvent && e.originalEvent.pointerType === 'touch') ||
  coarsePointer();

/** Rendered place features (dots and labels) within `tol` px of `point`, as screen-space candidates. */
function candidatesAt(map, point, tol) {
  const box = [[point.x - tol, point.y - tol], [point.x + tol, point.y + tol]];
  const layers = PLACE_LAYERS.filter(id => map.getLayer(id));
  if (!layers.length) return [];
  return map.queryRenderedFeatures(box, { layers }).filter(shownHit).map(f => {
    const p = map.project(f.geometry.coordinates);
    return { id: f.properties.id, x: p.x, y: p.y, w: f.properties.n || 0 };
  });
}

export function bindPlaceInteraction(map, st) {
  // Hover feedback: at most one query per animation frame, and none while the map is moving
  // (queryRenderedFeatures during a pan would steal frame time from the render).
  let pending = null;
  let raf = 0;
  map.on('mousemove', (e) => {
    pending = e.point;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!pending || map.isMoving()) return;
      const hit = badgeAt(map, pending, TOL_MOUSE) || personBadgeAt(map, pending, TOL_MOUSE) || candidatesAt(map, pending, TOL_MOUSE).some(c => !isDimmed(st, c.id)) || templeAt(map, pending, 6) || portalAt(map, pending, 4);
      map.getCanvas().style.cursor = hit ? 'pointer' : '';
    });
  });
  map.on('movestart', () => { map.getCanvas().style.cursor = ''; });
  map.on('click', (e) => {
    const tol = isTouch(e) ? TOL_TOUCH : TOL_MOUSE;
    // A numbered journey stop wins over the dot under it: it jumps to that step.
    const badge = badgeAt(map, e.point, Math.min(tol, 14));
    if (badge && st.onStopClick) { st.onStopClick(JSON.parse(badge.properties.steps)); return; }
    // F3 a numbered event of the open person, likewise
    const mark = st.onPersonClick ? personBadgeAt(map, e.point, Math.min(tol, 14)) : null;
    if (mark) { st.onPersonClick(JSON.parse(mark.properties.steps)); return; }
    const cands = candidatesAt(map, e.point, tol);
    if (!cands.length) {
      // F4: a temple of today, when no scripture place is under the tap
      const temple = st.onTempleClick ? templeAt(map, e.point, isTouch(e) ? 16 : 8) : null;
      if (temple) { st.onTempleClick(temple); return; }
      if (portalAt(map, e.point, isTouch(e) ? 10 : 4)) portalState(map).onClick?.(e);
      return;
    }
    const labelIds = labelsAt(map, e.point);
    // A label hit exactly means that place, even inside a dense cluster.
    if (!labelIds.length && shouldZoomIn(e.point, cands, tol, map.getZoom())) {
      map.easeTo({ center: e.lngLat, zoom: map.getZoom() + CLUSTER_ZOOM_STEP });
      return;
    }
    const id = pickPlace(e.point, cands, labelIds);
    if (id && st.onClick) st.onClick(id);
  });
}

/** Dimmed = outside the selected journey (still clickable, but no hover cue). */
const isDimmed = (st, id) => !!st.focus && id !== st.selectedId && !st.focus.full.includes(id) && !st.focus.half.includes(id);

/** Topmost numbered journey badge (or its name) within `tol` px of `point`, nearest first. */
function badgeAt(map, point, tol) {
  const layers = ['journey-badge', 'journey-badge-label'].filter(id => map.getLayer(id));
  if (!layers.length) return null;
  const box = [[point.x - tol, point.y - tol], [point.x + tol, point.y + tol]];
  const feats = map.queryRenderedFeatures(box, { layers });
  if (!feats.length) return null;
  const d = (f) => { const p = map.project(f.geometry.coordinates); return Math.hypot(p.x - point.x, p.y - point.y); };
  return feats.sort((a, b) => d(a) - d(b))[0];
}

/** Topmost numbered badge of the open person (F3 layer) within `tol` px of `point`, nearest first. */
function personBadgeAt(map, point, tol) {
  const layers = PERSON_LAYERS.filter(id => map.getLayer(id));
  if (!layers.length) return null;
  const feats = map.queryRenderedFeatures([[point.x - tol, point.y - tol], [point.x + tol, point.y + tol]], { layers });
  if (!feats.length) return null;
  const d = (f) => { const p = map.project(f.geometry.coordinates); return Math.hypot(p.x - point.x, p.y - point.y); };
  return feats.sort((a, b) => d(a) - d(b))[0];
}

const LABEL_LAYERS = ['places-selected-label', 'places-label'];

/** Ids of place labels drawn exactly under `point` (1px box), topmost first. */
function labelsAt(map, point) {
  const layers = LABEL_LAYERS.filter(id => map.getLayer(id));
  if (!layers.length) return [];
  const box = [[point.x - 1, point.y - 1], [point.x + 1, point.y + 1]];
  return map.queryRenderedFeatures(box, { layers }).filter(shownHit).map(f => f.properties.id);
}

/** The id of the temple (F4 layer) nearest `point` within `tol` px, or null. */
function templeAt(map, point, tol) {
  const layers = TEMPLE_LAYERS.filter(id => map.getLayer(id));
  if (!layers.length) return null;
  const feats = map.queryRenderedFeatures([[point.x - tol, point.y - tol], [point.x + tol, point.y + tol]], { layers });
  if (!feats.length) return null;
  const d = (f) => { const p = map.project(f.geometry.coordinates); return Math.hypot(p.x - point.x, p.y - point.y); };
  return feats.sort((a, b) => d(a) - d(b))[0].properties.id;
}

/** Called with the clicked badge's step indices (sorted). */
export function onJourneyStopClick(map, fn) {
  stateOf(map).onStopClick = fn;
}
