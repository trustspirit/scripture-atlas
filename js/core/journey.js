// Pure journey geometry helpers (no DOM).

function stopPlace(stop, placeById) {
  const place = placeById.get(stop.placeId);
  return place && place.coord ? place : null;
}

/** Segments between consecutive stops that both have coordinates. */
export function journeySegments(journey, placeById) {
  const stops = journey.stops || [];
  const segments = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const from = stopPlace(stops[i], placeById);
    const to = stopPlace(stops[i + 1], placeById);
    if (!from || !to) continue;
    const dashed =
      from.certainty !== 'known' || to.certainty !== 'known' ||
      stops[i].certainty === 'probable' || stops[i + 1].certainty === 'probable';
    segments.push({ from, to, index: i, toIndex: i + 1, dashed });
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
      properties: { dashed: seg.dashed, index: seg.index },
      geometry: { type: 'LineString', coordinates: [seg.from.coord, seg.to.coord] },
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
