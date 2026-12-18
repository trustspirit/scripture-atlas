import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLayerPrefs, withLayerPref } from '../js/core/prefs.js';

test('readLayerPrefs: the remembered switches, malformed input dropped', () => {
  assert.deepEqual(readLayerPrefs(null), {});
  assert.deepEqual(readLayerPrefs('not json'), {});
  assert.deepEqual(readLayerPrefs('[1]'), {});
  assert.deepEqual(readLayerPrefs('{"temples":true,"satellite":false,"eras":true,"eraChoice":"roman-provinces"}'),
    { temples: true, satellite: false, eras: true, eraChoice: 'roman-provinces' });
  assert.deepEqual(readLayerPrefs('{"temples":"yes","eraChoice":"<x>","selectedPlaceId":"rome"}'), {});
});

test('withLayerPref: adds one switch the reader set, keeps the others', () => {
  const a = withLayerPref(null, 'temples', true);
  assert.deepEqual(JSON.parse(a), { temples: true });
  const b = withLayerPref(a, 'satellite', true);
  assert.deepEqual(JSON.parse(b), { temples: true, satellite: true });
  assert.deepEqual(JSON.parse(withLayerPref(b, 'temples', false)), { temples: false, satellite: true });
  assert.deepEqual(JSON.parse(withLayerPref(b, 'eraChoice', 'auto')), { temples: true, satellite: true, eraChoice: 'auto' });
  // unknown keys and wrong types leave it as it was
  assert.deepEqual(JSON.parse(withLayerPref(b, 'selectedPlaceId', 'rome')), { temples: true, satellite: true });
  assert.deepEqual(JSON.parse(withLayerPref(b, 'temples', 'on')), { temples: true, satellite: true });
});
