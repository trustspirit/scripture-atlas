import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zoomAbout, panBy, clampView, fitView, fitGrid, lerpView, IDENTITY, MAX_K } from '../js/core/zoom.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const base = { L: 100, T: 50, R: 700, B: 600 };
const free = { L: 80, T: 40, R: 720, B: 620 };

test('zoom about a point keeps that point still', () => {
  const v = zoomAbout(IDENTITY, 2, [400, 300]);
  assert.equal(v.k, 2);
  near(400 * v.k + v.tx, 400 * 2 + v.tx); // trivially
  // the plate point under the cursor before is under it after
  const px = (400 - IDENTITY.tx) / IDENTITY.k, py = (300 - IDENTITY.ty) / IDENTITY.k;
  near(px * v.k + v.tx, 400); near(py * v.k + v.ty, 300);
  const w = zoomAbout(v, 1.5, [100, 500]);
  const qx = (100 - v.tx) / v.k;
  near(qx * w.k + w.tx, 100);
});

test('zoom is clamped to 1×…6×', () => {
  assert.equal(zoomAbout(IDENTITY, 0.5, [10, 10]).k, 1);
  assert.equal(zoomAbout({ k: 5, tx: 0, ty: 0 }, 4, [10, 10]).k, MAX_K);
});

test('pan is clamped to the plate; 1× is always the fit', () => {
  assert.deepEqual(clampView({ k: 1, tx: 300, ty: -90 }, base, free), IDENTITY);
  const v = clampView(panBy({ k: 2, tx: -400, ty: -300 }, 5000, 0), base, free);
  near(2 * base.L + v.tx, free.L); // left edge of the plate stops at the left of the box
  const w = clampView({ k: 2, tx: -5000, ty: -5000 }, base, free);
  near(2 * base.R + w.tx, free.R);
  near(2 * base.B + w.ty, free.B);
});

test('fit a box: centred, within limits', () => {
  const box = { L: 300, T: 200, R: 400, B: 300 };
  const v = fitView(box, base, free, { pad: 20, max: 3 });
  assert.equal(v.k, 3);
  near((box.L + box.R) / 2 * v.k + v.tx, (free.L + free.R) / 2);
  const all = fitView(base, base, free);
  assert.deepEqual(all, IDENTITY);
});

test('eased steps interpolate zoom geometrically', () => {
  const m = lerpView({ k: 1, tx: 0, ty: 0 }, { k: 4, tx: 100, ty: -40 }, 0.5);
  near(m.k, 2); near(m.tx, 50); near(m.ty, -20);
});

test('zooming or pinching out never leaves the plate: only 「세계 지도로」 and Escape do (owner 2026-12-20)', async () => {
  const { readFileSync } = await import('node:fs');
  const zoom = await import('../js/core/zoom.js');
  for (const k of ['exitPull', 'pinchExit', 'wheelGesture', 'EXIT_AT', 'PINCH_EXIT']) assert.equal(zoom[k], undefined, k);
  const g = readFileSync(new URL('../js/ui/schematic/gestures.js', import.meta.url), 'utf8');
  assert.ok(!/showMap|exitHint/.test(g), 'gestures.js never leaves the plate');
  assert.ok(!readFileSync(new URL('../js/ui/schematic.js', import.meta.url), 'utf8').includes('sch-exithint'));
});

test('fitting a grid box again after the free area changes centres it in the new area', () => {
  // a phone plate (1.1 wide per unit tall) laid out in the free area, as the schematic does
  const plateIn = (f) => {
    const fw = f.R - f.L, fh = f.B - f.T, h = Math.min(fh, fw / 1.1);
    const L = f.L + (fw - h * 1.1) / 2, T = f.T + (fh - h) / 2;
    return { L, T, R: L + h * 1.1, B: T + h };
  };
  const box = [9, 55, 40, 72]; // a played journey, grid units
  const centreY = (v, plate, f) => {
    const y = (g) => plate.T + (g / 100) * (plate.B - plate.T);
    return v.k * (y(box[1] - 6) + y(box[3] + 6)) / 2 + v.ty - (f.T + f.B) / 2;
  };
  const half = { L: 8, T: 102, R: 382, B: 369 };
  const peek = { L: 8, T: 102, R: 382, B: 629 };
  const atHalf = fitGrid(box, plateIn(half), half, { max: 2.2 });
  near(centreY(atHalf, plateIn(half), half), 0, 0.5);
  // the sheet settles on peek: the view kept from the half sheet leaves the journey off centre…
  assert.ok(Math.abs(centreY(clampView(atHalf, plateIn(peek), peek), plateIn(peek), peek)) > 50);
  // …fitting the same grid box again centres it
  near(centreY(fitGrid(box, plateIn(peek), peek, { max: 2.2 }), plateIn(peek), peek), 0, 0.5);
});

test('a hand pan may carry the plate a little past its edge (slack), fits never', async () => {
  const { PAN_SLACK } = await import('../js/core/zoom.js');
  const s = PAN_SLACK * (free.R - free.L);
  const v = clampView(panBy({ k: 2, tx: -400, ty: -300 }, 5000, 0), base, free, { slack: PAN_SLACK });
  near(2 * base.L + v.tx, free.L + s); // the left edge may come in by the slack, no further
  // at 1× the plate may move too, by the slack, and comes back to the fit without it
  const w = clampView({ k: 1, tx: 5000, ty: 0 }, base, free, { slack: PAN_SLACK });
  near(w.tx, (free.R - base.R) + s); // the far limit plus the slack
  assert.deepEqual(clampView({ k: 1, tx: 300, ty: -90 }, base, free), IDENTITY);
});
