// Task 61: how a leg was travelled (js/core/vehicles.js) and the recorded vehicles in the journey data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { VEHICLES, VEHICLE_KO, vehicleFits, runVehicles, vehicleError, runHowKo, trackOf, travellerOf, vehicleRows, countsClimb, GLYPHS, glyphSvgParts } from '../js/core/vehicles.js';
import { legModeRuns } from '../js/core/journey.js';
import { loadAllFromDisk } from './helpers.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

test('vehicles: the brief\'s values, a Korean name for each known one, and the mode each fits', () => {
  assert.deepEqual(VEHICLES, ['foot', 'handcart', 'horse', 'mount', 'wagon', 'stagecoach', 'sleigh', 'train', 'steamboat', 'ship', 'car', 'plane', 'unknown']);
  assert.equal(VEHICLE_KO.mount, '짐승을 타고');
  assert.equal(VEHICLE_KO.sleigh, '썰매');
  for (const v of VEHICLES) assert.equal(typeof VEHICLE_KO[v], 'string');
  assert.equal(VEHICLE_KO.train, '열차');
  assert.equal(VEHICLE_KO.unknown, '');
  for (const v of ['ship', 'steamboat']) for (const m of ['sea', 'river']) assert.ok(vehicleFits(v, m));
  for (const v of ['foot', 'handcart', 'horse', 'mount', 'wagon', 'stagecoach', 'sleigh', 'train', 'car']) {
    assert.ok(vehicleFits(v, 'land'));
    assert.ok(!vehicleFits(v, 'sea') && !vehicleFits(v, 'air'));
  }
  assert.ok(vehicleFits('plane', 'air') && !vehicleFits('plane', 'land'));
  for (const m of ['land', 'sea', 'river', 'air']) assert.ok(vehicleFits('unknown', m));
});

test('vehicles: one per mode run; errors name the problem', () => {
  assert.deepEqual(runVehicles({ vehicle: 'ship' }, ['sea', 'river']), ['ship', 'ship']);
  assert.deepEqual(runVehicles({}, ['land']), ['unknown']);
  assert.deepEqual(runVehicles({ vehicle: ['foot', 'ship'] }, ['land', 'sea']), ['foot', 'ship']);
  assert.equal(vehicleError({}, ['land']), null);
  assert.equal(vehicleError({ vehicle: 'ship' }, ['sea', 'river']), null);
  assert.equal(vehicleError({ vehicle: 'ship' }, ['sea', 'land']), 'ship on a land span');
});

test('vehicles: words, marks and travellers — footprints only for a recorded walk or handcart', () => {
  assert.equal(runHowKo('unknown', 'land'), '육로로');
  assert.equal(runHowKo('foot', 'land'), '걸어서');
  assert.equal(runHowKo('unknown', 'river', { mixed: true }), '배로');
  assert.equal(runHowKo('steamboat', 'river'), '증기선으로');
  assert.deepEqual(VEHICLES.map(trackOf), ['foot', 'foot', 'hoof', 'hoof', 'rut', 'rut', 'rut', '', '', '', '', '', '']);
  assert.equal(runHowKo('mount', 'land'), '짐승을 타고');
  assert.equal(runHowKo('sleigh', 'land'), '썰매로');
  assert.equal(travellerOf('unknown', 'land'), 'dot');
  assert.equal(travellerOf(undefined, 'land'), 'dot');
  assert.equal(travellerOf('train', 'land'), 'train');
  assert.equal(travellerOf('car', 'land'), 'car');
  assert.equal(travellerOf('plane', 'air'), 'plane');
  assert.equal(travellerOf('steamboat', 'river'), 'boat');
  assert.equal(travellerOf('unknown', 'sea'), 'ship');
  assert.equal(travellerOf('foot', 'land'), null);
  assert.equal(travellerOf('mount', 'land'), 'rider');
  assert.equal(travellerOf('horse', 'land'), 'rider');
  assert.deepEqual(vehicleRows(['horse', 'mount']), [{ mark: 'rider', label: '말·짐승을 타고' }]);
  assert.ok(GLYPHS.rider.d.length && GLYPHS.rider.fill.length);
  assert.deepEqual(vehicleRows(['unknown', 'handcart', 'train', 'steamboat', 'foot', 'plane', 'handcart']), [
    { mark: 'foot', label: '도보·손수레' }, { mark: 'ship', label: '증기선' },
  ]);
  assert.deepEqual(vehicleRows(['unknown']), []);
  assert.deepEqual(vehicleRows(['mount', 'sleigh', 'wagon']), [{ mark: 'rider', label: '짐승을 타고' }, { mark: 'rut', label: '우마차·썰매' }]);
});

test('vehicles: climb counts only ground travel on land (F2 metrics)', () => {
  for (const v of ['foot', 'handcart', 'horse', 'mount', 'wagon', 'stagecoach', 'sleigh', 'unknown', undefined]) assert.ok(countsClimb('land', v), String(v));
  for (const v of ['train', 'car']) assert.ok(!countsClimb('land', v), v);
  assert.ok(!countsClimb('sea', 'ship') && !countsClimb('river', 'unknown') && !countsClimb('air', 'plane'));
});

