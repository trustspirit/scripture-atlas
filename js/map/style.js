// MapLibre style: a quiet base without modern place labels — land, relief, water, faint modern borders
// and a few Korean sea names. Overlays (places, journeys) are added by map.js.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';

export const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

export const COLORS = {
  land: '#F1F0EA',
  water: '#BFD4E2',
  waterway: '#8FB3CB',
  border: '#ADADA6',
  seaLabel: '#355A72',
};

/** Layer ids shown only in the default (non-satellite) view. */
export const VECTOR_LAYER_IDS = ['hillshade', 'water', 'waterway', 'border', 'sea-label'];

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
      // Relief under the water fill so seas stay a clean flat blue and the land reads as terrain.
      {
        id: 'hillshade', type: 'raster', source: 'hillshade',
        layout: vis(map), paint: { 'raster-opacity': 0.55, 'raster-contrast': 0.15 },
      },
      {
        id: 'water', type: 'fill', source: 'ofm', 'source-layer': 'water',
        layout: vis(map), paint: { 'fill-color': COLORS.water },
      },
      {
        id: 'waterway', type: 'line', source: 'ofm', 'source-layer': 'waterway',
        layout: vis(map), paint: { 'line-color': COLORS.waterway, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.8, 9, 1.6] },
      },
      {
        id: 'border', type: 'line', source: 'ofm', 'source-layer': 'boundary',
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        layout: vis(map),
        paint: { 'line-color': COLORS.border, 'line-width': 0.8, 'line-dasharray': [4, 2] },
      },
      {
        id: 'sea-label', type: 'symbol', source: 'seas', maxzoom: 7,
        layout: {
          ...vis(map),
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 13,
          'text-letter-spacing': 0.08,
          'text-allow-overlap': false,
        },
        paint: { 'text-color': COLORS.seaLabel, 'text-halo-color': COLORS.water, 'text-halo-width': 1 },
      },
    ],
  };
}
