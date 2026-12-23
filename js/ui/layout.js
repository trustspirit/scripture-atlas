// Layout state mirrored on <html> (CSS decides what shows where) and the map's unobstructed area.
import { isMobile, onMobileChange } from '../env.js';
import { padFromRects, homeView } from '../core/padding.js';

/**
 * Which panels are open, derived from the store. Drawer = a selected place or temple (F4), unless the player is up.
 * `journey`: the index shows a detail instead of the lists — a journey's, or a person's (F3, `person` too).
 */
export function layoutOf(state) {
  return {
    view: state.view,
    journey: !!(state.selectedJourneyId || state.selectedPersonId),
    person: !!(state.selectedPersonId && !state.selectedJourneyId),
    player: !!(state.selectedJourneyId && state.player),
    place: !!((state.selectedPlaceId || state.selectedTempleId) && !(state.selectedJourneyId && state.player)),
    // the search is in use: its results show in the index over an open journey, player or card (wide screens)
    search: !!(state.queryLive && (state.query || '').trim()),
  };
}

/**
 * The tab that names what the index shows: the journey or person open there, the one kind of a search's results (none
 * while it shows every kind), else the list. null on the start panel, which is no tab's list.
 */
export function tabOf(state) {
  if (state.intro) return null;
  const open = state.selectedJourneyId ? 'journeys' : state.selectedPersonId ? 'people' : null;
  if ((state.query || '').trim() && (state.queryLive || !open)) return state.queryKind || null;
  return open || state.view;
}

/** The tab a link opens on (`linked`: core/hash.js stateFromHash). */
export function firstTab(linked) {
  if (linked.selectedJourneyId) return 'journeys';
  return linked.selectedPersonId ? 'people' : linked.selectedPlaceId ? 'places' : 'journeys';
}

export function applyLayout(state) {
  const l = layoutOf(state);
  const ds = document.documentElement.dataset;
  ds.view = l.view;
  for (const k of ['journey', 'person', 'player', 'place', 'search']) {
    if (l[k]) ds[k] = 'true'; else delete ds[k];
  }
  return l;
}

/**
 * Panels live in #stage on desktop and inside the bottom sheet on phones. `parts` maps an element
 * to its mobile parent; desktop parent is `home`, appended in `parts` order (= Tab order), or put before
 * the optional third entry.
 */
export function mountResponsive(home, parts) {
  const place = () => {
    for (const [node, mobileParent, before] of parts) {
      if (isMobile()) mobileParent.append(node);
      else if (before && before.parentNode === home) home.insertBefore(node, before);
      else home.append(node);
    }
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

/** The first view (core/padding.js) for the map the panels leave free now. */
export function homeBounds() {
  const m = document.getElementById('map').getBoundingClientRect();
  const p = mapPadding(0);
  return homeView(m.width - p.left - p.right, m.height - p.top - p.bottom);
}

/**
 * A camera move into the free map that, on phones, runs once more when the sheet next settles (the card's sheet
 * is still rising when it starts). Returns `frame(ease, still)`: `ease()` runs now, and again on the next
 * `sheet:snap` while `still()` holds. One listener per framer, the latest move replacing any that is still
 * waiting, so they never pile up as the reader steps on (review M4, M5).
 */
export function snapFramer() {
  let waiting = null;
  let bound = false;
  return (ease, still = () => true) => {
    ease();
    waiting = isMobile() ? { ease, still } : null;
    if (!waiting || bound) return;
    bound = true;
    addEventListener('sheet:snap', () => {
      const w = waiting;
      waiting = null;
      if (w && w.still()) w.ease();
    });
  };
}
