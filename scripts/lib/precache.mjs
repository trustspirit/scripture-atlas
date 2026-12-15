// The service worker's precache list and version, derived from index.html so the two cannot drift:
// the page's modulepreload and data preload lists (kept in step with the code by tests/preload.test.mjs),
// its entry module, stylesheet, icons and manifest, and the pinned MapLibre build it loads from unpkg.
// Used by scripts/build-sw.mjs (writes them into sw.js) and tests/pwa.test.mjs (checks sw.js is current).
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const attrs = (html, re) => [...html.matchAll(re)].map(m => m[1]);

/** {local, remote}: site-relative paths ('./' is the page itself) and absolute CDN URLs. */
export function precacheList(root) {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  const hrefs = [
    ...attrs(html, /<link rel="stylesheet" href="([^"]+)">/g),
    ...attrs(html, /<script(?: type="module")? src="([^"]+)"><\/script>/g),
    ...attrs(html, /<link rel="modulepreload" href="([^"]+)">/g),
    ...attrs(html, /<link rel="preload" href="([^"]+)" as="fetch" crossorigin>/g),
    ...attrs(html, /<link rel="(?:icon|apple-touch-icon|manifest)" href="([^"]+)"/g),
    ...manifest.icons.map(i => i.src),
  ];
  const local = ['./', ...new Set(hrefs.filter(h => !/^https?:/.test(h)))];
  // Pretendard (jsDelivr) is cached at runtime as it is used (its dynamic subsets are ~100 font files);
  // the pinned MapLibre script and stylesheet are needed to open the app at all, so they are precached.
  const remote = [...new Set(hrefs.filter(h => /^https:\/\/unpkg\.com\/maplibre-gl@[\d.]+\//.test(h)))];
  return { local, remote };
}

/** Short hash of the list and every local file's bytes: any change to the shell makes a new cache. */
export function precacheVersion(root, { local, remote }) {
  const h = createHash('sha256');
  for (const f of [...local, ...remote]) {
    h.update(f + '\n');
    if (!/^https?:/.test(f)) h.update(readFileSync(join(root, f === './' ? 'index.html' : f)));
  }
  return h.digest('hex').slice(0, 12);
}
