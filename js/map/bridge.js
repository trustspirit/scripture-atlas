// Map side of the Book of Mormon bridge: the sea crossing after the Lehi journey's last stop, and the
// portal beside the Americas that leads into the schematic.
import { portalGeoJSON, crossingFade, PORTAL_LOW_ZOOM } from '../core/bridge.js';
import { reducedMotion } from '../env.js';
import { faceOf } from '../core/vessel.js';
import { PAPER, BOM_GREEN } from '../core/glyphs.js';
import { whenReady, putSource, EMPTY, FONT_BOLD } from './state.js';
import { canvasImage, PR, bindIcons } from './icons.js';

// ---------- sea crossing (bridge to the schematic) ----------
// The crossing after the last stop of a journey that continues on the schematic (Lehi): a faint dotted
// line — purely illustrative, the route is unknown — and the ship sailing along it. GL layers only.
/**
 * `crossing`: {coords: [[lng, lat]...], ship: {coord, bearing} | null, color} or null to clear.
 * Safe before the style is ready.
 */
export function setCrossing(map, crossing) {
  whenReady(map, () => {
    if (!crossing) {
      for (const id of ['crossing-ship', 'crossing-label', 'crossing-line']) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource('bridge-crossing')) map.getSource('bridge-crossing').setData(EMPTY); // kept: see putSource
      return;
    }
    bindIcons(map);
    const color = crossing.color || BOM_GREEN;
    const end = crossing.coords[crossing.coords.length - 1];
    const fc = {
      type: 'FeatureCollection',
      features: [
        // the dotted line fades out at sea (core/bridge.js crossingFade): it never reaches a coast
        ...crossingFade(crossing.coords).map(p => ({
          type: 'Feature', properties: { part: 'line', o: p.opacity },
          geometry: { type: 'LineString', coordinates: p.coords },
        })),
        ...(crossing.label ? [{ type: 'Feature', properties: { part: 'label', text: crossing.label }, geometry: { type: 'Point', coordinates: end } }] : []),
        ...(crossing.ship ? [{
          type: 'Feature', properties: { part: 'ship', face: faceOf(crossing.ship.bearing), o: crossing.ship.opacity ?? 1 },
          geometry: { type: 'Point', coordinates: crossing.ship.coord },
        }] : []),
      ],
    };
    putSource(map, 'bridge-crossing', fc);
    if (map.getLayer('crossing-line')) return;
    map.addLayer({
      id: 'crossing-line', type: 'line', source: 'bridge-crossing', filter: ['==', ['get', 'part'], 'line'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': 2.6, 'line-opacity': ['get', 'o'], 'line-dasharray': [0, 2.4] },
    });
    map.addLayer({
      id: 'crossing-label', type: 'symbol', source: 'bridge-crossing', filter: ['==', ['get', 'part'], 'label'],
      layout: {
        'text-field': ['get', 'text'], 'text-font': FONT_BOLD, 'text-size': 13, 'text-line-height': 1.3,
        'text-max-width': 13, 'text-anchor': 'top', 'text-offset': [0, 0.9],
        'text-allow-overlap': true, 'text-ignore-placement': true,
      },
      paint: { 'text-color': '#135A25', 'text-halo-color': PAPER, 'text-halo-width': 2.2, 'text-halo-blur': 0.3 },
    });
    map.addLayer({
      id: 'crossing-ship', type: 'symbol', source: 'bridge-crossing', filter: ['==', ['get', 'part'], 'ship'],
      layout: {
        'icon-image': ['concat', 'atl:ship-', ['get', 'face'], ':', color],
        'icon-rotation-alignment': 'viewport',
        'icon-anchor': 'bottom',
        'icon-offset': [0, 8],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': ['get', 'o'] },
    });
  });
}

// ---------- Book of Mormon portal ----------
// A bracket at sea beside the Americas as a whole, labelled "몰몬경 미 대륙 · 개략도로 보기". It never
// points at a region (the Church takes no position on Book of Mormon geography). Shown only while
// zoomed out with the Americas in view (core/bridge.js portalVisible); clicking it enters the schematic.
const PORTAL_LAYERS = ['portal-line', 'portal-label', 'portal-label-low'];
const portals = new WeakMap();
export const portalState = (map) => {
  if (!portals.has(map)) portals.set(map, { on: false, onClick: null });
  return portals.get(map);
};

/** Topmost visible portal feature within `tol` px of `point`, or null. */
export function portalAt(map, point, tol) {
  if (!portalState(map).on) return null;
  const layers = PORTAL_LAYERS.filter(id => map.getLayer(id));
  if (!layers.length) return null;
  const box = [[point.x - tol, point.y - tol], [point.x + tol, point.y + tol]];
  return map.queryRenderedFeatures(box, { layers })[0] || null;
}

/** White box with a green rule, stretched behind the portal label (nine-slice: the rule stays 1.5 px). */
function addPortalBox(map) {
  if (map.hasImage('portal-box')) return;
  const n = 24;
  const img = canvasImage(n, n, g => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, n, n);
    g.lineWidth = 1.5; g.strokeStyle = BOM_GREEN; g.strokeRect(0.75, 0.75, n - 1.5, n - 1.5);
  });
  map.addImage('portal-box', img, { pixelRatio: PR, stretchX: [[4 * PR, 20 * PR]], stretchY: [[4 * PR, 20 * PR]] });
}

