// node scripts/make-icons.mjs → icons/*.svg and icons/*.png (committed; the site has no build step).
// Renders the SVGs from scripts/lib/icon-art.mjs with Playwright + system Chrome. Playwright is not a
// project dependency: point PLAYWRIGHT at its index.mjs, e.g.
//   PLAYWRIGHT=/path/to/node_modules/playwright/index.mjs node scripts/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { iconSvg, maskableSvg, faviconSvg } from './lib/icon-art.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'icons');
mkdirSync(out, { recursive: true });

const svgs = { 'icon.svg': iconSvg(), 'maskable.svg': maskableSvg(), 'favicon.svg': faviconSvg() };
for (const [f, s] of Object.entries(svgs)) writeFileSync(join(out, f), s);

const PNGS = [
  ['icon-192.png', 'icon.svg', 192],
  ['icon-512.png', 'icon.svg', 512],
  ['icon-maskable-512.png', 'maskable.svg', 512],
  ['apple-touch-icon.png', 'maskable.svg', 180],
  ['favicon-32.png', 'favicon.svg', 32],
];

const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
const browser = await chromium.launch({ channel: 'chrome' });
for (const [file, src, size] of PNGS) {
  // a fresh page per size: resizing one page between shots can leave the old viewport for the screenshot
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  const svg = svgs[src].replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`);
  await page.setContent(`<!doctype html><style>html,body{margin:0}svg{display:block}</style>${svg}`);
  await page.screenshot({ path: join(out, file), clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
  console.log(`icons/${file} ${size}×${size}`);
}
await browser.close();
