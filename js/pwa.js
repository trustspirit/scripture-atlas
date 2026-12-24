// Service-worker bootstrap: registers sw.js (scope ./) and applies new releases. A classic script loaded on its
// own (<script defer>), outside the app's module graph, so it still runs — and can still take the next release —
// when an app module fails to load.
//
// A new release that has installed and is waiting is applied without a tap wherever nothing is lost by it
// (owner 2026-12-20): when the app has just opened or come back to the front and nothing has been touched yet, or
// while it is in the background. The page reloads; where the reader is lives in the URL. While the reader is
// using it nothing is shown (owner 2026-12-20: no 「새 버전이 있습니다」 bar): the release is applied the moment the
// app goes to the background.
// Local dev servers (localhost) skip registration unless the URL carries ?sw, so a worker scoped to a
// server root never captures other projects or serves stale code while editing.
(function () {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  if (window.parent !== window) return; // in a frame of another page (js/host.js isFramed)
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (local && !new URLSearchParams(location.search).has('sw')) return;

  // Touched since the app was opened or last came back to the front: from then on a reload would cost the
  // reader something (a half-read card, a scroll), so a release waits for the background.
  let touched = false;
  for (const t of ['pointerdown', 'keydown', 'wheel']) addEventListener(t, () => { touched = true; }, { capture: true, passive: true });

  // One reload, however many ways ask for it: a new release taking over this page (controllerchange), or
  // the fallback when it never takes over.
  let reloading = false;
  const reload = () => { if (!reloading) { reloading = true; location.reload(); } };
  let listening = false;
  const reloadOnTakeover = () => {
    if (listening) return;
    listening = true;
    navigator.serviceWorker.addEventListener('controllerchange', reload);
  };

  /** The waiting release takes over (and the page reloads once it does; after 4 s in any case). */
  let applied = false;
  function apply(worker) {
    if (applied) return;
    applied = true;
    reloadOnTakeover();
    worker.postMessage({ type: 'SKIP_WAITING' });
    // if the new worker never takes over (it went redundant), a plain reload still recovers
    setTimeout(reload, 4000);
  }
  let pending = null; // a release left waiting while the app is in use: applied when the app goes to the background

  async function register() {
    // A page a release already controls reloads whenever a newer one takes over (another tab applying it), so
    // it never runs on with modules of one release and files of the next. A first install (no controller yet)
    // takes over without a reload: the page already came from the network.
    if (navigator.serviceWorker.controller) reloadOnTakeover();
    let reg;
    try {
      reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
    } catch (err) {
      console.warn('service worker registration failed', err);
      return;
    }
    // only an update when a worker already controls this page (the first install is not "new"): applied at once
    // in the background or before a touch, else when the app goes to the background
    const waiting = () => {
      if (!reg.waiting || !navigator.serviceWorker.controller) return;
      if (document.visibilityState === 'hidden' || !touched) { apply(reg.waiting); return; }
      pending = reg.waiting;
    };
    waiting();
    reg.addEventListener('updatefound', () => {
      const next = reg.installing;
      if (next) next.addEventListener('statechange', () => { if (next.state === 'installed') waiting(); });
    });
    // a tab left open for days still hears about a release when it comes back to the front (untouched again);
    // one left waiting is applied as the app goes to the background
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        touched = false;
        if (pending) apply(pending);
        return;
      }
      reg.update().catch(() => {});
    });
  }

  // after the page has loaded, so registering (and precaching) never competes with the first paint
  if (document.readyState === 'complete') register();
  else addEventListener('load', register, { once: true });
})();
