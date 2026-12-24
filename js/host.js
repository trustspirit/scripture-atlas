// In a frame a browser may forget everything between two visits (iOS does in a Home Screen app). So there the site takes
// nobody for a first visitor: no guide by itself, nothing installed (js/pwa.js), no reload while it is being used.
export const isFramed = (win) => win.parent !== win;

// The reader has come to rest after this long (ms); one who never does is told of this often.
const REST = 400;
const AT_LEAST = 3000;

// Another page may show this site in a frame and take the links to its sister site: it then opens them in the same place
// and keeps its own way back. It is also told where in the site the reader is, to open it there the next time, because the
// browser may forget that. That page has to say so first ('companion:hello'); in every other place, a frame that says
// nothing included, links work as ever and nobody is told anything. Only addresses are handed over.
// Returns what to call whenever the reader may have moved, with a function that gives the address of the place they are
// at (null: not known now).
export function handLinksToHost(win, sister) {
  if (!isFramed(win)) return () => {};
  let host = null;
  let at = null;
  let told = null;
  const tell = () => {
    if (!host || !at || at === told) return;
    told = at;
    win.parent.postMessage({ type: 'companion:at', url: at }, host);
  };
  win.addEventListener('message', (e) => {
    if (e.source !== win.parent || e.origin === 'null' || e.data?.type !== 'companion:hello') return;
    host = e.origin;
    tell();
  });
  win.document.addEventListener('click', (e) => {
    if (!host || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const url = e.target.closest?.('a[href]')?.href;
    if (!url?.startsWith(sister)) return;
    e.preventDefault();
    win.parent.postMessage({ type: 'companion:open', url }, host);
  }, true);
  win.parent.postMessage({ type: 'companion:ready' }, '*');

  let timer = null;
  let since = 0;
  return (placeNow) => {
    if (!timer) since = Date.now();
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      at = placeNow() ?? at;
      tell();
    }, Math.max(0, Math.min(REST, since + AT_LEAST - Date.now())));
  };
}
