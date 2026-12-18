// node scripts/build-journey-metrics.mjs [--cache DIR] → data/journey-metrics.json (F2).
//
// For every journey drawn on the real map (not the Book of Mormon schematic ones), per leg between two
// stops with coordinates: the distance along the drawn route (js/core/journey.js journeySegments, the
// same smoothed line the map shows), the straight great-circle distance, and the climb and descent
// sampled from an open DEM; per journey a compact elevation profile (≤ PROFILE_MAX points).
//
// DEM: AWS Terrain Tiles (terrarium PNG, s3://elevation-tiles-prod, Mapzen; SRTM, GMTED, ETOPO1 and
// others; see README). Fetched here, offline, once — the site itself never calls it: the UI reads only
// the JSON written here. Tiles are cached in --cache (default: $TMPDIR/scripture-atlas-terrarium).
//
// A leg the map draws dashed (a stop or place not securely known, or `legApproximate`) or with no
// waypoints at all is `straightLine: true`: its `km` is the straight distance between the two stops
// (the card says "직선 거리 기준"). Other legs give `km` along the drawn route. Sea spans count as 0 m.
// Climb: the drawn route is an approximate depiction, so the DEM series is smoothed over ±5 km before
// ascent/descent are summed with a 50 m hysteresis (an estimate of the relief, not a survey). Only land parts
// travelled on the ground count (foot, handcart, horse, wagon, stagecoach or an unknown vehicle; Task 61): a
// train, car, plane or water part adds its distance but no climb.
// Open legs (a last stop sailing off to an unknown end) have no next stop and are left out.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { DATA_FILES } from '../js/core/load.js';
import { journeySegments, resolveSharedLegs } from '../js/core/journey.js';
import { countsClimb } from '../js/core/vehicles.js';
import { METRICS_FILE } from '../js/core/metrics.js';
import { haversineKm, polylineKm, resample, climbWhere, smooth, downsampleProfile, terrariumMetres, groundMetres, tileXY } from './lib/metrics-build.mjs';
import { decodePng } from './lib/png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const cacheDir = args.includes('--cache') ? args[args.indexOf('--cache') + 1] : join(tmpdir(), 'scripture-atlas-terrarium');

export const ZOOM = 10; // ~150 m per pixel at the latitudes of the journeys
export const STEP_KM = 0.25; // sampling step along a leg
export const SMOOTH_RADIUS = 20; // samples each side (±5 km) averaged before climb()
export const CLIMB_THRESHOLD_M = 50; // hysteresis for ascent/descent
export const PROFILE_MAX = 64;
const TILE_URL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

const load = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

// ---- DEM tiles: disk cache + small in-memory LRU of decoded tiles ----
mkdirSync(cacheDir, { recursive: true });
const decoded = new Map();
let fetched = 0;
async function tile(z, x, y) {
  const key = `${z}/${x}/${y}`;
  if (decoded.has(key)) { const t = decoded.get(key); decoded.delete(key); decoded.set(key, t); return t; }
  const file = join(cacheDir, `${z}-${x}-${y}.png`);
  let buf;
  if (existsSync(file)) buf = readFileSync(file);
  else {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(TILE_URL(z, x, y));
        if (!res.ok) throw new Error(`${res.status} ${TILE_URL(z, x, y)}`);
        buf = Buffer.from(await res.arrayBuffer());
        break;
      } catch (e) {
        if (attempt >= 4) throw e;
        await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
    writeFileSync(file, buf);
    fetched++;
  }
  const png = decodePng(buf);
  const m = new Float32Array(png.width * png.height);
  for (let i = 0; i < m.length; i++) m[i] = terrariumMetres(png.data[i * png.channels], png.data[i * png.channels + 1], png.data[i * png.channels + 2]);
  const t = { w: png.width, h: png.height, m };
  decoded.set(key, t);
  if (decoded.size > 400) decoded.delete(decoded.keys().next().value);
  return t;
}

/** Elevation (m) at [lng, lat]: bilinear inside the tile (edge pixels clamp). */
async function elevationAt(coord) {
  const { x, y } = tileXY(coord, ZOOM);
  const n = 2 ** ZOOM;
  const tx = Math.min(n - 1, Math.floor(x)), ty = Math.min(n - 1, Math.max(0, Math.floor(y)));
  const t = await tile(ZOOM, tx, ty);
  const px = Math.min(t.w - 1, Math.max(0, (x - tx) * t.w - 0.5));
  const py = Math.min(t.h - 1, Math.max(0, (y - ty) * t.h - 0.5));
  const x0 = Math.floor(px), y0 = Math.floor(py);
  const x1 = Math.min(t.w - 1, x0 + 1), y1 = Math.min(t.h - 1, y0 + 1);
  const fx = px - x0, fy = py - y0;
  const v = (xx, yy) => t.m[yy * t.w + xx];
  return (v(x0, y0) * (1 - fx) + v(x1, y0) * fx) * (1 - fy) + (v(x0, y1) * (1 - fx) + v(x1, y1) * fx) * fy;
}

/**
 * Dense elevation samples of one leg's parts: [{km, m, climbs}] from the leg start. Sea spans and sea floor are
 * 0 m; `climbs`: the sample's part counts toward the climb (core/vehicles.js countsClimb).
 */
