// js/ui/schematic/camera.js: the plate's zoom / pan is owned by the camera; the parts move it only
// through its methods (no browser: eases are jumps here, ms = 0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCamera } from '../js/ui/schematic/camera.js';
import { IDENTITY } from '../js/core/zoom.js';

// no browser: frames never run (an ease stays pending), cancelling is a no-op
globalThis.requestAnimationFrame ??= () => 1;
globalThis.cancelAnimationFrame ??= () => {};

const base = { L: 0, T: 0, R: 100, B: 100 };
const free = { L: 0, T: 0, R: 100, B: 100 };
const make = () => {
  let renders = 0;
  const area = { base, free };
  const cam = createCamera({ area: () => area, render: () => { renders++; } });
  return { cam, renders: () => renders };
};

test('the view starts at the 1× fit and is read-only from outside', () => {
  const { cam } = make();
  assert.deepEqual(cam.view, IDENTITY);
  assert.throws(() => { 'use strict'; cam.view = { k: 2, tx: 0, ty: 0 }; }, TypeError);
});

test('setView and a jump (ms 0) draw the plate again', () => {
  const { cam, renders } = make();
  cam.setView({ k: 2, tx: -50, ty: -50 });
  assert.equal(cam.view.k, 2);
  cam.animateView(IDENTITY, 0);
  assert.deepEqual(cam.view, IDENTITY);
  assert.equal(renders(), 2);
});

test('following a played journey; letting go returns to the whole plate; the reader can take over', () => {
  const { cam } = make();
  cam.follow();
  assert.equal(cam.following, true);
  cam.takeOver();
  assert.equal(cam.following, false);
  cam.setView({ k: 2, tx: -50, ty: -50 });
  cam.letGo(); // not following: the view stays
  assert.equal(cam.view.k, 2);
});

test('settle refits a followed journey when the free area changes, and clamps the view', () => {
  const { cam } = make();
  const fits = [];
  const fitView = (box, max) => { fits.push([box, max]); return { k: 1.5, tx: -10, ty: -10 }; };
  cam.follow();
  cam.fit([10, 10, 40, 40], 2.2, 'a', IDENTITY); // an ease (520 ms) starts
  cam.stop();
  cam.settle(base, free, 'a', fitView); // same area: no refit
  assert.equal(fits.length, 0);
  const v = cam.settle(base, free, 'b', fitView);
  assert.deepEqual(fits, [[[10, 10, 40, 40], 2.2]]);
  assert.equal(v.k, 1.5);
  cam.reset();
  assert.deepEqual(cam.view, IDENTITY);
  assert.equal(cam.following, false);
});
