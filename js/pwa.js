// Service-worker bootstrap: registers sw.js (scope ./) and shows the update bar. A classic script loaded
// on its own (<script defer>), outside the app's module graph, so it still runs — and can still offer
// the next release — when an app module fails to load.
//
// When a new release has installed and is waiting, a small non-modal bar 「새 버전이 있습니다 · 새로고침」
// appears in a live region placed right after the top bar (so it comes early in the tab order; focus is
// not moved). 새로고침 lets the new worker take over and reloads once it controls the page; × hides the bar
// (the release applies anyway once every window of the app has closed).
// Local dev servers (localhost) skip registration unless the URL carries ?sw, so a worker scoped to a
// server root never captures other projects or serves stale code while editing.
(function () {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (local && !new URLSearchParams(location.search).has('sw')) return;

  let live = null;
  /** The polite live region, created empty first so screen readers announce the text set into it. */
  function region() {
    if (live) return live;
    live = document.createElement('div');
    live.className = 'update-live';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    const top = document.getElementById('topbar');
    if (top && top.parentNode) top.after(live); else document.body.prepend(live);
    return live;
  }

  function showUpdateBar(worker) {
    const host = region();
    if (host.firstChild) return;
    let reloading = false;
    const reload = () => { if (!reloading) { reloading = true; location.reload(); } };
    navigator.serviceWorker.addEventListener('controllerchange', reload);

    const bar = document.createElement('div');
    bar.className = 'update-bar';
    const text = document.createElement('span');
    text.className = 'update-bar__t';
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'update-bar__go';
    go.textContent = '새로고침';
    go.addEventListener('click', () => {
      go.disabled = true;
      worker.postMessage({ type: 'SKIP_WAITING' });
      // if the new worker never takes over (it went redundant), a plain reload still recovers
      setTimeout(reload, 4000);
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'update-bar__x';
    close.setAttribute('aria-label', '닫기');
    close.textContent = '×';
    close.addEventListener('click', () => { host.replaceChildren(); });
    bar.append(text, go, close);
    host.append(bar);
    // set after insertion: the change inside the live region is what gets announced
    requestAnimationFrame(() => { text.textContent = '새 버전이 있습니다'; });
  }

  async function register() {
    let reg;
    try {
      reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
    } catch (err) {
      console.warn('service worker registration failed', err);
      return;
    }
    region();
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

  // after the page has loaded, so registering (and precaching) never competes with the first paint
  if (document.readyState === 'complete') register();
  else addEventListener('load', register, { once: true });
})();
