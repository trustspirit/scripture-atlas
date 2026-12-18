// The open journey on the map: its route (land, sea, uncertain and alternate legs; the reached part while
// playing), footprints and direction chevrons, the traveller, the current-stop ring and the numbered stop
// badges with their names.
import { badgeWidth } from '../core/journey.js';
import { faceOf } from '../core/vessel.js';
import { PAPER, INK } from '../core/glyphs.js';
import { stateOf, whenReady, putSource, EMPTY, FONT_BOLD, SEA_HALO } from './state.js';
import { bindIcons } from './icons.js';
import { applyBadgeSelection, refreshFallback } from './places.js';

const TODO_GREY = '#6E6E6E';

// ---------- journey ----------
// Layer stack (bottom → top). Lines, prints and arrows sit under the place dots; the traveller,
// the current-stop ring, the numbered stop badges and their names sit above everything.
//   journey-casing, journey-line, journey-line-dashed, journey-line-sea      whole route
//   journey-line-rail, journey-line-ticks, journey-line-air                    train legs (thin line with ticks), flights
//   journey-progress-casing, journey-progress-line(-dashed, -sea, …)         reached part (player)
//   journey-foot                  footprints, hoof prints or wheel ruts along reached land legs (player, Task 61)
//   journey-arrows                one direction chevron per leg (line-center)
//   — places-symbol / places-selected / places-label —
//   journey-traveler              ship/boat on water, train, car, plane, or an ink dot (vehicle unknown)
//   journey-current               ring on the current stop
//   journey-badge-label, journey-badge   stop names, then numbered stops (1, 2, "1·5") and start/end square on top
// Line styles: solid = land, dotted = sea/river, dashed = uncertain land leg, thin with ticks = railway,
// thin long dashes = flight (Task 61).
const JOURNEY_SOURCES = ['journey', 'journey-progress', 'journey-foot', 'journey-traveler', 'journey-current', 'journey-badges'];
const JOURNEY_LAYERS = [
  'journey-alt', 'journey-alt-label',
  ...['journey', 'journey-progress'].flatMap(p => [`${p}-casing`, `${p}-line`, `${p}-line-dashed`, `${p}-line-sea`, `${p}-line-rail`, `${p}-line-ticks`, `${p}-line-air`]),
  'journey-foot', 'journey-arrows', 'journey-traveler', 'journey-current', 'journey-badge', 'journey-badge-label',
];
// Route lines; the faint alternate routes (Task 17, `alt`) have their own layers.
const isAlt = ['==', ['get', 'alt'], true];
const isLine = ['all', ['==', ['geometry-type'], 'LineString'], ['!', isAlt]];
const isSea = ['in', ['get', 'mode'], ['literal', ['sea', 'river']]];
const isAir = ['==', ['get', 'mode'], 'air'];
const isRail = ['all', ['==', ['get', 'mode'], 'land'], ['==', ['get', 'vehicle'], 'train']];
const isDashed = ['==', ['get', 'dashed'], true];
// A leg retracing earlier ones is shifted to its right so every pass stays distinguishable: out and
// back already fall on opposite sides, so passes 1–2 sit one step out, passes 3–4 two steps, …
const BACK_OFFSET = 4;
const passStep = ['ceil', ['/', ['coalesce', ['get', 'pass'], ['case', ['==', ['get', 'back'], true], 1, 0]], 2]];
const lineOffset = ['*', BACK_OFFSET, passStep];
/** Track mark offset (icon units): walker's left/right foot (ruts, side 'C', run in the middle) plus the pass shift. */
function footOffset(size) {
  const out = ['case'];
  const side = ['get', 'side'];
  for (const k of [1, 2, 3]) {
    out.push(['all', ['==', side, 'L'], ['==', passStep, k]], ['literal', [(-6 + k * BACK_OFFSET) / size, 0]]);
    out.push(['all', ['==', side, 'C'], ['==', passStep, k]], ['literal', [(k * BACK_OFFSET) / size, 0]]);
    out.push(['==', passStep, k], ['literal', [(6 + k * BACK_OFFSET) / size, 0]]);
  }
  out.push(['==', side, 'L'], ['literal', [-6 / size, 0]], ['==', side, 'C'], ['literal', [0, 0]], ['literal', [6 / size, 0]]);
  return out;
}

