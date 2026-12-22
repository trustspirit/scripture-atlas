// The service worker's precache list and version, derived from index.html so the two cannot drift:
// every local file the page names in a <link> or <script> (stylesheet, entry module, the modulepreload
// and data preload lists kept in step with the code by tests/preload.test.mjs, icons, manifest, the
// service-worker bootstrap, MapLibre in vendor/), the manifest's icons, any version-pinned CDN file the page loads
// (none now: tests/vendor.test.mjs), the files the stylesheets name (cssFiles: the text font, fonts/atlas-sans.woff2), and the data fetched only on demand
// (LAZY_DATA_DIRS: the era overlay, Task 32; LAZY_FILES: the source files that fill in a card's detail,
// final review I1; KINGS_FILE: the 「그때의 왕과 선지자」 strip, F1; METRICS_FILE: journey distance and elevation,
// F2, ~125 KB; TEMPLES_FILE: the temple layer, F4, ~165 KB;
// PEOPLE_FILE: the people's text, F3, also among the lazy files; RELIEF.file: the schematic plate's relief image), and the modules js/main.js reaches only
// through a dynamic import() (the F2 / F3 / F4 views, loaded on first use: review I2), so it works offline too once the app is installed.
// Used by scripts/build-sw.mjs (writes them into sw.js) and tests/pwa.test.mjs (checks sw.js is current).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, posix } from 'node:path';
import { LAZY_FILES } from '../../js/core/load.js';
import { KINGS_FILE } from '../../js/core/kings.js';
import { METRICS_FILE } from '../../js/core/metrics.js';
import { TEMPLES_FILE } from '../../js/core/temples.js';
import { STUDY_FILE } from '../../js/core/study.js';
import { PEOPLE_FILE } from '../../js/core/people.js';
import { RELIEF } from '../../js/core/schematic.js';

/** Every <link> and <script> tag in `html` as {tag, attrs}, attributes in any order and quoting. */
export function headTags(html) {
  const out = [];
  for (const m of html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(link|script)\b([^>]*)>/gi)) {
    const attrs = {};
    for (const a of m[2].matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
      attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    }
    out.push({ tag: m[1].toLowerCase(), attrs });
  }
  return out;
}

/** The URLs the page's <link href> and <script src> tags name, in document order. */
export function pageUrls(html) {
  return headTags(html).map(t => (t.tag === 'link' ? t.attrs.href : t.attrs.src)).filter(Boolean);
}

const isRemote = (u) => /^[a-z]+:/i.test(u);
// a CDN URL that pins an exact release (…@5.24.1/…, …@v1.3.9/…): safe to keep until the next release
const isPinned = (u) => /^https:\/\/[^/]+\/.*@v?\d+\.\d+\.\d+\//.test(u);

/**
 * Every module `entry` reaches, through static imports and literal dynamic `import('./…')` calls alike, as
 * site-relative paths (the entry included). `dynamicOnly`: those reached only through a dynamic import.
 */
export function moduleGraph(root, entry = 'js/main.js') {
  const seen = new Map(); // path → reached statically
  const walk = (f, statically) => {
    if (seen.has(f) && (seen.get(f) || !statically)) return;
    seen.set(f, statically);
    const src = readFileSync(join(root, f), 'utf8');
    const at = (spec) => posix.normalize(posix.join(posix.dirname(f), spec));
    for (const m of src.matchAll(/^\s*(?:import|export)\s[^'";]*?from\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]/gm)) walk(at(m[1] || m[2]), statically);
    for (const m of src.matchAll(/(?<![\w$.])import\(\s*['"](\.[^'"]+)['"]\s*\)/g)) walk(at(m[1]), false);
  };
  walk(entry, true);
  return { all: [...seen.keys()], dynamicOnly: [...seen].filter(([, s]) => !s).map(([f]) => f) };
}

/** The local files the page's stylesheets name in a url(…) (the text font), as site-relative paths. */
export function cssFiles(root, html) {
  const out = [];
  for (const css of pageUrls(html).filter(u => !isRemote(u) && u.endsWith('.css'))) {
    for (const m of readFileSync(join(root, css), 'utf8').matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
      if (!isRemote(m[1]) && !m[1].startsWith('data:')) out.push(posix.normalize(posix.join(posix.dirname(css), m[1])));
    }
  }
  return out;
}

/** Folders of JSON the app fetches lazily (not named in index.html); every file in them is precached. */
export const LAZY_DATA_DIRS = ['data/overlays'];

/**
 * {local, remote}: site-relative paths ('./' is the page itself) and absolute CDN URLs. `modules`: the modules the page
 * does not name (by default those only a dynamic import reaches; for the built site, every chunk of its bundle).
 */
export function precacheList(root, { modules = null } = {}) {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  const lazy = LAZY_DATA_DIRS.flatMap(d => (existsSync(join(root, d))
    ? readdirSync(join(root, d)).filter(f => f.endsWith('.json')).sort().map(f => `${d}/${f}`) : []));
  const urls = [...pageUrls(html), ...cssFiles(root, html), ...manifest.icons.map(i => i.src), ...lazy, ...LAZY_FILES, KINGS_FILE, METRICS_FILE, TEMPLES_FILE, STUDY_FILE, PEOPLE_FILE, RELIEF.file,
    ...(modules || moduleGraph(root).dynamicOnly)];
  const local = ['./', ...new Set(urls.filter(u => !isRemote(u)))];
  const remote = [...new Set(urls.filter(u => isRemote(u) && isPinned(u)))];
  return { local, remote };
}

/** {path: the first 16 hex digits of its bytes' SHA-256}: which files a new release has to download (sw.js install). */
export function precacheRevisions(root, local) {
  return Object.fromEntries(local.map(f => [f, createHash('sha256').update(readFileSync(join(root, f === './' ? 'index.html' : f))).digest('hex').slice(0, 16)]));
}

/** Short hash of the list and every local file's bytes: any change to the shell makes a new cache. */
export function precacheVersion(root, { local, remote }) {
  const h = createHash('sha256');
  for (const f of [...local, ...remote]) {
    h.update(f + '\n');
    if (!isRemote(f)) h.update(readFileSync(join(root, f === './' ? 'index.html' : f)));
  }
  return h.digest('hex').slice(0, 12);
}
