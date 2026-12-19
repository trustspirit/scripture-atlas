// Service-worker bootstrap: registers sw.js (scope ./) and shows the update bar. A classic script loaded
// on its own (<script defer>), outside the app's module graph, so it still runs — and can still offer
// the next release — when an app module fails to load.
//
// A new release that has installed and is waiting is applied without a tap wherever nothing is lost by it
// (owner 2026-12-20): when the app has just opened or come back to the front and nothing has been touched yet, or
// while it is in the background. The page reloads; where the reader is lives in the URL. While the reader is
// using it, a small non-modal bar 「새 버전이 있습니다 · 새로고침」 appears in a live region placed right after
// the top bar (early in the tab order; focus is not moved), and the release is applied the moment the app goes
// to the background. 새로고침 applies it at once; × hides the bar.
// Local dev servers (localhost) skip registration unless the URL carries ?sw, so a worker scoped to a
// server root never captures other projects or serves stale code while editing.
(function () {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (local && !new URLSearchParams(location.search).has('sw')) return;

  // the phone layout's query: js/core/sheet.js MOBILE_MQ, copied because this classic script stays outside the
  // module graph (tests/layering.test.mjs keeps the two equal)
  const PHONE_MQ = '(max-width: 600px), (max-height: 500px) and (pointer: coarse)';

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

  /** Centre the bar over the free map area, clear of the side panels and the map's zoom buttons. */
  function place(bar) {
    if (matchMedia(PHONE_MQ).matches) { bar.style.left = ''; return; } // phones: CSS centres it under the top bar
    const visible = (id) => {
      const n = document.getElementById(id);
      const r = n && n.getBoundingClientRect();
      return r && r.width > 0 && getComputedStyle(n).display !== 'none' ? r : null;
    };
    const ix = visible('index');
    const dr = visible('drawer');
    const left = ix ? ix.right : 0;
    const right = (dr ? dr.left : innerWidth) - 64; // the zoom buttons sit at the map's top right
    bar.style.left = `${Math.round((left + right) / 2)}px`;
  }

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
  let pending = null; // a release left waiting behind the bar: applied when the app goes to the background

  function showUpdateBar(worker) {
    const host = region();
    if (host.firstChild) return;
    reloadOnTakeover();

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
      apply(worker);
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'update-bar__x';
    close.setAttribute('aria-label', '닫기');
    close.textContent = '×';
    close.addEventListener('click', () => { host.replaceChildren(); });
    bar.append(text, go, close);
    host.append(bar);
    place(bar);
    addEventListener('resize', () => place(bar));
    new MutationObserver(() => place(bar)).observe(document.documentElement, { attributes: true });
    // set after insertion: the change inside the live region is what gets announced
    requestAnimationFrame(() => { text.textContent = '새 버전이 있습니다'; });
  }

  async function register() {
    // A page a release already controls reloads whenever a newer one takes over (another tab's 새로고침), bar
    // shown or not, so it never runs on with modules of one release and files of the next. A first install
    // (no controller yet) takes over without a reload: the page already came from the network.
    if (navigator.serviceWorker.controller) reloadOnTakeover();
    let reg;
    try {
      reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
    } catch (err) {
      console.warn('service worker registration failed', err);
      return;
    }
    region();
    // only an update when a worker already controls this page (the first install is not "new"): applied at once
    // in the background or before a touch, else behind the bar until the app goes to the background
    const waiting = () => {
      if (!reg.waiting || !navigator.serviceWorker.controller) return;
      if (document.visibilityState === 'hidden' || !touched) { apply(reg.waiting); return; }
      pending = reg.waiting;
      showUpdateBar(reg.waiting);
    };
    waiting();
    reg.addEventListener('updatefound', () => {
      const next = reg.installing;
      if (next) next.addEventListener('statechange', () => { if (next.state === 'installed') waiting(); });
    });
    // a tab left open for days still hears about a release when it comes back to the front (untouched again);
    // one waiting behind the bar is applied as the app goes to the background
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
