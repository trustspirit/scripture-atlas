// Layout state mirrored on <html> (CSS decides what shows where) and the map's unobstructed area.
import { isMobile, onMobileChange } from './sheet.js';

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
 * Padding (px) that keeps fitBounds/flyTo targets clear of the panels floating over the map.
 * Each visible overlay that intersects the map counts against the side it hugs.
 */
export function mapPadding(extra = 32) {
  const mapEl = document.getElementById('map');
  const m = mapEl.getBoundingClientRect();
  const pad = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const sel of OVERLAYS) {
    const node = document.querySelector(sel);
    if (!node) continue;
    const r = node.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom <= m.top || r.top >= m.bottom || r.right <= m.left || r.left >= m.right) continue;
    const wide = r.width >= m.width * 0.6;
    const tall = r.height >= m.height * 0.6;
    if (wide && r.bottom >= m.bottom - 1) pad.bottom = Math.max(pad.bottom, m.bottom - r.top);
    else if (wide && r.top <= m.top + 24) pad.top = Math.max(pad.top, r.bottom - m.top);
    else if (tall && r.left <= m.left + 1) pad.left = Math.max(pad.left, r.right - m.left);
    else if (tall && r.right >= m.right - 1) pad.right = Math.max(pad.right, m.right - r.left);
  }
  // Phones: the route legend sits under the top bar, across most of the width.
  const legend = isMobile() && mapEl.querySelector('.atl-legend:not([hidden])');
  if (legend) {
    const r = legend.getBoundingClientRect();
    if (r.height && r.top < m.top + m.height * 0.4) pad.top = Math.max(pad.top, r.bottom - m.top);
  }
  const out = {};
  for (const k of Object.keys(pad)) out[k] = Math.round(pad[k] + extra);
  // Never leave less than ~120px of map in either direction.
  const fix = (a, b, size) => {
    const over = out[a] + out[b] - (size - 120);
    if (over > 0) { const s = (size - 120) / (out[a] + out[b]); out[a] = Math.floor(out[a] * s); out[b] = Math.floor(out[b] * s); }
  };
  fix('left', 'right', m.width);
  fix('top', 'bottom', m.height);
  return out;
}

export { isMobile };
