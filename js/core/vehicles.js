// How a journey leg was travelled (Task 61): the `vehicle` a stop records for the leg it starts, next to its
// `mode`. Pure (no DOM): the names, the Korean words, which mode each vehicle needs, the mark the player
// leaves along the leg and the small engraved glyphs shared by the map icons (canvas) and the legend (SVG).
//
// `vehicle` is one of VEHICLES, or an array with one per mode run of the leg (core/journey.js legModeRuns),
// e.g. ["wagon", "steamboat", "stagecoach"] for 마차 → 증기선 → 역마차. Only what the leg's note, its
// sources or a cited verse records is set; anything else stays unset (= "unknown").

// mount (fix round 1): a ridden beast the text does not name as a horse (행 23:24 「짐승을 준비하여 … 태워」);
// horse only where the text says 말. sleigh: 썰매 (js-life, 1831).
export const VEHICLES = ['foot', 'handcart', 'horse', 'mount', 'wagon', 'stagecoach', 'sleigh', 'train', 'steamboat', 'ship', 'car', 'plane', 'unknown'];

/** The Korean name shown in the stop list and the legend ('' for unknown). */
export const VEHICLE_KO = {
  foot: '도보', handcart: '손수레', horse: '말', mount: '짐승을 타고', wagon: '우마차', stagecoach: '역마차', sleigh: '썰매',
  train: '열차', steamboat: '증기선', ship: '배', car: '자동차', plane: '비행기', unknown: '',
};

// the mode a vehicle travels in: land, water (sea or river) or air; unknown fits any
const WATER = ['steamboat', 'ship'];
const AIR = ['plane'];

/** True when `vehicle` can travel a span of `mode` (land | sea | river | air). */
export function vehicleFits(vehicle, mode) {
  if (vehicle === 'unknown') return true;
  if (mode === 'sea' || mode === 'river') return WATER.includes(vehicle);
  if (mode === 'air') return AIR.includes(vehicle);
  return !WATER.includes(vehicle) && !AIR.includes(vehicle);
}

/**
 * One vehicle per mode run (`runs` = legModeRuns of the stop): a single value applies to every run; an
 * array must have one entry per run. Anything else (missing, malformed) gives 'unknown' runs.
 */
export function runVehicles(stop, runs) {
  const v = stop && stop.vehicle;
  if (typeof v === 'string' && VEHICLES.includes(v)) return runs.map(() => v);
  if (Array.isArray(v) && v.length === runs.length && v.every(x => VEHICLES.includes(x))) return v.slice();
  return runs.map(() => 'unknown');
}

/** Why a stop's `vehicle` is invalid for its mode runs, or null when it is fine (or unset). */
export function vehicleError(stop, runs) {
  const v = stop.vehicle;
  if (v === undefined) return null;
  const list = Array.isArray(v) ? v : [v];
  if (!list.length || !list.every(x => VEHICLES.includes(x))) return 'unknown value';
  if (Array.isArray(v) && v.length !== runs.length) return `${v.length} values for ${runs.length} mode runs`;
  if (Array.isArray(v) && v.length < 2) return 'a single value is written as a string';
  const per = Array.isArray(v) ? v : runs.map(() => v);
  const bad = per.findIndex((x, k) => !vehicleFits(x, runs[k]));
  return bad >= 0 ? `${per[bad]} on a ${runs[bad]} span` : null;
}

/**
 * Whether a part of a leg counts toward the journey's climb (F2 metrics, Task 61): only land travelled by
 * foot, handcart, horse, wagon or stagecoach, or by an unknown vehicle. A train, car or plane, and any water
 * or air part, adds its distance but no ascent or descent.
 */
export function countsClimb(mode, vehicle) {
  return mode === 'land' && ['foot', 'handcart', 'horse', 'mount', 'wagon', 'stagecoach', 'sleigh', 'unknown'].includes(vehicle || 'unknown');
}

// how a run reads in a sentence ("…에서 열차로 이동"); an unknown land run is only "육로로", never "걸어서"
const HOW = {
  foot: '걸어서', handcart: '손수레를 끌고', horse: '말을 타고', mount: '짐승을 타고', wagon: '우마차로', stagecoach: '역마차로', sleigh: '썰매로',
  train: '열차로', steamboat: '증기선으로', ship: '배로', car: '자동차로', plane: '비행기로',
};
const HOW_MODE = { land: '육로로', sea: '배로', river: '강으로', air: '비행기로' };

