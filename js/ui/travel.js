// Travel along journey legs during playback, by the leg's recorded vehicle (Task 61, js/core/vehicles.js):
// footprints only where a walk (or a handcart) is recorded, hoof prints and a rider glyph for a rider, wheel ruts for a wagon or
// stagecoach; a ship (sea) or boat (river) on water; a small train, car, plane or rider at the head of the line; and
// where the vehicle is unknown only the progress line and a neutral ink dot.
// Geometry comes from js/core/path.js; everything drawn is a GL layer (map.js setJourneyTravel /
// setJourneyProgress). One requestAnimationFrame loop at a time; cancel() stops it for good.
import { pathLength, pointAlong, footprintsAlong, pathUpTo, shipRestT } from '../core/path.js';
import { setJourneyProgress, setJourneyTravel } from '../map/facade.js';
import { segmentProps } from '../core/journey.js';
import { trackOf, travellerOf } from '../core/vehicles.js';

const PRINT_PX = 22; // footprint spacing on screen
const MAX_PRINTS = 160; // per part
const SHIP_REST_PX = 24; // distance from the stop where an arrived ship waits
const SHIP_LEAVE_PX = 46; // a ship leaving the last stop appears clear of its badge ring and label
const LAND_REST_PX = 36; // a train, car, plane or rider (drawn beside the line, not above it) waits clear of the ring
const LEG_MS_MIN = 1800;
const LEG_MS_MAX = 4000;

/** Animation time for one leg: ~2.5 s, a little longer for long legs, never above 4 s. */
export const legDuration = (km) => Math.min(LEG_MS_MAX, Math.round(LEG_MS_MIN + 700 * Math.sqrt(Math.max(0, km) / 100)));

const ease = (t) => 0.5 - Math.cos(Math.PI * t) / 2;

/** Km per screen pixel at `zoom` and latitude `lat` (512 px tiles). */
const kmPerPx = (zoom, lat) => (40075.016686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);

const lengthOf = new WeakMap();
const kmOf = (seg) => {
  if (!lengthOf.has(seg)) lengthOf.set(seg, pathLength(seg.coords));
  return lengthOf.get(seg);
};

// Footprints of a whole part at a given spacing, computed once and reused every frame: a print k
// sits at spacing/2 + k·spacing, so a partly walked part shows the first n of them.
const printCache = new WeakMap();
function printsOf(seg, zoom) {
  const mid = seg.coords[Math.floor(seg.coords.length / 2)];
  const spacing = Math.max(PRINT_PX * kmPerPx(zoom, mid[1]), kmOf(seg) / MAX_PRINTS, 0.05);
  const hit = printCache.get(seg);
  if (hit && hit.spacing === spacing) return hit;
  const entry = { spacing, prints: footprintsAlong(seg.coords, spacing) };
  printCache.set(seg, entry);
  return entry;
}

// A land traveller glyph at `t` along `seg`; all but the dot stop short of the stop.
function landTraveler(seg, t, kind, zoom) {
  const end = seg.coords[seg.open ? 0 : seg.coords.length - 1];
  const tt = kind === 'dot' ? t : shipRestT(t, kmOf(seg), (seg.open ? SHIP_LEAVE_PX : LAND_REST_PX) * kmPerPx(zoom, end[1]), {
    arriving: !seg.open && seg.part === seg.parts - 1,
    leaving: !!seg.open && seg.part === 0,
  });
  const p = pointAlong(seg.coords, tt);
  return { coord: p.coord, bearing: p.bearing, kind };
}

/**
 * (Exported for tests: pure, no map.) Reached route at `step`. `tOf(seg)` gives how far along each part arriving at `step` the
 * traveller is (0..1); earlier parts are complete. Returns the progress lines, footprints (with a
 * key that changes only when the prints change) and the traveller.
 */
