// Tile failures, recovered: carries out what js/core/tilehealth.js decides. It gathers the tiles (and TileJSON)
// that failed, classifies a burst once (navigator.onLine, then a probe of our own origin), reloads just the
// failed tiles with backoff (vector: map.refreshTiles, so the tiles that did load never flash; raster: see
// refetchRaster), judges each round by whether those tiles then load, and reports the note to show, if any,
// through `onNote`. A TileJSON that failed (a blank base map at startup) is loaded again with source.setUrl,
// which also reloads that source's tiles.
import { initialHealth, stepHealth, retryable } from '../core/tilehealth.js';

const PROBE_MS = 6000;

/**
 * Is the network there? A HEAD of a small file of our own, with a query no service worker precaches and no
 * HTTP cache may answer: any HTTP answer means online; a network error or no answer in time means offline.
 */
async function probe() {
  const url = new URL('manifest.webmanifest', document.baseURI);
  url.searchParams.set('probe', String(Date.now()));
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), PROBE_MS);
  try {
    await fetch(url, { method: 'HEAD', cache: 'no-store', signal: ctl.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Watches the map's tile sources. `onNote(kind)` is called with 'offline', 'server' or null whenever the note
 * to show changes. Returns a stop function.
 * @param {any} map MapLibre map
 * @param {(kind: null | 'offline' | 'server') => void} onNote
 * @param {{ probe?: () => Promise<boolean> }} [opts] (tests)
 */
export function watchTiles(map, onNote, { probe: check = probe } = {}) {
  let state = initialHealth();
  let timer = 0;
  /** sourceId → failed tiles (by "z/x/y") and whether its TileJSON failed */
  const failed = new Map();
  /** what the retry round under way reloaded ("source z/x/y", or "source" for a TileJSON): each must load */
  const pending = new Set();
  let progress = false; // one of them has loaded

  const dispatch = (ev) => {
    const before = state.note;
    const { state: next, effects } = stepHealth(state, ev);
    state = next;
    for (const fx of effects) {
      if ('cancel' in fx) { clearTimeout(timer); timer = 0; }
      else if ('refresh' in fx) refresh();
      else {
        clearTimeout(timer);
        timer = setTimeout(() => { timer = 0; fire(fx.then); }, fx.after);
      }
    }
    if (state.note !== before) onNote(state.note);
  };

  const fire = (what) => {
    if (what === 'retry') dispatch({ type: 'retry' });
    else if (what === 'settle') dispatch({ type: 'settled' });
    else if (!navigator.onLine) dispatch({ type: 'checked', online: false });
    else check().then((online) => dispatch({ type: 'checked', online }));
  };

  // Load the failed tiles again (a failed TileJSON with all of its source). The round is judged by its own
  // tiles: when each has loaded or failed again. A tile no longer in view is not reloaded at all, so a round
  // left waiting is judged when SETTLE_MS runs out.
  const refresh = () => {
    pending.clear();
    progress = false;
    for (const [id, f] of failed) {
      const source = map.getSource(id);
      if (!source) continue;
      try {
        if (f.meta && typeof source.setUrl === 'function' && source.url) { source.setUrl(source.url); pending.add(id); }
        else if (f.tiles.size) {
          if (source.type === 'raster') refetchRaster(id);
          else map.refreshTiles(id, [...f.tiles.values()]);
          for (const k of f.tiles.keys()) pending.add(`${id} ${k}`);
        }
      } catch { /* the source went away meanwhile */ }
    }
    failed.clear();
  };
  // MapLibre 5.24 cannot refresh an errored raster tile: refreshTiles (and setTiles) mark it 'expired', which
  // counts as drawable, and the raster draw then reads the texture it never had (a TypeError every frame
  // until the tile arrives). So a raster source is emptied instead: its layers are hidden for one frame,
  // which drops the errored tiles and parks the loaded ones in MapLibre's tile cache, then shown again,
  // which asks for the missing tiles afresh and takes the others straight back from that cache.
  const refetchRaster = (id) => {
    const hidden = (map.getLayersOrder ? map.getLayersOrder() : []).filter((lid) => {
      const l = map.getLayer(lid);
      return l && l.source === id && map.getLayoutProperty(lid, 'visibility') !== 'none';
    });
    if (!hidden.length) return; // not drawn now: its tiles are asked for afresh when it is shown
    for (const lid of hidden) map.setLayoutProperty(lid, 'visibility', 'none');
    map.once('render', () => {
      for (const lid of hidden) if (map.getLayer(lid)) map.setLayoutProperty(lid, 'visibility', 'visible');
    });
  };
  /** One of the round's tiles loaded, or failed again (already counted by the machine): judge when none is left. */
  const resolved = (key) => {
    if (state.phase !== 'loading' || !pending.delete(key)) return;
    progress = true;
    if (!pending.size) dispatch({ type: 'settled' });
  };
  // The map went idle (nothing in view is loading) after some of the round's tiles loaded: the ones still
  // awaited have left the view (the reader panned) and will not be asked for, so the round is over now.
  const onIdle = () => {
    if (state.phase !== 'loading' || !progress || !pending.size) return;
    pending.clear();
    dispatch({ type: 'settled' });
  };

  const onError = (e) => {
    if (!e || !e.sourceId || !retryable(e.error)) return;
    const f = failed.get(e.sourceId) || { meta: false, tiles: new Map() };
    failed.set(e.sourceId, f);
    const c = e.tile && e.tile.tileID && e.tile.tileID.canonical;
    const key = c ? `${c.z}/${c.x}/${c.y}` : null;
    if (c) f.tiles.set(key, { z: c.z, x: c.x, y: c.y });
    else f.meta = true;
    dispatch({ type: 'error' });
    resolved(key ? `${e.sourceId} ${key}` : e.sourceId);
  };
  // a reloaded tile (or TileJSON) arrived: one less for the round to wait for
  const onData = (e) => {
    if (!e || e.dataType !== 'source' || !e.sourceId) return;
    const c = e.tile && e.tile.state === 'loaded' && e.tile.tileID && e.tile.tileID.canonical;
    if (c) resolved(`${e.sourceId} ${c.z}/${c.x}/${c.y}`);
    else if (e.sourceDataType === 'metadata') resolved(e.sourceId);
  };
  const wake = () => dispatch({ type: 'wake' });
  const onVisible = () => { if (document.visibilityState === 'visible') wake(); };

  map.on('error', onError);
  map.on('data', onData);
  map.on('idle', onIdle);
  addEventListener('online', wake);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    clearTimeout(timer);
    map.off('error', onError);
    map.off('data', onData);
    map.off('idle', onIdle);
    removeEventListener('online', wake);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
