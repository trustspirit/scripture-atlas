// Which layers the app wants shown, kept apart from what MapLibre shows this frame: js/map/tiles.js hides a
// raster layer for a frame to refetch its failed tiles and puts it back as wanted here, so a 지형/위성 switch
// made meanwhile (or while the tab was hidden and no frame ran) is never undone.
const wanted = new WeakMap(); // map → Map(layer id → shown)

/** Show or hide a layer as the app wants it (the 지형/위성 switch). */
export function showLayer(map, id, show) {
  if (!wanted.has(map)) wanted.set(map, new Map());
  wanted.get(map).set(id, show);
  if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
}

/** Whether the app wants the layer shown; null when it never said (the style's own visibility then holds). */
export function wantedShown(map, id) {
  const m = wanted.get(map);
  return m && m.has(id) ? m.get(id) : null;
}
