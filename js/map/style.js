// MapLibre style: a quiet, label-free base (water + relief only).
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';

export const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

/** Layer ids shown only in the default (non-satellite) view. */
export const VECTOR_LAYER_IDS = ['water', 'hillshade', 'waterway'];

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
        attribution: 'Esri',
      },
      imagery: {
        type: 'raster',
        tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`],
        tileSize: 256,
        maxzoom: 17,
        attribution: 'Esri',
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#FAFAF8' } },
      { id: 'imagery', type: 'raster', source: 'imagery', layout: vis(!map) },
      {
        id: 'water', type: 'fill', source: 'ofm', 'source-layer': 'water',
        layout: vis(map), paint: { 'fill-color': '#DCE6EC' },
      },
      {
        id: 'hillshade', type: 'raster', source: 'hillshade',
        layout: vis(map), paint: { 'raster-opacity': 0.35 },
      },
      {
        id: 'waterway', type: 'line', source: 'ofm', 'source-layer': 'waterway',
        layout: vis(map), paint: { 'line-color': '#B9CCD8', 'line-width': 1 },
      },
    ],
  };
}
