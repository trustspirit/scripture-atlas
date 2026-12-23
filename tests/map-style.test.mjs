// js/map/style.js: what the base map must not draw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseStyle } from '../js/map/style.js';

const layers = baseStyle().layers;
const at = (id) => layers.findIndex(l => l.id === id);

test('the coast is drawn under the water: the seams where the tiles cut the sea into pieces do not show', () => {
  // a seam has water on both sides and is covered; a coast keeps its half on the land
  assert.ok(at('coast') > at('hillshade') && at('coast') < at('water'), layers.map(l => l.id).join(' '));
});

test('the engraved water lines follow the sea, not every reservoir', () => {
  const rings = layers.filter(l => l.id.startsWith('water-line-'));
  assert.equal(rings.length, 2);
  for (const l of rings) assert.deepEqual(l.filter, ['==', ['get', 'class'], 'ocean']);
});
