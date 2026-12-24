import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumeHash, resumeIn } from '../js/core/resume.js';
import { LAYER_DEFAULTS } from '../js/core/prefs.js';

const ERAS = ['ot', 'nt', 'bom', 'church'];
const state = (more = {}) => ({
  surface: 'map', selectedJourneyId: null, selectedPersonId: null, selectedPlaceId: null, selectedTempleId: null, player: false, step: 0, personStep: 0,
  collections: new Set(ERAS), yearRange: null, personFilters: null, satellite: false, dwellByText: false, eraChoice: 'auto', ...LAYER_DEFAULTS, ...more,
});
const camera = { lng: 35.234567, lat: 31.777777, zoom: 7.123 };

test('resumeHash: the plain map as it was found needs no words', () => {
  assert.equal(resumeHash(state(), null, ERAS), '');
});

test('resumeHash: the camera of a map with nothing open; what is open has its link, which frames it', () => {
  assert.equal(resumeHash(state(), camera, ERAS), '#at=35.2346,31.7778,7.12');
  assert.equal(resumeHash(state({ selectedPlaceId: 'jerusalem' }), camera, ERAS), '#place=jerusalem');
  assert.equal(resumeHash(state({ selectedJourneyId: 'paul', player: true, step: 2 }), camera, ERAS), '#journey=paul&stop=3');
  assert.equal(resumeHash(state({ surface: 'schematic' }), camera, ERAS), '#view=schematic');
});

test('resumeHash: the eras, the years and the switches the reader set go with either', () => {
  assert.equal(resumeHash(state({ collections: new Set(['ot', 'bom']) }), camera, ERAS), '#at=35.2346,31.7778,7.12&collections=ot,bom');
  assert.equal(resumeHash(state({ yearRange: [-Infinity, -600], selectedPlaceId: 'x' }), null, ERAS), '#place=x&years=,-600');
  assert.equal(resumeHash(state({ yearRange: [30, 100] }), null, ERAS), '#years=30,100');
  assert.equal(resumeHash(state({ satellite: true, eras: false }), null, ERAS), '#layers=satellite,temples');
  assert.equal(resumeHash(state({ eras: false, temples: false }), null, ERAS), '#layers=none');
  assert.equal(resumeHash(state({ eraChoice: 'roman-provinces' }), null, ERAS), '#era=roman-provinces');
});

test('resumeHash: with a person open, the eras and years that were set aside for them', () => {
  const s = state({ selectedPersonId: 'nephi', personFilters: { collections: ['bom'], yearRange: [-600, Infinity] } });
  assert.equal(resumeHash(s, null, ERAS), '#person=nephi&collections=bom&years=-600,');
});

test('resumeIn reads what resumeHash wrote', () => {
  const s = state({ yearRange: [-Infinity, -600], satellite: true, temples: false, eraChoice: 'iron-age' });
  assert.deepEqual(resumeIn(resumeHash(s, camera, ERAS)), {
    camera: { center: [35.2346, 31.7778], zoom: 7.12 },
    state: { yearRange: [-Infinity, -600], satellite: true, eras: true, temples: false, dwellByText: false, eraChoice: 'iron-age' },
  });
  assert.deepEqual(resumeIn('#layers=none').state, { satellite: false, eras: false, temples: false, dwellByText: false });
});

test('resumeIn: other links and malformed values change nothing', () => {
  const nothing = { camera: null, state: {} };
  for (const hash of ['', '#place=jerusalem', '#at=', '#at=1,2', '#at=x,2,3', '#at=200,2,3', '#at=1,99,3', '#at=1,2,99', '#years=,', '#years=1', '#years=a,b', '#years=5,1', '#layers=', '#layers=other', '#era=<x>', '#person=%E0%A4%A']) {
    assert.deepEqual(resumeIn(hash), nothing, hash);
  }
});
