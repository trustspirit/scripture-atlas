// Map tile health: what a failed tile means and what to do about it, as a pure state machine. The map side
// (js/map/tiles.js) feeds it events and carries out the timers, probes and tile reloads it asks for; the ui
// (js/ui/offline.js) shows the note it names.
//
// A single failed tile is normal (OpenFreeMap and Esri drop the odd request, iOS drops them on resume), so a
// failure is never taken as "offline" on its own. A burst of failures is classified once: offline only when
// the browser says so or a probe of our own origin fails. Online, the failed tiles are retried with backoff,
// silently; only when the retries keep failing is the tile server named. Any round that loads cleanly
// clears the note.

/** The notes, by kind. */
export const TILE_NOTES = Object.freeze({
  offline: '오프라인 — 지도 타일을 불러올 수 없습니다',
  server: '지도 타일 서버에 연결하지 못했습니다 · 다시 시도 중',
});

/** Waits between rounds (ms), by the number of failed rounds so far; the last one repeats. */
export const RETRY_DELAYS = Object.freeze([1000, 3000, 10000, 30000]);
/** A burst of tile errors is gathered this long (ms) before it is classified, so it costs one check. */
export const BURST_MS = 300;
/** Failed retry rounds, online, before the tile server is named. */
export const SERVER_AFTER = 3;
/** A retry round is judged when each tile it reloaded has loaded or failed; one still waiting (a tile that
 *  left the view is never reloaded) is judged after this long (ms). */
export const SETTLE_MS = 8000;

/** @param {number} attempt failed rounds so far */
export const retryDelay = (attempt) => RETRY_DELAYS[Math.min(Math.max(attempt, 0), RETRY_DELAYS.length - 1)];

/**
 * Is a tile or TileJSON error worth retrying? Network failures (status 0, "Failed to fetch", Safari's "Load
 * failed"), timeouts, rate limits and server errors are; other 4xx answers (a tile the server refuses) and
 * aborts (the map no longer wants the tile) are not.
 * @param {any} err
 */
export function retryable(err) {
  if (!err) return false;
  if (err.name === 'AbortError') return false;
  const status = typeof err.status === 'number' ? err.status : 0;
  if (status >= 500 || status === 0 || status === 408 || status === 429) return true;
  return false;
}

/**
 * @typedef {'ok' | 'checking' | 'offline' | 'waiting' | 'loading'} Phase
 * ok: nothing failed. checking: a burst is being classified. offline: the browser or the probe says so.
 * waiting: online, a retry round is scheduled. loading: a retry round is under way.
 * @typedef {{ phase: Phase, attempt: number, failed: boolean, note: null | 'offline' | 'server' }} Health
 * @typedef {{ type: 'error' } | { type: 'checked', online: boolean } | { type: 'retry' } | { type: 'settled' } | { type: 'wake' }} HealthEvent
 * @typedef {{ after: number, then: 'check' | 'retry' | 'settle' } | { refresh: true } | { cancel: true }} Effect
 */

/** @returns {Health} */
export const initialHealth = () => ({ phase: 'ok', attempt: 0, failed: false, note: null });

/**
 * One step: the next state and the effects to carry out. A timer effect replaces any timer still pending.
 * Events: `error` (a retryable tile/TileJSON failure), `checked` (the classification: navigator.onLine and
 * the probe), `retry` (the retry timer fired), `settled` (every tile the retry reloaded has loaded or failed,
 * or SETTLE_MS passed), `wake` (the browser came online, or the page became visible again).
 * @param {Health} s
 * @param {HealthEvent} ev
 * @returns {{ state: Health, effects: Effect[] }}
 */
export function stepHealth(s, ev) {
  const same = { state: s, effects: [] };
  switch (ev.type) {
    case 'error':
      if (s.phase === 'ok') return { state: { ...s, phase: 'checking' }, effects: [{ after: BURST_MS, then: 'check' }] };
      if (s.phase === 'loading') return { state: { ...s, failed: true }, effects: [] };
      return same; // already being handled: the failed tiles are part of the next round
    case 'checked':
      // a classification is asked for in 'checking', and again and again while 'offline'
      if (s.phase !== 'checking' && s.phase !== 'offline') return same;
      if (!ev.online) {
        return { state: { ...s, phase: 'offline', attempt: s.attempt + 1, note: 'offline' }, effects: [{ after: retryDelay(s.attempt), then: 'check' }] };
      }
      if (s.note === 'offline') {
        // back from offline: retry at once, counting afresh; the note stays until the tiles load
        return { state: { ...s, phase: 'waiting', attempt: 0 }, effects: [{ after: 0, then: 'retry' }] };
      }
      // the server is named only after SERVER_AFTER failed rounds online
      return {
        state: { ...s, phase: 'waiting', note: s.attempt >= SERVER_AFTER ? 'server' : s.note },
        effects: [{ after: retryDelay(s.attempt), then: 'retry' }],
      };
    case 'retry':
      if (s.phase !== 'waiting') return same;
      return { state: { ...s, phase: 'loading', failed: false }, effects: [{ refresh: true }, { after: SETTLE_MS, then: 'settle' }] };
    case 'settled':
      if (s.phase !== 'loading') return same;
      if (!s.failed) return { state: initialHealth(), effects: [{ cancel: true }] };
      // still failing: classify again (we may have gone offline meanwhile), one round further on. Online
      // again, "offline" is no longer true: that note goes, and the server is named only by the rule above.
      return {
        state: { ...s, phase: 'checking', attempt: s.attempt + 1, failed: false, note: s.note === 'offline' ? null : s.note },
        effects: [{ after: 0, then: 'check' }],
      };
    case 'wake':
      if (s.phase !== 'offline' && s.phase !== 'waiting') return same;
      return { state: { ...s, phase: 'checking', attempt: 0 }, effects: [{ after: 0, then: 'check' }] };
    default:
      return same;
  }
}
