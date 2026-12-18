// Tile note over the map: the app shell and data come from the service worker, but map tiles are never
// cached by it (tile providers' terms). js/map/tiles.js retries failed tiles and says when they cannot be had:
// 「오프라인」 only when the network is really gone, the tile server when it keeps failing online (a single
// failed tile says nothing). The note goes as soon as the tiles load again.
import { el } from './dom.js';
import { mapPadding } from './layout.js';
import { watchTiles } from '../map/facade.js';
import { TILE_NOTES } from '../core/tilehealth.js';

export function mountOfflineNote(map, stage) {
  const note = el('p', { class: 'map-offline', role: 'status' });
  note.hidden = true;
  stage.append(note);
  const place = () => {
    // centred in the part of the map the panels leave free
    const pad = mapPadding(0);
    note.style.left = `${pad.left}px`;
    note.style.right = `${pad.right}px`;
    note.style.top = `${pad.top + 12}px`;
  };
  watchTiles(map, (kind) => {
    if (!kind) { note.hidden = true; return; }
    note.dataset.kind = kind;
    note.textContent = TILE_NOTES[kind];
    if (note.hidden) { note.hidden = false; place(); }
  });
  // panels open and close after the note is shown (a deep-linked card, the phone sheet): follow them,
  // so the note always sits in the free map area and never under a panel
  let pending = 0;
  const follow = () => {
    if (note.hidden || pending) return;
    pending = requestAnimationFrame(() => { pending = 0; place(); });
  };
  const ro = new ResizeObserver(follow);
  for (const id of ['stage', 'index', 'drawer', 'sheet', 'player', 'ruler']) {
    const n = document.getElementById(id);
    if (n) ro.observe(n);
  }
  new MutationObserver(follow).observe(document.documentElement, { attributes: true });
  addEventListener('sheet:snap', follow);
  return note;
}
