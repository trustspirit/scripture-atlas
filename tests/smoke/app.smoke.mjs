// Does the app start? The unit tests run its rules without a page, so a typing slip in js/main.js or a file missing from
// the repository passes them all. This opens the real thing in Chrome: served from a sub-path as GitHub Pages does, with
// every other server blocked, so the map tiles' weather never decides the result. `npm run smoke`; before every deploy
// in .github/workflows/deploy.yml. Not part of `npm test`, which needs nothing installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright-core';
import { GUIDE_KEY } from '../../js/core/guide.js';

// the repository, or with SMOKE_ROOT=_site what is deployed (scripts/build-site.mjs), where the modules have other names
const ROOT = join(new URL('../..', import.meta.url).pathname, process.env.SMOKE_ROOT || '.');
const BASE = '/scripture-atlas/';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

let server;
let origin;
let browser;
/** One of the modules the page asks for at once. */
const ONE_MODULE = readFileSync(join(ROOT, 'index.html'), 'utf8').match(/rel="modulepreload" href="([^"]+)"/)[1];
// only a failure waits this long: drawing the map in software is slow on a busy machine
const WAIT = 45000;
const missing = []; // files asked for that the site does not have

before(async () => {
  server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.startsWith(BASE) ? normalize(path.slice(BASE.length) || 'index.html') : null;
    try {
      if (!file || file.startsWith('..')) throw new Error('outside the site');
      const body = await readFile(join(ROOT, file));
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
    } catch {
      if (path !== '/favicon.ico') missing.push(path);
      res.writeHead(404).end();
    }
  });
  await new Promise(done => { server.listen(0, '127.0.0.1', done); });
  origin = `http://127.0.0.1:${server.address().port}`;
  // the Chrome already on the machine (GitHub's runners have it); WebGL drawn in software, there being no GPU
  browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
});
after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

/** A page on the app at `hash`, as a returning reader sees it; `problems` collects what went wrong in it. */
async function open(hash = '', { width = 1280, height = 800, offline = false, block = null } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR', serviceWorkers: offline ? 'allow' : 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT);
  const problems = [];
  page.on('pageerror', e => problems.push(String(e)));
  // the app's own complaints; not the browser's line for each blocked tile
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|Failed to fetch|AJAXError/.test(m.text())) problems.push(m.text()); });
  if (!offline) await page.route('**/*', r => (r.request().url().startsWith(origin) && !(block && r.request().url().includes(block)) ? r.continue() : r.abort()));
  await page.addInitScript((seen) => {
    // been here before: no first-visit guide, start panel or schematic note
    for (const k of seen) localStorage.setItem(k, '1');
    // the map, to ask it what it has drawn
    let lib;
    Object.defineProperty(window, 'maplibregl', { configurable: true, get: () => lib, set(v) { lib = v; const M = v.Map; v.Map = class extends M { constructor(o) { super(o); window.atlasMap = this; } }; } });
  }, [GUIDE_KEY, 'scripture-atlas.intro.v1', 'scripture-atlas.schematic-intro.v1']);
  // on this machine the service worker is asked for by name (js/pwa.js)
  await page.goto(`${origin}${BASE}${offline ? '?sw' : ''}${hash}`);
  return { page, problems, close: () => context.close() };
}
const started = (page) => page.waitForFunction(() => !document.getElementById('boot') && document.querySelectorAll('.modes--top .modes__num').length === 3, null, { timeout: WAIT });
const text = (page, sel) => page.locator(sel).first().innerText();