function clearJourney(map) {
  for (const id of JOURNEY_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of JOURNEY_SOURCES) if (map.getSource(id)) map.getSource(id).setData(EMPTY);
}

function addJourneyLayers(map, source, prefix, color, width) {
  const before = map.getLayer('places-symbol') ? 'places-symbol' : undefined;
  // White casing keeps the line legible on relief and on satellite imagery (fainter under sea dots).
  map.addLayer({
    id: `${prefix}-casing`, type: 'line', source, filter: isLine,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': PAPER, 'line-width': width + 3, 'line-opacity': ['case', isSea, 0.5, 0.9], 'line-offset': lineOffset },
  }, before);
  // a journey whose stop order is only approximate (orderApproximate) is drawn softer
  const line = { 'line-color': color, 'line-width': width, 'line-offset': lineOffset, 'line-opacity': ['case', ['==', ['get', 'loose'], true], 0.55, 1] };
  // line-dasharray cannot be data-driven, so each line style gets its own layer.
  map.addLayer({
    id: `${prefix}-line`, type: 'line', source,
    filter: ['all', isLine, ['!', isSea], ['!', isAir], ['!', isRail], ['!', isDashed]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: line,
  }, before);
  map.addLayer({
    id: `${prefix}-line-dashed`, type: 'line', source,
    filter: ['all', isLine, ['!', isSea], ['!', isAir], isDashed],
    layout: { 'line-join': 'round' },
    paint: { ...line, 'line-dasharray': [2.4, 1.4] },
  }, before);
  // Train legs (Task 61): the engraved railway sign, a thin line crossed by short ticks. The ticks are a
  // wide line of very short dashes (dash lengths scale with the width), so each dash is a cross bar.
  map.addLayer({
    id: `${prefix}-line-rail`, type: 'line', source,
    filter: ['all', isLine, isRail, ['!', isDashed]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { ...line, 'line-width': Math.max(1.2, width * 0.45) },
  }, before);
  map.addLayer({
    id: `${prefix}-line-ticks`, type: 'line', source,
    filter: ['all', isLine, isRail],
    layout: { 'line-join': 'round' },
    paint: { ...line, 'line-width': width + 4.5, 'line-dasharray': [0.16, 1.1] },
  }, before);
  // Flights: thin long dashes, no ground followed.
  map.addLayer({
    id: `${prefix}-line-air`, type: 'line', source,
    filter: ['all', isLine, isAir],
    layout: { 'line-join': 'round' },
    paint: { ...line, 'line-width': Math.max(1.2, width * 0.45), 'line-dasharray': [7, 4] },
  }, before);
  // Sea and river legs: round dots (zero-length dashes with round caps).
  map.addLayer({
    id: `${prefix}-line-sea`, type: 'line', source,
    filter: ['all', isLine, isSea],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { ...line, 'line-width': width + 0.5, 'line-dasharray': [0, 1.9] },
  }, before);
}

/**
 * Alternate routes other scholars propose (Task 17): a thin, faint dashed line under the route, named
 * along the line. Never played, so it stays in the collection colour while the route turns grey.
 */
function addAltLayers(map, color) {
  const before = map.getLayer('places-symbol') ? 'places-symbol' : undefined;
  map.addLayer({
    id: 'journey-alt', type: 'line', source: 'journey', filter: isAlt,
    layout: { 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': 2, 'line-opacity': 0.45, 'line-dasharray': [1, 2.2] },
  }, before);
  map.addLayer({
    id: 'journey-alt-label', type: 'symbol', source: 'journey', filter: isAlt,
    layout: {
      'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': FONT_BOLD, 'text-size': 11.5,
      'text-offset': [0, -0.9], 'symbol-spacing': 400, 'text-allow-overlap': false,
    },
    paint: { 'text-color': color, 'text-opacity': 0.8, 'text-halo-color': PAPER, 'text-halo-width': 2 },
  }, before);
}

const FOOT_SIZE = 1.15;

const BADGE_TEXT = ['Noto Sans Bold'];

/**
 * Draws the journey: `fc` is the whole route, `progressFc` the part reached so far. With progress
 * the unreached part is grey; without, the whole route is drawn in the collection colour.
 * Idempotent: replaces any previous journey. Pass null to clear.
 */
export function setJourney(map, fc, color = INK, { progressFc = null } = {}) {
  const st = stateOf(map);
  st.journeyColor = color;
  whenReady(map, () => {
    clearJourney(map);
    if (!fc) return;
    bindIcons(map);
    const playing = !!progressFc;
    putSource(map, 'journey', fc);
    addAltLayers(map, color);
    addJourneyLayers(map, 'journey', 'journey', playing ? TODO_GREY : color, playing ? 2.5 : 3.5);
    putSource(map, 'journey-progress', progressFc || EMPTY);
    addJourneyLayers(map, 'journey-progress', 'journey-progress', color, 2.5);
    const below = map.getLayer('places-symbol') ? 'places-symbol' : undefined;
    putSource(map, 'journey-foot', EMPTY);
    map.addLayer({
      id: 'journey-foot', type: 'symbol', source: 'journey-foot',
      layout: {
        // footprints alternate left/right; hoof prints too; ruts run down the middle (Task 61)
        'icon-image': ['match', ['get', 'mark'],
          'hoof', ['concat', 'atl:hoof:', color],
          'rut', ['concat', 'atl:rut:', color],
          ['concat', 'atl:foot-', ['get', 'side'], ':', color]],
        'icon-rotate': ['get', 'bearing'],
        'icon-rotation-alignment': 'map',
        'icon-pitch-alignment': 'map',
        // icon-offset is in icon units, rotated with the print: +x is to the walker's right.
        'icon-offset': footOffset(FOOT_SIZE),
        'icon-size': FOOT_SIZE,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': ['case', ['get', 'cur'], 1, 0.45] },
    }, below);
    map.addLayer({
      id: 'journey-arrows', type: 'symbol', source: 'journey', filter: ['all', isLine, ['==', ['get', 'arrow'], true]],
      layout: {
        'symbol-placement': 'line-center',
        'icon-image': `atl:arrow:${playing ? TODO_GREY : color}`,
        'icon-rotate': 90, // the chevron is drawn pointing north; along a line, 0 means "east"
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': false,
        'icon-ignore-placement': true,
        'icon-padding': 0,
      },
    }, below);
    putSource(map, 'journey-traveler', EMPTY);
    map.addLayer({
      id: 'journey-traveler', type: 'symbol', source: 'journey-traveler',
      layout: {
        // A side view stays upright; it only turns to face west or east (see faceOf). Train, car and plane
        // are ink (journey colour only on the ship's sail); the dot has no side.
        'icon-image': ['match', ['get', 'kind'],
          'dot', `atl:dot:${INK}`,
          ['concat', 'atl:', ['get', 'kind'], '-', ['get', 'face'], ':', color]],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'icon-anchor': ['match', ['get', 'kind'], 'dot', 'center', 'bottom'],
        'icon-offset': ['match', ['get', 'kind'], 'dot', ['literal', [0, 0]], ['literal', [0, 8]]],
        'icon-size': 1,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
    putSource(map, 'journey-current', EMPTY);
    map.addLayer({
      id: 'journey-current', type: 'circle', source: 'journey-current',
      paint: {
        'circle-radius': 18, 'circle-opacity': 0,
        'circle-stroke-color': INK, 'circle-stroke-width': 3,
      },
    });
    putSource(map, 'journey-badges', st.badges || EMPTY);
    map.addLayer({
      id: 'journey-badge', type: 'symbol', source: 'journey-badges',
      layout: {
        'symbol-sort-key': ['get', 'rank'],
        'icon-image': ['get', 'icon'],
        'icon-size': ['case', ['==', ['get', 'state'], 'cur'], 1.2, 1],
        'icon-allow-overlap': true,
        'icon-ignore-placement': false,
        'text-field': ['get', 'label'],
        'text-font': BADGE_TEXT,
        'text-size': ['case', ['==', ['get', 'state'], 'cur'], 14, 12],
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': '#fff',
        'icon-opacity': ['case', ['==', ['get', 'state'], 'todo'], 0.5, 1],
        'text-opacity': ['case', ['==', ['get', 'state'], 'todo'], 0.75, 1],
      },
    });
    // Stop names beside the badges; they avoid the badges and each other (collision on). MapLibre places the
    // top layer's symbols first, so the names sit just under the badge layer: every badge is placed (and
    // claims its box) before any name. A name never lands on or beside another stop's badge — where its
    // sides are taken it is hidden (the current stop's name goes first, then start/end, then in order) —
    // so on phones a name never reads as another marker's (Task 17: 커틀랜드/뉴욕시).
    map.addLayer({
      id: 'journey-badge-label', type: 'symbol', source: 'journey-badges',
      layout: {
        'symbol-sort-key': ['get', 'rank'],
        'text-field': ['case', ['!=', ['get', 'tag'], ''],
          ['format', ['get', 'name'], {}, '  ', {}, ['get', 'tag'], { 'font-scale': 0.82, 'text-font': ['literal', FONT_BOLD] }],
          ['get', 'name']],
        'text-font': FONT_BOLD,
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 13, 8, 14.5],
        // sides tried in order, each at the badge's radial offset; a stop near a screen edge tries the side
        // facing in first and the side facing out last (Task 47 review: on a phone 「샤론 … 외 2곳 출발」 and
        // 「카테지 … 외 3곳 도착」 ran off the map)
        'text-variable-anchor-offset': BADGE_LABEL_OFFSETS,
        'text-justify': 'auto',
        'text-allow-overlap': false,
        'text-padding': 2,
      },
      // The selected place's stop name: emphasised in place, or hidden (still holding its spot) when the
      // stop is merged and the selected name is drawn instead. Paint only: no stop name moves.
      paint: {
        'text-color': ['case', BADGE_SEL, INK, ['==', ['get', 'state'], 'todo'], '#555555', INK],
        'text-halo-color': ['case', BADGE_SEL, PAPER, SEA_HALO],
        'text-halo-width': ['case', BADGE_SEL, 3.2, 2.4],
        'text-halo-blur': 0,
        'text-opacity': ['case', ['boolean', ['feature-state', 'hide'], false], 0, 1],
      },
    }, 'journey-badge');
    applyBadgeSelection(map);
    refreshFallback(map);
  });
}
const BADGE_SEL = ['boolean', ['feature-state', 'sel'], false];

// Stop-name sides (text-variable-anchor-offset). The radial offset grows with the badge's pill width w
// (0.9 + 0.035·w em), stepped every 8 px of w since an offset collection is a literal.
const BADGE_SIDES = {
  '': ['left', 'right', 'top', 'bottom', 'top-left', 'bottom-right'],
  e: ['right', 'top', 'bottom', 'bottom-right', 'left', 'top-left'], // near the right edge: name to the west
  w: ['left', 'top', 'bottom', 'top-left', 'right', 'bottom-right'], // near the left edge: name to the east
};
const SIDE_DIR = { left: [1, 0], right: [-1, 0], top: [0, 1], bottom: [0, -1], 'top-left': [Math.SQRT1_2, Math.SQRT1_2], 'bottom-right': [-Math.SQRT1_2, -Math.SQRT1_2] };
const sideOffsets = (order, w) => {
  const r = 0.9 + 0.035 * w;
  return ['literal', order.flatMap(a => [a, SIDE_DIR[a].map(d => Math.round(d * r * 100) / 100)])];
};
const BADGE_W_STEPS = Array.from({ length: 14 }, (_, i) => 22 + i * 8); // 22 … 126 px
const byWidth = (order) => ['step', ['get', 'w'], sideOffsets(order, BADGE_W_STEPS[0] + 4),
  ...BADGE_W_STEPS.slice(1).flatMap(w => [w, sideOffsets(order, w + 4)])];
const BADGE_LABEL_OFFSETS = ['match', ['get', 'edge'], 'e', byWidth(BADGE_SIDES.e), 'w', byWidth(BADGE_SIDES.w), byWidth(BADGE_SIDES[''])];
const BADGE_TEXT_PX = 14.5;

/**
 * Which screen edge a stop name would run past from badge b at screen x (px): 'e' | 'w' | ''.
 * The name's width is estimated (one em a Hangul letter; the 출발/도착 tag at 0.82).
 */
function edgeOf(x, b, tag, w, width) {
  if (x === undefined || !width) return '';
  const r = (0.9 + 0.035 * w) * BADGE_TEXT_PX;
  const len = (String(b.name || '').length + (tag ? 2 + tag.length * 0.82 : 0)) * BADGE_TEXT_PX * 0.92;
  const roomE = width - 4 - x - r, roomW = x - r - 4;
  if (len <= roomE && (len <= roomW || x < width / 2)) return roomW >= len ? '' : 'w';
  if (len <= roomW) return 'e';
  return roomW > roomE ? 'e' : 'w'; // fits neither side: the roomier one
}

/**
 * Numbered stop markers. `badges`: [{coord, placeId, name, label, steps, role, state}] where role ∈
 * start | end | startend | mid and state ∈ all | done | cur | todo. null clears.
 */
export function setJourneyBadges(map, badges) {
  const st = stateOf(map);
  const color = st.journeyColor || INK;
  const width = map.getCanvas().clientWidth;
  const fc = {
    type: 'FeatureCollection',
    features: (badges || []).map((b, i) => {
      const w = badgeWidth(b.label);
      const square = b.role !== 'mid';
      const fill = b.state === 'cur' ? INK : color;
      const tag = b.role === 'startend' ? '출발·도착' : b.role === 'start' ? '출발' : b.role === 'end' ? '도착' : '';
      return {
        type: 'Feature',
        id: i, // feature-state key (stop-name emphasis)
        geometry: { type: 'Point', coordinates: b.coord },
        properties: {
          placeId: b.placeId, members: `|${(b.members || [b.placeId]).join('|')}|`, name: b.name, label: b.label, steps: JSON.stringify(b.steps), state: b.state, tag, w,
          edge: edgeOf(b.x, b, tag, w, width),
          icon: `atl:${square ? 'badge-sq' : 'badge'}:${fill}:${w}`,
          // Lower rank = placed first: current, then start/end, then the rest in order.
          rank: b.state === 'cur' ? -2 : square ? -1 : i,
        },
      };
    }),
  };
  st.badges = fc;
  whenReady(map, () => {
    const src = map.getSource('journey-badges');
    if (!src) return;
    src.setData(fc);
    // ids are list positions, so a new list re-keys them
    map.removeFeatureState({ source: 'journey-badges' });
    st.cover = undefined;
    applyBadgeSelection(map);
    refreshFallback(map);
  });
}

/**
 * Track marks (`foot`: [{coord, bearing, side, mark: foot|hoof|rut, cur, back}]; undefined leaves them as they
 * are) and the traveller (`traveler`: {coord, bearing, kind: ship|boat|train|car|plane|dot} | null).
 */
export function setJourneyTravel(map, foot, traveler) {
  whenReady(map, () => {
    const f = map.getSource('journey-foot');
    const t = map.getSource('journey-traveler');
    if (f && foot !== undefined) {
      f.setData({
        type: 'FeatureCollection',
        features: (foot || []).map(p => ({
          type: 'Feature', geometry: { type: 'Point', coordinates: p.coord },
          properties: { bearing: p.bearing, side: p.side, mark: p.mark || 'foot', cur: !!p.cur, back: !!p.back, pass: p.pass || 0 },
        })),
      });
    }
    if (t) {
      t.setData({
        type: 'FeatureCollection',
        features: traveler ? [{
          type: 'Feature', geometry: { type: 'Point', coordinates: traveler.coord },
          properties: { bearing: traveler.bearing, kind: traveler.kind, face: faceOf(traveler.bearing) },
        }] : [],
      });
    }
  });
}

/** Updates only the reached (progress) part of the journey drawn by setJourney. */
export function setJourneyProgress(map, progressFc) {
  whenReady(map, () => {
    const src = map.getSource('journey-progress');
    if (src) src.setData(progressFc);
  });
}

/** Rings the current stop ([lng, lat]) of the playing journey; null clears. */
export function setJourneyCurrent(map, coord) {
  whenReady(map, () => {
    const src = map.getSource('journey-current');
    if (!src) return;
    src.setData({
      type: 'FeatureCollection',
      features: coord ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: coord } }] : [],
    });
  });
}
