import { test } from 'node:test';
import assert from 'node:assert/strict';
import { padFromRects, freeCamera, NO_PADDING, homeView, outOfView } from '../js/core/padding.js';

// A 390×844 phone: the map fills the screen under a 50px top bar overlay and a half sheet (422px).
const MAP = { left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844 };
const TOPBAR = { left: 0, top: 0, right: 390, bottom: 50, width: 390, height: 50 };
const sheet = (h) => ({ left: 0, top: 844 - h, right: 390, bottom: 844, width: 390, height: h });

test('freeCamera: the target sits in the middle of the free area through a one-off offset', () => {
  const pad = padFromRects(MAP, [TOPBAR, sheet(422)], { extra: 32 });
  const cam = freeCamera({ center: [35, 31], zoom: 6, duration: 600 }, pad);
  assert.deepEqual(cam.center, [35, 31]);
  assert.equal(cam.zoom, 6);
  assert.equal(cam.duration, 600);
  // free area: top..844-bottom; its middle is (top - bottom) / 2 px from the map's middle
  const mid = pad.top + (MAP.height - pad.top - pad.bottom) / 2;
  assert.equal(MAP.height / 2 + cam.offset[1], Math.round(mid));
  assert.ok(cam.offset[1] < 0, 'a bottom sheet lifts the target');
  assert.equal(cam.offset[0], 0);
});

test('freeCamera: never leaves padding on the map (regression: phone map stuck half off-screen)', () => {
  // MapLibre keeps an easeTo/flyTo `padding`; a full sheet left bottom ≈ 640px behind, which shifted the
  // pan limits so the world could not be dragged north and, zoomed out, half the screen was empty.
  const full = padFromRects(MAP, [TOPBAR, sheet(794)], { extra: 32 });
  assert.ok(full.bottom > 500);
  const cam = freeCamera({ center: [35, 31], padding: full }, full);
  assert.deepEqual(cam.padding, { top: 0, right: 0, bottom: 0, left: 0 });
  // the camera's own padding is used when no pad is given, and still dropped
  const own = freeCamera({ center: [0, 0], padding: { top: 10, bottom: 50, left: 40, right: 0 } });
  assert.deepEqual(own.offset, [20, -20]);
  assert.deepEqual(own.padding, { ...NO_PADDING });
  // a stale offset is replaced, not added to
  assert.deepEqual(freeCamera({ center: [0, 0], offset: [99, 99] }, NO_PADDING).offset, [0, 0]);
});

test('freeCamera: side panels (desktop index / card) shift the target sideways', () => {
  const cam = freeCamera({ center: [0, 0] }, { top: 32, bottom: 92, left: 412, right: 472 });
  assert.deepEqual(cam.offset, [-30, -30]);
  assert.ok(!Object.isFrozen(cam.padding), 'MapLibre may write to it');
});

// Guard (offset review, Minor 1): a call site that hands easeTo/flyTo a `padding` of its own leaves it on
// the map for good. Every one must go through freeCamera, and nothing may set the map's padding directly.
test('every easeTo / flyTo in js/ passes padding only through freeCamera', async () => {
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const root = new URL('../js/', import.meta.url).pathname;
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
  walk(root);
  /** The text between the call's own parentheses. */
  const argsAt = (src, open) => {
    let depth = 0;
    for (let i = open; i < src.length; i++) {
      if (src[i] === '(') depth++;
      else if (src[i] === ')' && --depth === 0) return src.slice(open + 1, i);
    }
    return src.slice(open + 1);
  };
  let calls = 0;
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    assert.ok(!/\.setPadding\(/.test(src), `${f} sets the map's padding`);
    for (const m of src.matchAll(/\.(easeTo|flyTo)\(/g)) {
      calls++;
      const args = argsAt(src, m.index + m[0].length - 1).trim();
      if (args.startsWith('freeCamera(')) continue;
      assert.ok(!/\bpadding\b/.test(args), `${f}: ${m[1]}(${args.slice(0, 80)}…) passes padding without freeCamera`);
    }
  }
  assert.ok(calls >= 10, `only ${calls} camera calls found`);
});

test('homeView: a tall screen opens nearer, on the lands where the places are', () => {
  const wide = homeView(1088, 714);
  const tall = homeView(390, 677);
  const width = ([[w], [e]]) => e - w;
  assert.ok(width(tall) < width(wide) / 2, 'fitted to its width, the wide view is mostly desert on a phone');
  for (const [lng, lat] of [[35.2, 31.8], [36.2, 36.2], [33.9, 28.5], [31.2, 29.9]]) {
    const [[w, s], [e, n]] = tall;
    assert.ok(lng > w && lng < e && lat > s && lat < n, `${lng},${lat}`);
  }
  assert.deepEqual(homeView(0, 0), wide, 'a map with no size yet');
});

test('outOfView: the results\' own box when none of them is on screen, else nothing to do', () => {
  const view = [[20, 27], [48, 42]];
  const palmyra = [-77.23, 43.06], grove = [-77.24, 43.04], jerusalem = [35.2, 31.8];
  assert.deepEqual(outOfView([palmyra, grove], view), [[-77.24, 43.04], [-77.23, 43.06]]);
  assert.equal(outOfView([palmyra, jerusalem], view), null);
  assert.equal(outOfView([], view), null);
  // the map turned past the antimeridian says 380 for 20
  assert.equal(outOfView([jerusalem], [[380, 27], [408, 42]]), null);
});