/** The words for one run: its vehicle's when known, else its mode's ('강으로' reads '배로' in a mixed leg). */
export function runHowKo(vehicle, mode, { mixed = false } = {}) {
  if (vehicle && vehicle !== 'unknown') return HOW[vehicle];
  return mixed && mode === 'river' ? '배로' : HOW_MODE[mode] || HOW_MODE.land;
}

/**
 * The mark the player leaves for a part of a leg: 'foot' (footprints: foot, handcart), 'hoof' (horse, mount),
 * 'rut' (wheel or runner ruts: wagon, stagecoach, sleigh), or none ('') — a train, car, plane or ship is only the
 * traveller, and an unknown land part only the progress line.
 */
export function trackOf(vehicle) {
  if (vehicle === 'foot' || vehicle === 'handcart') return 'foot';
  if (vehicle === 'horse' || vehicle === 'mount') return 'hoof';
  if (vehicle === 'wagon' || vehicle === 'stagecoach' || vehicle === 'sleigh') return 'rut';
  return '';
}

/**
 * The traveller drawn at the head of a moving part: 'ship' / 'boat' on water (whatever the vessel: a
 * steamboat is drawn as the ship), 'train', 'car', 'plane', 'rider' (horse, mount: drawn with the hoof prints
 * left behind), or 'dot' (a neutral ink dot) for a land part
 * whose vehicle is unknown. Walkers and wagons have their track only (null).
 */
export function travellerOf(vehicle, mode) {
  if (mode === 'sea') return 'ship';
  if (mode === 'river') return 'boat';
  if (mode === 'air' || vehicle === 'plane') return 'plane';
  if (vehicle === 'train' || vehicle === 'car') return vehicle;
  if (vehicle === 'horse' || vehicle === 'mount') return 'rider';
  if (!vehicle || vehicle === 'unknown') return 'dot';
  return null;
}

/**
 * Legend rows for the vehicles present (`vehicles`: values in any order, repeats and 'unknown' ignored),
 * one per mark (horse and mount show the rider): walkers and handcarts share the footprints, wagons and stagecoaches the ruts, ships and
 * steamboats the ship. Trains and planes are named by their own line style (routeKey), not here.
 * [{mark, label}] in a fixed order.
 */
export function vehicleRows(vehicles) {
  const has = new Set(vehicles);
  const rows = [
    ['foot', ['foot', 'handcart']],
    ['rider', ['horse', 'mount']],
    ['rut', ['wagon', 'stagecoach', 'sleigh']],
    ['ship', ['ship', 'steamboat']],
    ['car', ['car']],
  ];
  return rows.map(([mark, vs]) => ({ mark, label: vs.filter(v => has.has(v)).map(v => VEHICLE_KO[v]).join('·') }))
    .filter(r => r.label);
}

/*
 * Engraved glyphs: ink hairlines on a paper halo, no fills beyond ink and paper (the d1 plate style). Track
 * marks are drawn toes/front up (north) and rotate with the leg; travellers are side views facing east
 * (mirror for westward travel). Each: {w, h, d: [path…], fill: [path…] (ink-filled), stroke width}.
 */
// glyphs whose closed outlines are paper-filled over the halo
const BODY = new Set(['train', 'car', 'plane', 'rider']);