export function frame(segs, step, tOf, zoom) {
  const lines = [];
  const foot = [];
  const key = [];
  let traveler = null;
  for (const seg of segs) {
    if (seg.toIndex > step) continue;
    const arriving = seg.toIndex === step;
    const t = arriving ? tOf(seg) : 1;
    if (t <= 0) continue;
    const coords = t >= 1 ? seg.coords : pathUpTo(seg.coords, t);
    if (coords.length >= 2) lines.push({ type: 'Feature', properties: segmentProps(seg), geometry: { type: 'LineString', coordinates: coords } });
    const track = seg.mode === 'land' ? trackOf(seg.vehicle) : '';
    // a rider keeps the hoof prints behind and also travels as a glyph
    const kind = track && track !== 'hoof' ? null : travellerOf(seg.vehicle, seg.mode);
    if (seg.mode === 'sea' || seg.mode === 'river') {
      if (arriving) {
        // A ship that has reached the stop waits just off the port so the numbered badge stays
        // readable; one that landed mid-leg (the walk continues) stays where it landed.
        // The open leg after the last stop starts off the port for the same reason.
        const end = seg.coords[seg.open ? 0 : seg.coords.length - 1];
        const tt = shipRestT(t, kmOf(seg), (seg.open ? SHIP_LEAVE_PX : SHIP_REST_PX) * kmPerPx(zoom, end[1]), {
          arriving: !seg.open && seg.part === seg.parts - 1,
          leaving: !!seg.open && seg.part === 0,
        });
        const p = pointAlong(seg.coords, tt);
        traveler = { coord: p.coord, bearing: p.bearing, kind };
      }
    } else if (track) {
      const { spacing, prints } = printsOf(seg, zoom);
      const d = t * kmOf(seg);
      const n = t >= 1 ? prints.length : d < spacing / 2 ? 0 : Math.min(prints.length, Math.floor((d - spacing / 2) / spacing) + 1);
      // ruts are one mark down the middle; feet and hooves alternate left and right
      for (let k = 0; k < n; k++) foot.push({ ...prints[k], side: track === 'rut' ? 'C' : prints[k].side, mark: track, cur: arriving, back: !!seg.back, pass: seg.pass || 0 });
      key.push(`${seg.index}.${seg.part}.${n}.${arriving ? 1 : 0}`);
      if (kind === 'rider' && arriving) traveler = landTraveler(seg, t, kind, zoom);
    } else if (arriving && (kind !== 'dot' || t < 1)) {
      // a train, car or plane waits just short of the stop, as a ship does; the dot only shows while moving
      traveler = landTraveler(seg, t, kind, zoom);
    }
  }
  return { progress: { type: 'FeatureCollection', features: lines }, foot, footKey: `${zoom}|${key.join(',')}`, traveler };
}

export function createTravel(map, { reducedMotion }) {
  let raf = 0;
  let live = null; // {segs, step} of the state shown, for re-spacing prints after zoom
  let lastFootKey = null;

  // Track marks are re-sent only when they change (not on every frame while a ship sails).
  function put(f) {
    setJourneyProgress(map, f.progress);
    const footChanged = f.footKey !== lastFootKey;
    lastFootKey = f.footKey;
    setJourneyTravel(map, footChanged ? f.foot : undefined, f.traveler);
  }

  function draw(segs, step, tOf) {
    put(frame(segs, step, tOf, map.getZoom()));
  }

  function cancel() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  map.on('zoomend', () => {
    if (!raf && live) { lastFootKey = null; draw(live.segs, live.step, () => 1); }
  });

  return {
    /** Final state at `step`, no animation. */
    show(segs, step) {
      cancel();
      live = { segs, step };
      lastFootKey = null;
      draw(segs, step, () => 1);
    },
    /**
     * Animates the legs arriving at `step` (the leg from step-1, then an open leg leaving the last
     * stop, in order). Returns the total duration in ms (0 when nothing moves).
     */
    animate(segs, step, { zoom } = {}) {
      cancel();
      live = { segs, step };
      lastFootKey = null;
      const parts = segs.filter(s => s.toIndex === step);
      if (!parts.length || reducedMotion()) { draw(segs, step, () => 1); return 0; }
      // Each leg gets one duration for its whole length, shared by its parts in proportion to length.
      const legKm = new Map();
      for (const s of parts) legKm.set(`${s.index}${s.open}`, (legKm.get(`${s.index}${s.open}`) || 0) + kmOf(s));
      const spans = parts.map(s => {
        const km = legKm.get(`${s.index}${s.open}`);
        return km > 0 ? legDuration(km) * (kmOf(s) / km) : legDuration(0) / s.parts;
      });
      const total = spans.reduce((a, b) => a + b, 0);
      const z = zoom ?? map.getZoom();
      const t0 = performance.now();
      const tick = (now) => {
        let left = now - t0;
        const ts = new Map();
        parts.forEach((s, i) => {
          const t = Math.max(0, Math.min(1, left / spans[i]));
          ts.set(s, ease(t));
          left -= spans[i];
        });
        put(frame(segs, step, (s) => ts.get(s) ?? 1, z));
        if (now - t0 < total) raf = requestAnimationFrame(tick);
        else { raf = 0; lastFootKey = null; draw(segs, step, () => 1); }
      };
      raf = requestAnimationFrame(tick);
      return Math.round(total);
    },
    /** Stops any animation and forgets the journey (no further map updates). */
    clear() {
      cancel();
      live = null;
    },
  };
}
