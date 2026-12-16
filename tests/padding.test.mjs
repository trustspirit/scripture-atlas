import { test } from 'node:test';
import assert from 'node:assert/strict';
import { padFromRects, freeCamera, NO_PADDING } from '../js/core/padding.js';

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
