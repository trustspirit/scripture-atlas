// Tile note over the map: the app shell and data come from the service worker, but map tiles are never
// cached by it (tile providers' terms). js/map/tiles.js retries failed tiles and says when they cannot be had:
// 「오프라인」 only when the network is really gone, the tile server when it keeps failing online (a single
// failed tile says nothing). The note goes as soon as the tiles load again.
import { mapNote } from './mapnotes.js';
import { watchTiles } from '../map/facade.js';
import { TILE_NOTES } from '../core/tilehealth.js';

export function mountOfflineNote(map, stage) {
  // first in the column of map notes (js/ui/mapnotes.js), over the person view's note
  const note = mapNote(stage, { cls: 'map-offline', order: 0 });
  watchTiles(map, (kind) => {
    if (!kind) { note.hide(); return; }
    note.el.dataset.kind = kind;
    note.show(TILE_NOTES[kind]);
  });
  return note.el;
}