test('vehicles: engraved glyphs are ink and paper only (track marks take the journey colour, as footprints do)', () => {
  for (const key of Object.keys(GLYPHS)) {
    const colours = new Set(glyphSvgParts(key, '#B3261E', '#1B1E23').flatMap(p => [p.attrs.fill, p.attrs.stroke]).filter(c => c && c !== 'none'));
    const allowed = ['hoof', 'rut', 'foot'].includes(key) ? ['#fff', '#B3261E'] : ['#fff', '#1B1E23'];
    assert.deepEqual([...colours].filter(c => !allowed.includes(c)), [], key);
  }
});

// Words in a stop's note, legNote or legQuote that name how people travelled. A leg whose text names one must
// say which vehicle that was (`vehicle`, or "unknown" when the text mixes several in one drawn leg or names
// only how the stop was reached). 운하 (a canal), 행군 and 진군 (an army marching: on foot, as the Mormon Battalion's) too.
const VEHICLE_WORDS = /증기선|열차|기차|철로|역마차|승합 ?마차|우마차|짐마차|소달구지|손수레|수레|마차(?! 길)|썰매|기병|짐승을 준비|말을 타|버스|승합차|자동차|비행기|카누|나룻배|뗏목|거룻배|운하|여객선|(?:^|[^가-힣])배(?:로|를|에|가|편)|[가-힣]호로 |출항|항해|승선|걸어서|걸음|행군|진군/;

test('every leg whose note names a vehicle records one (Task 61; "unknown" when it cannot be told)', () => {
  const ds = loadAllFromDisk(root);
  const missing = [];
  for (const j of ds.journeys) {
    j.stops.forEach((s, i) => {
      const last = i === j.stops.length - 1;
      if (last && !(Array.isArray(s.via) && s.via.length)) return; // no leg leaves the last stop
      const text = [s.note, s.legNote, s.legQuote].filter(Boolean).join(' · ');
      const m = text.match(VEHICLE_WORDS);
      if (m && s.vehicle === undefined) missing.push(`${j.id}#${i} ${s.placeId}: “${m[0]}” in ${text}`);
    });
  }
  assert.deepEqual(missing, []);
});

test('recorded vehicles fit their legs (the dataset; every run checked)', () => {
  const ds = loadAllFromDisk(root);
  const counts = {};
  for (const j of ds.journeys) {
    j.stops.forEach((s, i) => {
      if (s.vehicle === undefined) return;
      const open = i === j.stops.length - 1;
      assert.equal(vehicleError(s, legModeRuns(s, { open })), null, `${j.id}#${i}`);
      for (const v of new Set([].concat(s.vehicle))) counts[v] = (counts[v] || 0) + 1;
    });
  }
  // the owner's examples are there: trains, a handcart company, Paul's horsemen to Caesarea, Jacob's wagons
  for (const v of ['train', 'handcart', 'mount', 'wagon', 'steamboat', 'stagecoach', 'plane', 'foot', 'sleigh']) assert.ok(counts[v] > 0, v);
});

test('the owner\'s rulings hold in the data (fix round 1)', () => {
  const ds = loadAllFromDisk(root);
  const stop = (id, i) => ds.journeys.find(j => j.id === id).stops[i];
  // 행 23: the Korean text says 짐승 and 기병, never 말
  assert.deepEqual([stop('paul-to-rome', 0).vehicle, stop('paul-to-rome', 1).vehicle], ['mount', 'mount']);
  // a march (행군하여, 진군하여) is on foot, on the Book of Mormon plate as for the Mormon Battalion
  for (const [id, i] of [['bom-moroni-campaign', 0], ['bom-helaman-2000', 0], ['bom-helaman-2000', 1], ['bom-helaman-2000', 2], ['bom-amalickiah-march', 2], ['bom-moroni-gideon-march', 1]]) assert.equal(stop(id, i).vehicle, 'foot', `${id}#${i}`);
  // a handcart company met by rescue wagons still pulls its handcarts
  for (const i of [0, 1, 2, 3, 4, 5]) assert.equal(stop('dc-handcart-1856', i).vehicle, 'handcart', `handcart #${i}`);
  // the Smith family's move: Lucy's wagon (「성도들」 1권 1장), shared with js-life by legOf
  assert.equal(stop('pgp-smith-family-move', 2).vehicle, 'wagon');
  assert.equal(stop('js-life', 2).vehicle, 'wagon');
  assert.equal(stop('js-life', 5).vehicle, 'sleigh');
  // horse stays only where the text says 말: the Liberty escape and the ride to Carthage (「성도들」 1권 33장
  // 「말 두 마리를 나눠 타고」, 44장 「말에 올라탄 후」; Task 64)
  const horses = ds.journeys.flatMap(j => j.stops.map((s, i) => [`${j.id}#${i}`, s]))
    .filter(([, s]) => [].concat(s.vehicle).includes('horse')).map(([k]) => k).sort();
  assert.deepEqual(horses, ['dc-liberty-escape-1839#1', 'js-life#8', 'js-life#9']);
});
