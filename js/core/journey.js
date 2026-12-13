// Pure journey geometry helpers (no DOM).
import { smoothPath } from './path.js';

function stopPlace(stop, placeById) {
  const place = placeById.get(stop.placeId);
  return place && place.coord ? place : null;
}

const viaOf = (stop) => (Array.isArray(stop.via) ? stop.via : []);
const modeOf = (stop) => stop.mode || 'land';
const unsure = (place, stop) => place.certainty !== 'known' || stop.certainty === 'probable';

/**
 * Segments between consecutive stops that both have coordinates. Each segment's `coords` run
 * from the stop through its `via` waypoints to the next stop, smoothed. A `via` on the last stop
 * is an open leg (e.g. setting out to sea, destination unknown): `open: true`, `to: null`,
 * reached together with the last stop.
 */
export function journeySegments(journey, placeById) {
  const stops = journey.stops || [];
  const segments = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const from = stopPlace(stops[i], placeById);
    const to = stopPlace(stops[i + 1], placeById);
    if (!from || !to) continue;
    const dashed = unsure(from, stops[i]) || unsure(to, stops[i + 1]);
    const coords = smoothPath([from.coord, ...viaOf(stops[i]), to.coord]);
    segments.push({ from, to, index: i, toIndex: i + 1, dashed, mode: modeOf(stops[i]), open: false, coords });
  }
  const last = stops.length - 1;
  const end = last >= 0 ? stopPlace(stops[last], placeById) : null;
  if (end && viaOf(stops[last]).length) {
    segments.push({
      from: end, to: null, index: last, toIndex: last, dashed: unsure(end, stops[last]),
      mode: modeOf(stops[last]), open: true, coords: smoothPath([end.coord, ...viaOf(stops[last])]),
    });
  }
  return segments;
}

/**
 * FeatureCollection of LineString segments and Point stops.
 * upToStep: only include stops with order <= upToStep (and segments ending there).
 */
export function journeyToGeoJSON(journey, placeById, upToStep = Infinity) {
  const features = [];
  for (const seg of journeySegments(journey, placeById)) {
    if (seg.toIndex > upToStep) continue;
    features.push({
      type: 'Feature',
      properties: { dashed: seg.dashed, index: seg.index, toIndex: seg.toIndex, mode: seg.mode, open: seg.open },
      geometry: { type: 'LineString', coordinates: seg.coords },
    });
  }
  (journey.stops || []).forEach((stop, order) => {
    if (order > upToStep) return;
    const place = stopPlace(stop, placeById);
    if (!place) return;
    features.push({
      type: 'Feature',
      properties: { placeId: stop.placeId, order },
      geometry: { type: 'Point', coordinates: place.coord },
    });
  });
  return { type: 'FeatureCollection', features };
}
