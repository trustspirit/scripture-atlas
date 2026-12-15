// node scripts/make-previews.mjs [base-url] → screenshots/wide.png, screenshots/narrow.png (install dialog,
// manifest.webmanifest) and og.png (1200×630 link preview, index.html og:image). Shoots the real app, so serve the repo's parent folder first, e.g.
//   (cd .. && python3 -m http.server 8082)
//   PLAYWRIGHT=/path/to/node_modules/playwright/index.mjs node scripts/make-previews.mjs http://localhost:8082/scripture-atlas/
// Playwright is not a project dependency (see scripts/make-icons.mjs).
import { mkdirSync, readFileSync } from 'node:fs';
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

// ---------- og.png: d1 plate — wordmark column + a crop of the map showing a journey ----------
// The app at 1072×734 leaves a 720×550 map area between the index panel, top bar and ruler: that crop,
// at 1:1, becomes the right-hand plate of the preview.
{
  const page = await open('#journey=paul-journey-2', { viewport: { width: 1072, height: 734 } });
  await page.addStyleTag({ content: '.maplibregl-ctrl-top-right, .maplibregl-ctrl-bottom-right, .maplibregl-ctrl-bottom-left, #map-tools { display: none !important; }' });
  const free = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    return { x: r('#index').right, y: r('#topbar').bottom, right: innerWidth, bottom: r('#ruler').top };
  });
  // a touch wider than the app's own framing, so the end labels clear the crop's edges
  await page.mouse.move((free.x + free.right) / 2 - 140, (free.y + free.bottom) / 2 + 40);
  await page.mouse.wheel(0, 190);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  const crop = await page.screenshot({ clip: { x: free.x, y: free.y, width: free.right - free.x, height: free.bottom - free.y } });
  await page.context().close();

  const icon = readFileSync(join(root, 'icons/icon.svg'), 'utf8').replace(/<title>.*?<\/title>/, '');
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const og = await ctx.newPage();
  await og.setContent(`<!doctype html><html lang="ko"><head>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard-dynamic-subset.min.css">
<style>
  :root { --ink: #1B1E23; --paper: #FBFBF8; --grey: #595E63; --hair: #CDD2D2; --water: #3F6E8A; }
  html, body { margin: 0; width: 1200px; height: 630px; background: var(--paper); color: var(--ink);
    font-family: Pretendard, -apple-system, sans-serif; word-break: keep-all; -webkit-font-smoothing: antialiased; }
  .plate { position: absolute; inset: 18px; border: 3px solid var(--ink); }
  .plate::after { content: ''; position: absolute; inset: 5px; border: 1px solid var(--ink); }
  .col { position: absolute; left: 58px; top: 52px; width: 340px; height: 526px; display: flex; flex-direction: column; }
  .mark { width: 92px; height: 92px; }
  .mark svg { width: 100%; height: 100%; display: block; }
  h1 { margin: 26px 0 0; font-size: 76px; line-height: 1; font-weight: 800; letter-spacing: -0.03em; }
  .en { margin-top: 12px; font-size: 22px; letter-spacing: 0.14em; color: var(--grey); text-transform: uppercase; }
  .rule { margin: 26px 0 22px; border-top: 3px solid var(--ink); box-shadow: 0 3px 0 -1px var(--paper), 0 4px 0 -1px var(--ink); width: 100%; }
  p { margin: 0; font-size: 23px; line-height: 1.55; font-weight: 600; }
  .foot { margin-top: auto; font-size: 16px; color: var(--grey); letter-spacing: 0.02em; }
  .map { position: absolute; left: 432px; top: 40px; width: 720px; height: 550px; border-left: 1px solid var(--ink); overflow: hidden; }
  .map img { display: block; width: 720px; height: 550px; }
  .cap { position: absolute; right: 18px; top: 16px; padding: 6px 12px 5px; background: var(--paper); border: 1px solid var(--ink); outline: 1px solid var(--ink); outline-offset: 3px; }
  .cap b { display: block; font-size: 13px; letter-spacing: 0.08em; color: var(--grey); font-weight: 600; }
  .cap span { font-size: 20px; font-weight: 800; }
  .attr { position: absolute; right: 8px; bottom: 6px; padding: 1px 6px; background: var(--paper); font-size: 11px; color: var(--grey); }
</style></head><body>
<div class="plate"></div>
<div class="col">
  <div class="mark">${icon}</div>
  <h1>경전 지도</h1>
  <div class="en">Scripture Atlas</div>
  <div class="rule"></div>
  <p>경전의 장소와 여정을 지도 위에서 따라가 보세요. 성경, 몰몬경, 교리와 성약, 값진 진주, 교회 역사.</p>
  <div class="foot">trustspirit.github.io/scripture-atlas</div>
</div>
<div class="map"><img src="data:image/png;base64,${crop.toString('base64')}" alt="">
  <div class="cap"><b>여정</b><span>바울의 2차 선교 여행</span></div>
  <div class="attr">© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors · Esri</div>
</div>
</body></html>`, { waitUntil: 'networkidle' });
  await og.evaluate(() => document.fonts.ready);
  await og.screenshot({ path: join(root, 'og.png') });
  await ctx.close();
  console.log('og.png');
}
await browser.close();
