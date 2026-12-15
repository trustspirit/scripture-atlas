// node scripts/make-previews.mjs [base-url] → screenshots/wide.png, screenshots/narrow.png (install dialog,
// manifest.webmanifest). Shoots the real app, so serve the repo's parent folder first, e.g.
//   (cd .. && python3 -m http.server 8082)
//   PLAYWRIGHT=/path/to/node_modules/playwright/index.mjs node scripts/make-previews.mjs http://localhost:8082/scripture-atlas/
// Playwright is not a project dependency (see scripts/make-icons.mjs).
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = process.argv[2] || 'http://localhost:8082/scripture-atlas/';
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
const browser = await chromium.launch({ channel: 'chrome' });
mkdirSync(join(root, 'screenshots'), { recursive: true });

/** Open `hash` at the given viewport, let the map tiles settle, and return the page. */
async function open(hash, opts) {
  const ctx = await browser.newContext({ deviceScaleFactor: 1, serviceWorkers: 'block', ...opts });
  // the start panel is a first-visit aid: previews show the app as a returning reader sees it
  await ctx.addInitScript(() => { try { localStorage.setItem('scripture-atlas.intro.v1', '1'); } catch { /* */ } });
  const page = await ctx.newPage();
  await page.goto(base + hash, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2500);
  return page;
}

const shots = [
  ['wide.png', '#journey=paul-journey-1', { viewport: { width: 1280, height: 720 } }],
  ['narrow.png', '#place=jerusalem', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
];
for (const [file, hash, opts] of shots) {
  const page = await open(hash, opts);
  await page.screenshot({ path: join(root, 'screenshots', file) });
  await page.context().close();
  console.log(`screenshots/${file}`);
}
await browser.close();