export const GLYPHS = {
  // a horseshoe print, toe up, open at the heel
  hoof: { w: 10, h: 13, d: ['M2.6 11.6 Q1.6 2 5 2 Q8.4 2 7.4 11.6'], fill: [], sw: 1.7 },
  // two thin parallel ruts along the way
  rut: { w: 10, h: 14, d: ['M3 1.5 V12.5', 'M7 1.5 V12.5'], fill: [], sw: 1.1 },
  // a small locomotive: cab, boiler, stack, three wheels, pilot
  train: {
    w: 26, h: 16, sw: 1.2,
    d: ['M3 3 H9 V11 H3 Z', 'M9 5.5 H20 V11 H9 Z', 'M16 5.5 V2.2 H18.6 V5.5', 'M20 11 L23.2 13.4', 'M2 3 H10'],
    fill: ['M6.2 13.2 m-1.9 0 a1.9 1.9 0 1 0 3.8 0 a1.9 1.9 0 1 0 -3.8 0', 'M12 13.2 m-1.9 0 a1.9 1.9 0 1 0 3.8 0 a1.9 1.9 0 1 0 -3.8 0', 'M17.4 13.2 m-1.9 0 a1.9 1.9 0 1 0 3.8 0 a1.9 1.9 0 1 0 -3.8 0'],
  },
  car: {
    w: 24, h: 14, sw: 1.2,
    d: ['M2.5 10 V7.2 L6 6.6 L8.6 3.2 H15 L18 6.6 L21.5 7.4 V10 Z', 'M9.2 6.6 H17'],
    fill: ['M6.6 10.6 m-1.9 0 a1.9 1.9 0 1 0 3.8 0 a1.9 1.9 0 1 0 -3.8 0', 'M17 10.6 m-1.9 0 a1.9 1.9 0 1 0 3.8 0 a1.9 1.9 0 1 0 -3.8 0'],
  },
  plane: {
    w: 26, h: 14, sw: 1.2,
    d: ['M2.5 7 Q2.5 5.6 4.5 5.6 H19.5 Q23.4 6 24 7.2 Q23 8.6 19.5 8.6 H4.5 Q2.5 8.6 2.5 7 Z', 'M10.5 7.4 L14.2 12.4 H16.2 L14.8 7.4', 'M3.6 5.7 L2.6 1.6 H4.6 L7.6 5.6'],
    fill: [],
  },
  // a rider seated on a four-legged beast (mount, horse): ink hairlines, no mane, ears and tail only
  rider: {
    w: 26, h: 19, sw: 1.2,
    d: ['M6 9 Q6 7.4 8 7.4 H18 Q20 7.4 20 9 V11.6 Q20 12.6 18.6 12.6 H8 Q6 12.6 6 11.6 Z',
      'M19.6 8.2 L22.4 5.8 L24.8 7 L24.4 9 L22.2 9.2 L19.8 11',
      'M22.2 5.8 L22.4 4.2', 'M6 8.4 Q3.6 9.4 4 13',
      'M8 12.6 V17.6', 'M10.6 12.6 V17.6', 'M16 12.6 V17.6', 'M18.4 12.6 V17.6',
      'M12.4 7.4 L12.8 4.4', 'M12.8 4.8 L16.4 6.4', 'M12.6 7.4 L14.6 10.4'],
    fill: ['M12.9 2.6 m-1.7 0 a1.7 1.7 0 1 0 3.4 0 a1.7 1.7 0 1 0 -3.4 0'],
  },
  // the traveller of an unknown land part: a neutral ink dot
  dot: { w: 10, h: 10, d: [], fill: ['M5 5 m-3 0 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0'], sw: 1 },
  // the footprint (sandal sole, toes up), as the map's foot icon draws it
  foot: { w: 10, h: 16, d: [], fill: ['M5.6 1.5 C8.6 1.5 8.6 8 7.2 10.5 C6.6 12 7.2 14.8 5 14.8 C2.8 14.8 3 12 2.9 10 C2.4 6.5 2.6 1.5 5.6 1.5 Z'], sw: 1 },
};

/**
 * SVG children for a glyph: [{tag, attrs}], halo first. `color` inks the track marks (they take the
 * journey's colour, as the footprints do); travellers are always ink.
 */
export function glyphSvgParts(key, color, ink) {
  const g = GLYPHS[key];
  const halo = { fill: 'none', stroke: '#fff', 'stroke-width': g.sw + 2.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
  const c = key === 'hoof' || key === 'rut' || key === 'foot' ? color : ink;
  return [
    ...[...g.d, ...g.fill].map(d => ({ tag: 'path', attrs: { d, ...halo } })),
    ...g.d.map(d => ({ tag: 'path', attrs: { d, fill: BODY.has(key) ? '#fff' : 'none', stroke: c, 'stroke-width': g.sw, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' } })),
    ...g.fill.map(d => ({ tag: 'path', attrs: { d, fill: c } })),
  ];
}

/** Draws a glyph on a 2D canvas context (w×h) with its halo; `face` 'L' mirrors a side view. */
export function drawGlyphCanvas(g2, key, color, ink, face = 'R') {
  const g = GLYPHS[key];
  g2.save();
  if (face === 'L') { g2.translate(g.w, 0); g2.scale(-1, 1); }
  g2.lineJoin = 'round'; g2.lineCap = 'round';
  const ds = g.d.map(d => new Path2D(d)), fs = g.fill.map(d => new Path2D(d));
  g2.strokeStyle = '#fff'; g2.lineWidth = g.sw + 2.4;
  for (const p of [...ds, ...fs]) g2.stroke(p);
  const c = key === 'hoof' || key === 'rut' || key === 'foot' ? color : ink;
  const body = BODY.has(key);
  for (const p of ds) {
    if (body) { g2.fillStyle = '#fff'; g2.fill(p); }
    g2.strokeStyle = c; g2.lineWidth = g.sw; g2.stroke(p);
  }
  g2.fillStyle = c;
  for (const p of fs) g2.fill(p);
  g2.restore();
}
