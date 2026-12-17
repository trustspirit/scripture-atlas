import { test } from 'node:test';
import assert from 'node:assert/strict';
import { faceOf, VESSELS, vesselSvgParts } from '../js/core/vessel.js';

test('vessels face east unless heading west', () => {
  assert.equal(faceOf(90), 'R');
  assert.equal(faceOf(270), 'L');
  assert.equal(faceOf(-100), 'L');
  assert.equal(faceOf(200), 'L');
  assert.equal(faceOf(0), 'R');
  assert.equal(faceOf(180), 'R');
  assert.equal(faceOf(undefined), 'R');
});

test('vessel drawings have a hull, sail and rigging, halo first', () => {
  for (const kind of ['ship', 'boat']) {
    const v = VESSELS[kind];
    assert.ok(v.w > 0 && v.h > 0 && v.hull && v.sail && v.lines.length);
    const parts = vesselSvgParts(kind, '#23803A');
    assert.equal(parts[0].attrs.stroke, '#fff');
    assert.equal(parts[parts.length - 1].attrs.d, v.hull);
  }
});
