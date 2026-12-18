// F3 person layer: the open person's events on the world map as numbered badges in time order (one per place,
// several events at one place share it: 「2·5」), drawn as a journey's stop badges are but with no line between
// them (a life is not a route). The badge of the event shown is ink and ringed, with its place's name. A tap on
// a badge goes to that event (events.js). The marks are made by core/people.js personMarks.
import { badgeWidth } from '../core/journey.js';
import { PAPER, INK } from '../core/glyphs.js';
import { stateOf, whenReady, putSource, EMPTY, FONT_BOLD } from './state.js';
import { bindIcons } from './icons.js';

export const PERSON_LAYERS = ['person-badge'];

function addPersonLayers(map) {
  bindIcons(map);
  map.addLayer({
    id: 'person-current', type: 'circle', source: 'person-current',
    paint: { 'circle-radius': 18, 'circle-opacity': 0, 'circle-stroke-color': INK, 'circle-stroke-width': 3 },
  });
  map.addLayer({
    id: 'person-badge', type: 'symbol', source: 'person-marks',
    layout: {
      'symbol-sort-key': ['get', 'rank'],
      'icon-image': ['get', 'icon'],
      'icon-size': ['case', ['==', ['get', 'state'], 'cur'], 1.2, 1],
      'icon-allow-overlap': true,
      'icon-ignore-placement': false,
      'text-field': ['get', 'label'],
      'text-font': FONT_BOLD,
      'text-size': ['case', ['==', ['get', 'state'], 'cur'], 14, 12],
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: { 'text-color': '#fff' },
  });
  // the shown event's place, named beside its badge
  map.addLayer({
    id: 'person-name', type: 'symbol', source: 'person-marks', filter: ['==', ['get', 'state'], 'cur'],
    layout: {
      'text-field': ['get', 'name'],
      'text-font': FONT_BOLD,
      'text-size': 14,
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
      'text-radial-offset': 1.6,
      'text-allow-overlap': false,
    },
    paint: { 'text-color': INK, 'text-halo-color': PAPER, 'text-halo-width': 3, 'text-halo-blur': 0 },
  }, 'person-badge');
}

/**
 * Draws the person's marks (`marks`: core/people.js personMarks; null or [] clears) in `color` (the person's
 * first collection) and calls `onClick(steps)` with the steps of a tapped badge. Safe before the style has loaded.
 */
export function setPersonMarks(map, marks, color = INK, onClick = null) {
  const st = stateOf(map);
  st.onPersonClick = onClick;
  const list = marks || [];
  const fc = !list.length ? EMPTY : {
    type: 'FeatureCollection',
    features: list.map((m, i) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: m.coord },
      properties: {
        placeId: m.placeId, name: m.name, label: m.label, state: m.state, steps: JSON.stringify(m.steps),
        icon: `atl:badge:${m.state === 'cur' ? INK : color}:${badgeWidth(m.label)}`,
        rank: m.state === 'cur' ? -1 : i,
      },
    })),
  };
  const cur = list.find(m => m.state === 'cur');
  const ring = cur ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: cur.coord } }] } : EMPTY;
  whenReady(map, () => {
    const fresh = !map.getSource('person-marks');
    putSource(map, 'person-marks', fc);
    putSource(map, 'person-current', ring);
    if (fresh) addPersonLayers(map);
  });
}
