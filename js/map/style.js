// MapLibre style, d1 「동판 지도책」 (copperplate atlas): white plate paper, a light relief, pale blue seas
// with two faint engraved water lines along every coast (z5–z8), faint modern borders only when zoomed in, and a
// few Korean sea names. No roads, no modern place labels. Overlays (places, journeys) are added by map.js.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';

export const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

export const COLORS = {
  land: '#FBFBF8',
  water: '#E4ECF0',
  waterLine: '#AFC4D1', // light blue-grey, never ink
  coast: '#5F8299',
  waterway: '#7FA3B8',
  border: '#C9CCC8',
  seaLabel: '#3F6E8A',
};

// Water lines (수선): two faint offset lines in the water along each coast, only at z5–z8. Below z5 the
// tiles are too coarse (coasts turn into staircases); above z8 labels crowd the coast. They sit in the
// base style, under every label and symbol, and are hidden with the rest of the vector base on satellite. The sea's
// only: round a narrow reservoir (Korea has hundreds) they ran together into a dark blot.
const WATER_RINGS = [
  { offset: 4, width: 0.5, opacity: 0.45 },
  { offset: 9, width: 0.45, opacity: 0.22 },
];
const ringOpacity = (op) => ['interpolate', ['linear'], ['zoom'], 4.6, 0, 5.2, op, 7.6, op, 8.2, 0];

/** Layer ids shown only in the default (non-satellite) view. */
export const VECTOR_LAYER_IDS = ['hillshade', 'water', ...WATER_RINGS.map((_, i) => `water-line-${i}`), 'coast', 'waterway', 'border', 'sea-label'];

// Decorative sea names (not data): Korean names as used in the Korean scriptures / atlases.
const SEAS = [
  ['지중해', [19.5, 34.2]], ['지중해', [30.2, 33.4]], ['에게 해', [25.2, 38.9]], ['흑해', [34.0, 43.3]],
  ['홍해', [38.2, 21.2]], ['페르시아 만', [51.0, 27.0]], ['아드리아 해', [16.0, 42.6]], ['카스피 해', [50.8, 41.8]],
  ['대서양', [-40, 33]], ['태평양', [-140, 25]], ['아라비아 해', [63, 16]],
];

function seaLabels() {
  return {
    type: 'FeatureCollection',
    features: SEAS.map(([name, coord]) => ({ type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates: coord } })),
  };
}

export function baseStyle({ satellite = false } = {}) {
  const vis = (on) => ({ visibility: on ? 'visible' : 'none' });
  const map = !satellite;
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      ofm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      hillshade: {
        type: 'raster',
        tiles: [`${ESRI}/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}`],
        tileSize: 256,
        maxzoom: 13,
      },
      imagery: {
        type: 'raster',
        tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`],
        tileSize: 256,
        maxzoom: 17,
      },
      seas: { type: 'geojson', data: seaLabels() },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': COLORS.land } },
      { id: 'imagery', type: 'raster', source: 'imagery', layout: vis(!map) },
      // A light relief under the water fill: seas stay flat and the routes stay the strongest lines.
      {
        id: 'hillshade', type: 'raster', source: 'hillshade',
        layout: vis(map), paint: { 'raster-opacity': 0.3, 'raster-contrast': 0.05 },
      },
      // Under the water, twice as wide as it shows: the water covers its inner half. Drawn over it, the coast also traced
      // the straight seams where the tiles cut the sea into pieces (a line across the East Sea at 38.8°N).
      {
        id: 'coast', type: 'line', source: 'ofm', 'source-layer': 'water',
        layout: { ...vis(map), 'line-join': 'round' },
        paint: { 'line-color': COLORS.coast, 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 1.4, 6, 2.4], 'line-opacity': 0.85 },
      },
      {
        id: 'water', type: 'fill', source: 'ofm', 'source-layer': 'water',
        layout: vis(map), paint: { 'fill-color': COLORS.water },
      },
      ...WATER_RINGS.map((r, i) => ({
        id: `water-line-${i}`, type: 'line', source: 'ofm', 'source-layer': 'water', minzoom: 4.6, maxzoom: 8.2,
        filter: ['==', ['get', 'class'], 'ocean'],
        layout: { ...vis(map), 'line-join': 'round' },
        paint: { 'line-color': COLORS.waterLine, 'line-width': r.width, 'line-offset': r.offset, 'line-opacity': ringOpacity(r.opacity) },
      })),
      {
        id: 'waterway', type: 'line', source: 'ofm', 'source-layer': 'waterway',
        layout: vis(map), paint: { 'line-color': COLORS.waterway, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.7, 9, 1.4] },
      },
      // Modern borders: only from zoom 5, hairline and pale, so they never read as a route.
      {
        id: 'border', type: 'line', source: 'ofm', 'source-layer': 'boundary', minzoom: 5,
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        layout: vis(map),
        paint: { 'line-color': COLORS.border, 'line-width': 0.6, 'line-dasharray': [3, 3], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0, 6, 0.8] },
      },
      {
        id: 'sea-label', type: 'symbol', source: 'seas', maxzoom: 7,
        layout: {
          ...vis(map),
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 13.5,
          'text-letter-spacing': 0.5,
          'text-allow-overlap': false,
        },
        paint: { 'text-color': COLORS.seaLabel, 'text-halo-color': COLORS.water, 'text-halo-width': 1.5 },
      },
    ],
  };
}
