// Installable app: registers sw.js (scope ./) and, when a new release has installed and is waiting, shows a
// small non-modal bar 「새 버전이 있습니다 · 새로고침」. 새로고침 lets the new worker take over, then reloads
// once it controls the page; 닫기 hides the bar until the next visit (the release applies then anyway).
import { el } from './dom.js';

let bar = null;

function showUpdateBar(worker) {
  if (bar) return;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });
  const refresh = el('button', { class: 'update-bar__go', type: 'button', text: '새로고침' });
  refresh.addEventListener('click', () => {
    refresh.disabled = true;
    worker.postMessage({ type: 'SKIP_WAITING' });
  });
  const close = el('button', { class: 'update-bar__x', type: 'button', 'aria-label': '닫기', text: '×' });
  close.addEventListener('click', () => { bar.remove(); });
  bar = el('div', { class: 'update-bar', role: 'status' }, [
    el('span', { class: 'update-bar__t', text: '새 버전이 있습니다' }),
    refresh,
    close,
  ]);
  document.body.append(bar);
}

/** Register the service worker and watch for a waiting update. No-op where unsupported (or file://). */
export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  let reg;
  try {
    reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
  } catch (err) {
    console.warn('service worker registration failed', err);
    return;
  }
  // only an update when a worker already controls this page (the first install is not "new")
  const waiting = () => { if (reg.waiting && navigator.serviceWorker.controller) showUpdateBar(reg.waiting); };
  waiting();
  reg.addEventListener('updatefound', () => {
    const next = reg.installing;
    if (next) next.addEventListener('statechange', () => { if (next.state === 'installed') waiting(); });
  });
  // a tab left open for days still hears about a release when it comes back to the front
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reg.update().catch(() => {});
  });
}
