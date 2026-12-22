// How the map is made: always north up, its controls named in Korean, and ready to draw on as soon as its style is
// in (not when the last basemap tile is).
import test from 'node:test';
import assert from 'node:assert/strict';

const made = [];
class Map_ {
  constructor(options) {
    this.options = options; this.once_ = {}; this.off_ = []; this.images = {};
    this.touchZoomRotate = { disableRotation: () => this.off_.push('touch') };
    this.keyboard = { disableRotation: () => this.off_.push('keyboard') };
    made.push(this);
  }
  addControl() {}
  on() {}
  once(type, fn) { (this.once_[type] ||= []).push(fn); }
  fire(type) { for (const fn of this.once_[type] || []) fn(); this.once_[type] = []; }
  hasImage() { return true; }
  addImage() {}
  getContainer() { return { querySelector: () => null, classList: { toggle() {} } }; }
}
globalThis.maplibregl = { Map: Map_, NavigationControl: class {}, addProtocol() {} };
const { createMap } = await import('../js/map/map.js');
const { whenReady } = await import('../js/map/state.js');

test('the map cannot be turned or tilted: nothing on the page would turn it back', () => {
  const map = createMap('map');
  const o = map.options;
  assert.deepEqual([o.dragRotate, o.pitchWithRotate, o.touchPitch], [false, false, false]);
  assert.deepEqual(map.off_.sort(), ['keyboard', 'touch']);
});

test('the map and its buttons are named in Korean', () => {
  const { locale } = createMap('map').options;
  assert.match(locale['Map.Title'], /^지도.*화살표/);
  assert.notEqual(locale['Map.Title'], '지도', 'its box in index.html is 「지도」: two regions of one name');
  assert.equal(locale['NavigationControl.ZoomIn'], '확대');
  assert.equal(locale['NavigationControl.ZoomOut'], '축소');
});

test('drawing waits for the style only, not for every tile in view', () => {
  const map = createMap('map');
  const done = [];
  whenReady(map, () => done.push('dots'));
  assert.deepEqual(done, []);
  map.fire('style.load');
  assert.deepEqual(done, ['dots']);
  whenReady(map, () => done.push('later'));
  assert.deepEqual(done, ['dots', 'later']);
});