async function legSamples(parts) {
  const out = [];
  let offset = 0;
  for (const p of parts) {
    const pts = resample(p.coords, STEP_KM);
    for (const [k, s] of pts.entries()) {
      if (out.length && k === 0) continue; // the joint is the previous part's last point
      out.push({ km: offset + s.km, m: p.mode === 'sea' ? 0 : groundMetres(await elevationAt(s.coord)), climbs: countsClimb(p.mode, p.vehicle) });
    }
    offset += polylineKm(p.coords);
  }
  return out;
}

const round1 = (v) => Math.round(v * 10) / 10;
const roundTo = (v, step) => Math.round(v / step) * step;

async function main() {
  const places = DATA_FILES.places.flatMap(load);
  const journeys = resolveSharedLegs(DATA_FILES.journeys.flatMap(load));
  const placeById = new Map(places.map(p => [p.id, p]));
  const out = {};
  let skippedSchematic = 0, skippedNoLegs = 0;
  for (const j of journeys) {
    if (j.view === 'schematic') { skippedSchematic++; continue; }
    const segs = journeySegments(j, placeById).filter(s => !s.open);
    const byLeg = new Map();
    for (const s of segs) { if (!byLeg.has(s.index)) byLeg.set(s.index, []); byLeg.get(s.index).push(s); }
    if (!byLeg.size) { skippedNoLegs++; continue; }
    const legs = [];
    const profile = [];
    let atKm = 0;
    for (const [index, parts] of [...byLeg.entries()].sort((a, b) => a[0] - b[0])) {
      parts.sort((a, b) => a.part - b.part);
      const first = parts[0];
      const pathKm = parts.reduce((s, p) => s + polylineKm(p.coords), 0);
      const straightKm = haversineKm(first.from.coord, first.to.coord);
      const noVia = !(Array.isArray(j.stops[index].via) && j.stops[index].via.length);
      const straightLine = first.dashed || noVia;
      const raw = await legSamples(parts);
      const sm = smooth(raw.map(s => s.m), SMOOTH_RADIUS);
      const samples = raw.map((s, i) => ({ km: s.km, m: sm[i] }));
      const { ascent, descent } = climbWhere(sm, raw.map(s => s.climbs), CLIMB_THRESHOLD_M);
      for (const s of samples) {
        if (profile.length && s.km === 0) continue; // the stop is the previous leg's last sample
        profile.push({ km: atKm + s.km, m: s.m });
      }
      const modes = [...new Set(parts.map(p => p.mode))];
      const vehicles = [...new Set(parts.map(p => p.vehicle))].filter(v => v !== 'unknown');
      const leg = {
        from: index, to: first.toIndex,
        km: round1(straightLine ? straightKm : pathKm),
        pathKm: round1(pathKm),
        atKm: round1(atKm),
        ascent: roundTo(ascent, 10), descent: roundTo(descent, 10),
        modes,
      };
      if (vehicles.length) leg.vehicles = vehicles;
      if (straightLine) leg.straightLine = true;
      legs.push(leg);
      atKm += pathKm;
    }
    const ms = profile.map(p => p.m);
    out[j.id] = {
      totalKm: round1(legs.reduce((s, l) => s + l.km, 0)),
      pathKm: round1(atKm),
      ascent: legs.reduce((s, l) => s + l.ascent, 0),
      descent: legs.reduce((s, l) => s + l.descent, 0),
      minM: Math.round(ms.reduce((a, b) => Math.min(a, b), Infinity)), maxM: Math.round(ms.reduce((a, b) => Math.max(a, b), -Infinity)),
      straightLineLegs: legs.filter(l => l.straightLine).length,
      legs,
      // [km along the drawn route, metres], evenly spaced, ≤ PROFILE_MAX points
      profile: downsampleProfile(profile, PROFILE_MAX).map(p => [round1(p.km), Math.round(p.m)]),
    };
    process.stderr.write(`${j.id}: ${out[j.id].totalKm} km, ${legs.length} legs, ↑${out[j.id].ascent} ↓${out[j.id].descent}\n`);
  }
  const doc = {
    about: 'Journey distance and elevation (F2), written by scripts/build-journey-metrics.mjs; do not edit by hand. km: straightLine legs = straight great-circle distance between the stops ("직선 거리 기준"), others = along the drawn route. profile: [km along the drawn route, m]. Sea spans count as 0 m. ascent/descent: only land parts travelled on the ground (foot, handcart, horse, wagon, stagecoach or vehicle unknown); train, car, plane and water parts add distance, not climb.',
    dem: { name: 'AWS Terrain Tiles (terrarium)', url: 'https://registry.opendata.aws/terrain-tiles/', attribution: 'Terrain Tiles: Mapzen / Amazon Web Services; data: SRTM (NASA), GMTED2010 (USGS), ETOPO1 (NOAA) and others', zoom: ZOOM, stepKm: STEP_KM, smoothRadiusSamples: SMOOTH_RADIUS, climbThresholdM: CLIMB_THRESHOLD_M },
    journeys: out,
  };
  writeFileSync(join(root, METRICS_FILE), JSON.stringify(doc, null, 0).replace(/,"(\w[\w-]*)":\{"totalKm"/g, ',\n"$1":{"totalKm"') + '\n');
  console.log(`${METRICS_FILE}: ${Object.keys(out).length} journeys (skipped ${skippedSchematic} schematic, ${skippedNoLegs} with no mapped leg); ${fetched} tiles fetched`);
}

main().catch((e) => { console.error(e); process.exit(1); });
