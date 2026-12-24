// In a frame a browser may forget everything between two visits (iOS does in a Home Screen app). So there the site takes
// nobody for a first visitor: no guide by itself, nothing installed (js/pwa.js), no reload while it is being used.
export const isFramed = (win) => win.parent !== win;

// Another page may show this site in a frame and take the links to its sister site: it then opens them in the same place
// and keeps its own way back. That page has to say so first ('companion:hello'); in every other place, a frame that says
// nothing included, links work as ever. Only the address of the link is handed over.
export function handLinksToHost(win, sister) {
  if (!isFramed(win)) return;
  let host = null;
  win.addEventListener('message', (e) => {
    if (e.source === win.parent && e.origin !== 'null' && e.data?.type === 'companion:hello') host = e.origin;
  });
  win.document.addEventListener('click', (e) => {
    if (!host || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const url = e.target.closest?.('a[href]')?.href;
    if (!url?.startsWith(sister)) return;
    e.preventDefault();
    win.parent.postMessage({ type: 'companion:open', url }, host);
  }, true);
  win.parent.postMessage({ type: 'companion:ready' }, '*');
}
