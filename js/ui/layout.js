// Layout state mirrored on <html> (CSS decides what shows where) and the map's unobstructed area.
import { isMobile, onMobileChange } from './sheet.js';
import { padFromRects } from '../core/padding.js';

/** Which panels are open, derived from the store. Drawer = a selected place, unless the player is up. */
export function layoutOf(state) {
  return {
    view: state.view,
    journey: !!state.selectedJourneyId,
    player: !!(state.selectedJourneyId && state.player),
    place: !!(state.selectedPlaceId && !(state.selectedJourneyId && state.player)),
  };
}

export function applyLayout(state) {
  const l = layoutOf(state);
  const ds = document.documentElement.dataset;
  ds.view = l.view;
  for (const k of ['journey', 'player', 'place']) {
    if (l[k]) ds[k] = 'true'; else delete ds[k];
  }
  return l;
}

/**
 * Panels live in #stage on desktop and inside the bottom sheet on phones. `parts` maps an element
 * to its mobile parent; desktop parent is `home`.
 */
export function mountResponsive(home, parts) {
  const place = () => {
    for (const [node, mobileParent] of parts) (isMobile() ? mobileParent : home).append(node);
  };
  onMobileChange(place);
  place();
}

const OVERLAYS = ['#index', '#drawer', '#ruler', '#player', '#sheet', '#topbar'];

/**
 * The free area (px from each edge) the panels floating over the map leave (core/padding.js): each visible
 * overlay that intersects the map counts against the side it hugs. fitBounds/cameraForBounds take it as
 * `padding`; easeTo/flyTo only through freeCamera (a one-off offset — padding there would stay on the map).
 * The phone list drawer is not counted: it is a passing overlay and never moves the camera.
 */
export function mapPadding(extra = 32) {
  const m = document.getElementById('map').getBoundingClientRect();
  const rects = OVERLAYS.map(sel => document.querySelector(sel)).filter(Boolean).map(n => n.getBoundingClientRect());
  return padFromRects(m, rects, { extra });
}

export { isMobile };