function addPortalLayers(map) {
  if (map.getSource('bom-portal')) return;
  addPortalBox(map);
  map.addSource('bom-portal', { type: 'geojson', data: portalGeoJSON() });
  const before = map.getLayer('places-symbol') ? 'places-symbol' : undefined;
  map.addLayer({
    id: 'portal-line', type: 'line', source: 'bom-portal', filter: ['==', ['get', 'part'], 'bracket'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': BOM_GREEN, 'line-width': 1.6, 'line-dasharray': [3, 2.5], 'line-opacity': 0 },
  }, before);
  const label = (id, part, size, zoom) => ({
    id, type: 'symbol', source: 'bom-portal', filter: ['==', ['get', 'part'], part], ...zoom,
    layout: {
      'text-field': ['get', 'text'],
      'text-font': FONT_BOLD,
      'text-size': size,
      'text-line-height': 1.3,
      'text-justify': 'left',
      'text-max-width': 30,
      'text-anchor': 'left',
      'text-offset': [1.1, 0],
      'text-allow-overlap': true,
      'text-ignore-placement': true,
      'icon-image': 'portal-box',
      'icon-text-fit': 'both',
      'icon-text-fit-padding': [5, 9, 5, 9],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
    paint: { 'text-color': '#135A25', 'text-opacity': 0, 'icon-opacity': 0 },
  });
  // Zoomed far out the label moves south (and shrinks) so it stays off West Africa (core/bridge.js).
  map.addLayer(label('portal-label', 'label', 13, { minzoom: PORTAL_LOW_ZOOM }));
  map.addLayer(label('portal-label-low', 'label-low', ['interpolate', ['linear'], ['zoom'], 0.5, 10.5, PORTAL_LOW_ZOOM, 12], { maxzoom: PORTAL_LOW_ZOOM }));
}

// Phones: a one-line pill with small type and a thinner bracket, so the portal does not take over a
// narrow map; it hangs on the west side of the bracket (toward the map's middle), so it is never cut
// off by the right edge at 320px. Wide screens keep the two-line box east of the bracket.
const PORTAL_SIZE = {
  wide: { field: ['get', 'text'], size: 13, low: ['interpolate', ['linear'], ['zoom'], 0.5, 10.5, PORTAL_LOW_ZOOM, 12], pad: [5, 9, 5, 9], line: 1.6, anchor: 'left', offset: [1.1, 0] },
  compact: { field: ['get', 'short'], size: 12, low: 11, pad: [3, 7, 3, 7], line: 1.1, anchor: 'right', offset: [-1.1, 0] },
};
function applyPortalSize(map, compact) {
  const ps = portalState(map);
  const key = compact ? 'compact' : 'wide';
  if (ps.sized === key) return;
  ps.sized = key;
  const z = PORTAL_SIZE[key];
  for (const layer of ['portal-label', 'portal-label-low']) {
    map.setLayoutProperty(layer, 'text-field', z.field);
    map.setLayoutProperty(layer, 'text-size', layer === 'portal-label' ? z.size : z.low);
    map.setLayoutProperty(layer, 'icon-text-fit-padding', z.pad);
    map.setLayoutProperty(layer, 'text-anchor', z.anchor);
    map.setLayoutProperty(layer, 'text-offset', z.offset);
  }
  map.setPaintProperty('portal-line', 'line-width', z.line);
}

/**
 * Shows or hides the portal (fades; instant under reduced motion). `onClick(e)` is called with the
 * map click event. Safe before the style is ready.
 */
export function setPortal(map, { visible, onClick, compact } = {}) {
  const ps = portalState(map);
  if (onClick) ps.onClick = onClick;
  if (visible !== undefined) ps.on = !!visible;
  if (compact !== undefined) ps.compact = !!compact;
  whenReady(map, () => {
    addPortalLayers(map);
    applyPortalSize(map, ps.compact);
    const t = { duration: reducedMotion() ? 0 : 240, delay: 0 };
    const op = ps.on ? 1 : 0;
    // shown, the box claims its room and the place names under it yield (MapLibre places the higher layer
    // first): 상파울루 and its neighbours ran under it. Hidden (opacity 0), it must claim nothing.
    for (const layer of ['portal-label', 'portal-label-low']) {
      map.setLayoutProperty(layer, 'text-ignore-placement', !ps.on);
      map.setLayoutProperty(layer, 'icon-ignore-placement', !ps.on);
    }
    for (const [layer, props] of [['portal-line', ['line-opacity']], ['portal-label', ['text-opacity', 'icon-opacity']], ['portal-label-low', ['text-opacity', 'icon-opacity']]]) {
      for (const prop of props) {
        map.setPaintProperty(layer, `${prop}-transition`, t);
        map.setPaintProperty(layer, prop, layer === 'portal-line' ? op * 0.85 : op);
      }
    }
  });
}
