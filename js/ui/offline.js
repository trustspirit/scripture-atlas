// Offline note over the map: the app shell and data come from the service worker, but map tiles are never
// cached by it (tile providers' terms), so when tiles fail for want of a network the map area says so
// plainly instead of looking broken. Hidden again once the browser is back online.
import { el } from './dom.js';
import { mapPadding } from './layout.js';

const isNetworkError = (err) => !navigator.onLine
  || (err && (err.status === 0 || /failed to fetch|networkerror|load failed|network/i.test(String(err.message || ''))));

export function mountOfflineNote(map, stage) {
  const note = el('p', { class: 'map-offline', role: 'status', text: '오프라인 — 지도 타일을 불러올 수 없습니다' });
  note.hidden = true;
  stage.append(note);
  const place = () => {
    // centred in the part of the map the panels leave free
    const pad = mapPadding(0);
    note.style.left = `${pad.left}px`;
    note.style.right = `${pad.right}px`;
    note.style.top = `${pad.top + 12}px`;
  };
  const show = () => { if (note.hidden) { note.hidden = false; place(); } };
  map.on('error', (e) => { if (isNetworkError(e && e.error)) show(); });
  addEventListener('online', () => { note.hidden = true; });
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