// two pages at a time: each draws a map in software
test('the app', { concurrency: 2, timeout: 240000 }, async (t) => {
  await Promise.all([
    t.test('starts: the tabs count, the list is there, the places are on the map', async () => {
      const { page, problems, close } = await open();
      await started(page);
      for (const n of await page.locator('.modes--top .modes__num').allInnerTexts()) assert.ok(Number(n) > 50, `a tab counts ${n}`);
      await page.locator('.modes--top [data-view="places"]').click();
      assert.ok(await page.locator('.list .item').count() > 300);
      await page.waitForFunction(() => window.atlasMap.getSource('places') && atlasMap.queryRenderedFeatures().filter(f => f.source === 'places').length > 50, null, { timeout: WAIT });
      assert.deepEqual(problems, []);
      await close();
    }),
    ...[
      ['#place=jerusalem', '#drawer h2', /예루살렘/, '#drawer [data-focus^="event:"]'],
      ['#journey=paul-journey-2&stop=10', '.now__num', /^10\/19$/, '.strip .st'],
      ['#person=paul', '.jd__title', /바울/, '.pd-ev'],
      ['#temple=seoul-korea', '#drawer h2', /서울/, '#drawer img'],
      ['#view=schematic&place=zarahemla', '#drawer h2', /제이라헤믈라/, '#schematic .sch-node'],
    ].map(([hash, title, says, then]) => t.test(`opens ${hash}`, async () => {
      const { page, problems, close } = await open(hash);
      await started(page);
      assert.match(await text(page, title), says);
      await page.locator(then).first().waitFor({ state: 'attached' }); // what its own files bring
      assert.deepEqual(problems, []);
      await close();
    })),
    t.test('finds: 요단강, and Enter opens it', async () => {
      const { page, problems, close } = await open();
      await started(page);
      await page.locator('.search__input').fill('요단강');
      assert.match(await text(page, '.sr__t'), /요단 강/);
      await page.locator('.search__input').press('Enter');
      assert.match(await text(page, '#drawer h2'), /요단 강/);
      assert.deepEqual(problems, []);
      await close();
    }),
    // js/host.js: where nothing is remembered between two visits, a frame would greet its reader every time
    t.test('on a phone, first visit: the guide comes by itself, but not in a frame of another page', async () => {
      const visit = async (framed) => {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', serviceWorkers: 'block' });
        const page = await context.newPage();
        await page.route('**/*', r => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
        if (framed) await page.setContent(`<iframe src="${origin}${BASE}" style="width:380px;height:800px"></iframe>`);
        else await page.goto(`${origin}${BASE}`);
        const site = framed ? page.frameLocator('iframe') : page;
        await site.locator('.modes__num').first().waitFor({ state: 'attached', timeout: WAIT });
        return { page, guide: site.locator('.guide').first(), list: site.locator('html[data-list]'), close: () => context.close() };
      };
      const [alone, framed] = await Promise.all([visit(false), visit(true)]);
      await alone.guide.waitFor({ timeout: WAIT });
      await framed.page.waitForTimeout(4500); // the longest a guide waits for the map (js/main.js)
      assert.deepEqual([await framed.guide.count(), await framed.list.count()], [0, 0]);
      await Promise.all([alone.close(), framed.close()]);
    }),
    t.test('on a phone: the list opens over the map, a row opens its card', async () => {
      const { page, problems, close } = await open('', { width: 390, height: 844 });
      await started(page);
      await page.locator('.list-btn').click();
      await page.locator('html[data-list]').waitFor();
      await page.locator('.ldr [data-view="places"]').click();
      const row = page.locator('.ldr .item[data-place]').first();
      const name = (await row.locator('.item__t').innerText()).split('\n')[0];
      await row.click();
      assert.equal(await text(page, '#drawer h2'), name);
      assert.deepEqual(problems, []);
      await close();
    }),
    t.test('searching: a tab shows the results it counts, and the way back to them all', async () => {
      const { page, problems, close } = await open();
      await started(page);
      await page.locator('.search__input').fill('바울');
      await page.locator('.sr__r').first().waitFor();
      const all = await page.locator('.sr__r').count();
      assert.equal(await page.locator('.modes--top [aria-pressed="true"]').count(), 0, 'every kind is listed: no tab is on');
      const tab = page.locator('.modes--top [data-view="journeys"]');
      const counted = Number(await tab.locator('.modes__num').innerText());
      await tab.click();
      assert.equal(await page.locator('.sr__r').count(), counted);
      assert.deepEqual([...new Set(await page.locator('.sr__r .badge').allInnerTexts())], ['여정']);
      assert.equal(await page.locator('.search__input').inputValue(), '바울');
      // a kind with none says so and offers the rest; the box still names a list that is there
      await page.locator('.modes--top [data-view="places"]').click();
      assert.equal(await page.locator('.sr__r').count(), 0);
      assert.equal(await page.evaluate(() => !!document.getElementById(document.querySelector('.search__input').getAttribute('aria-controls'))), true);
      await page.locator('.sr__every').click();
      assert.equal(await page.locator('.sr__r').count(), all);
      assert.deepEqual(problems, []);
      await close();
    }),
    t.test('a search answered far away takes the map there; cleared, the map comes back', async () => {
      const { page, problems, close } = await open();
      await started(page);
      await page.waitForFunction(() => window.atlasMap.loaded() || atlasMap.getCenter().lng > 25);
      const lng = () => page.evaluate(() => atlasMap.getCenter().lng);
      const home = await lng();
      await page.locator('.search__input').fill('팔마이라');
      await page.waitForFunction(() => atlasMap.getCenter().lng < -70 && !atlasMap.isMoving());
      await page.locator('.search__clear').click();
      await page.waitForFunction((x) => Math.abs(atlasMap.getCenter().lng - x) < 0.5, home);
      assert.deepEqual(problems, []);
      await close();
    }),
    t.test('a link to a person: the 인물 tab is on, and closing them leaves the reader there', async () => {
      const { page, problems, close } = await open('#person=paul');
      await started(page);
      const on = () => page.locator('.modes--top [aria-pressed="true"]').getAttribute('data-view');
      assert.equal(await on(), 'people');
      assert.match(await page.locator('.pd__tl a').getAttribute('href'), /\/gospel-history\/#person=paul$/);
      await page.locator('.jd__back').click();
      await page.locator('.list .item[data-person]').first().waitFor();
      assert.equal(await on(), 'people');
      assert.deepEqual(problems, []);
      await close();
    }),
    t.test('narrowing: one press for one collection or one era, one more for all', async () => {
      const { page, problems, close } = await open();
      await started(page);
      const groups = () => page.locator('.list section.grp-sec > .grp').count();
      const all = await groups();
      await page.locator('.chip[data-id="ot"]').click();
      assert.equal(await groups(), 1);
      await page.locator('.chip-all').click();
      assert.equal(await groups(), all);
      assert.ok(!(await page.locator('.chip-all').isVisible()), 'nothing left out: nothing to bring back');
      await page.locator('.r-era', { hasText: '왕국' }).click();
      assert.match(await text(page, '.r-range'), /1050.*586/);
      await page.locator('.r-era', { hasText: '왕국' }).click();
      assert.match(await text(page, '.r-range'), /오늘날/);
      assert.deepEqual(problems, []);
      await close();
    }),
    t.test('the 장소 list goes to a letter, and the arrows walk it', async () => {
      const { page, problems, close } = await open();
      await started(page);
      await page.locator('.modes--top [data-view="places"]').click();
      await page.locator('.abc__b', { hasText: 'ㅎ' }).click();
      const focused = () => page.evaluate(() => document.activeElement.querySelector('.item__t')?.innerText || '');
      const first = await focused();
      assert.match(first, /^[하-힣]/);
      await page.keyboard.press('ArrowDown');
      assert.notEqual(await focused(), first);
      await page.keyboard.press('ArrowUp');
      assert.equal(await focused(), first);
      assert.deepEqual(problems, []);
      await close();
    }),
    ...[[1366, 768, ''], [1280, 620, ''], [720, 450, '#place=jerusalem']].map(([width, height, hash]) => t.test(`nothing on the map lies over another: ${width}×${height} ${hash}`, async () => {
      const { page, close } = await open(hash, { width, height });
      await started(page);
      await page.waitForFunction(() => document.querySelector('.portal-cue:not([hidden])')?.style.top && atlasMap.areTilesLoaded() !== undefined && !atlasMap.isMoving());
      await page.waitForTimeout(500);
      const over = await page.evaluate((id) => {
        const box = (n) => n.getBoundingClientRect();
        const seen = (s) => [...document.querySelectorAll(s)].filter(n => n.getClientRects().length);
        const meet = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
        const fixed = seen('.cart, .maplibregl-ctrl');
        const out = [];
        for (const n of [...seen('.gt'), ...seen('.portal-cue')]) for (const f of fixed) if (meet(box(n), box(f))) out.push(`${n.className} ${n.innerText.trim()} × ${f.className}`);
        if (id) {
          const p = atlasMap.project([35.235, 31.777]);
          const m = box(document.getElementById('map'));
          const at = { left: m.left + p.x - 18, right: m.left + p.x + 18, top: m.top + p.y - 18, bottom: m.top + p.y + 18 };
          for (const n of seen('.portal-cue')) if (meet(box(n), at)) out.push('the cue covers the chosen place');
        }
        return out;
      }, hash);
      assert.deepEqual(over, []);
      await close();
    })),
    t.test('on a phone, a stop’s text has the sheet’s width, and room to read', async () => {
      const { page, problems, close } = await open('#journey=paul-journey-2&stop=16', { width: 390, height: 844 });
      await started(page);
      await page.locator('.sheet__grab').click();
      // (the sheet is still rising for a moment: wait for the room, not for a time)
      const body = () => page.evaluate(() => document.querySelector('.now__body').clientHeight);
      await page.waitForFunction(() => document.querySelector('.now__body').clientHeight > 165, null, { timeout: 8000 }).catch(() => {});
      assert.ok(await body() > 165, `${await body()}px of it show`);
      const width = await page.evaluate(() => document.querySelector('.now__text').clientWidth);
      assert.ok(width > 330, `the text is ${width}px wide`);
      assert.deepEqual(problems, []);
      await close();
    }),
    t.test('on a phone the first view stands in the free map, not in the half a rising sheet would leave', async () => {
      const { page, problems, close } = await open('', { width: 390, height: 844 });
      await started(page);
      await page.waitForFunction(() => window.atlasMap.isStyleLoaded() !== undefined && !document.querySelector('#sheet').classList.contains('is-snapping'));
      await page.waitForTimeout(1200);
      const r = await page.evaluate(() => {
        const top = document.querySelector('#topbar').getBoundingClientRect().bottom;
        const foot = document.querySelector('#sheet').getBoundingClientRect().top;
        return { zoom: atlasMap.getZoom(), at: (atlasMap.project([35.2, 33]).y - top) / (foot - top) };
      });
      assert.ok(r.zoom > 3.8, `zoom ${r.zoom}`);
      assert.ok(r.at > 0.4 && r.at < 0.65, `the Bible lands are ${Math.round(r.at * 100)}% down the free map`);
      assert.deepEqual(problems, []);
      await close();
    }),
    t.test('on a phone, searching: a tab pressed keeps the list open on its results', async () => {
      const { page, problems, close } = await open('', { width: 390, height: 844 });
      await started(page);
      await page.locator('.search__input').click();
      await page.locator('.search__input').fill('바울');
      await page.locator('.ldr .sr__r').first().waitFor();
      await page.locator('.ldr [data-view="people"]').click();
      assert.deepEqual(await page.locator('.ldr .sr__r .badge').allInnerTexts(), ['인물']);
      assert.ok(await page.evaluate(() => document.documentElement.dataset.list), 'the drawer is still open');
      assert.deepEqual(problems, []);
      await close();
    }),
    t.test('playing: a stop with a long text is held no longer than the others, until the menu says so', async () => {
      const { page, problems, close } = await open('#journey=paul-journey-2&stop=4');
      await started(page);
      const at = (n) => page.waitForFunction((x) => document.querySelector('.now__num').textContent === `${x}/19`, n);
      await page.locator('.pl-play').click();
      await at(5); // 드로아: its text alone takes 12 s to read
      const t0 = Date.now();
      await at(6);
      assert.ok(Date.now() - t0 < 8000, `${Date.now() - t0} ms on it`);
      await page.locator('.layers__btn').click();
      assert.equal(await page.locator('#dwell-toggle').isChecked(), false);
      await page.locator('label[for="dwell-toggle"]').click();
      await page.reload();
      await started(page);
      assert.equal(await page.locator('#dwell-toggle').isChecked(), true, 'remembered');
      assert.deepEqual(problems, []);
      await close();
    }),
    t.test('a stop’s link over its open journey: at that stop, not playing', async () => {
      const { page, problems, close } = await open('#journey=paul-journey-2');
      await started(page);
      await page.evaluate(() => { location.hash = '#journey=paul-journey-2&stop=19'; });
      await page.waitForFunction(() => document.documentElement.dataset.player && document.querySelector('.now__num').textContent === '19/19');
      assert.equal(await page.locator('.pl-play').getAttribute('aria-label'), '재생');
      assert.deepEqual(problems, []);
      await close();
    }),
    t.test('a link to nobody says so', async () => {
      const { page, close } = await open('#person=nobody');
      await started(page);
      await page.locator('.map-deadlink:not([hidden])').waitFor();
      assert.match(await text(page, '.map-deadlink'), /인물을 찾지 못했습니다/);
      await close();
    }),
    t.test('by key: a person opened takes the focus, the first time too', async () => {
      const { page, problems, close } = await open('#place=jerusalem');
      await started(page);
      // its view is a module of its own, and slow to come
      await page.route(/\/js\/(ui\/browse\/)?person[^/]*\.js$/, async r => { await new Promise(x => { setTimeout(x, 1500); }); await r.continue(); });
      await page.locator('.modes--top [data-view="people"]').click();
      await page.locator('.list .item[data-person="paul"]').focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement && document.activeElement.matches('.jd__title'));
      assert.deepEqual(problems, []);
      await close();
    }),
    t.test('says so when one of its modules does not come', async () => {
      const { page, close } = await open('', { block: ONE_MODULE });
      await page.locator('#boot-retry').waitFor({ state: 'visible' });
      assert.match(await text(page, '#boot-msg'), /불러오지 못했습니다/);
      await close();
    }),
  ]);
});

test('installed: with every server gone, the app still opens', { timeout: 120000 }, async () => {
  const { page, problems, close } = await open('', { offline: true });
  await started(page);
  // the new release waits for nothing on a first visit: every file it lists is in its cache
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated', null, { timeout: WAIT });
  await page.context().setOffline(true);
  await page.evaluate(() => { location.hash = '#place=jerusalem'; });
  await page.reload();
  await started(page);
  assert.match(await text(page, '#drawer h2'), /예루살렘/);
  assert.deepEqual(problems, []);
  await close();
});

test('nothing the app asked of its own site was missing', () => { assert.deepEqual([...new Set(missing)], []); });
