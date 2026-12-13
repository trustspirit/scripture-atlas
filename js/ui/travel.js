// Travel along journey legs during playback: footprints on land, a ship (sea) or boat (river) on water.
// Geometry comes from js/core/path.js; everything drawn is a GL layer (map.js setJourneyTravel /
// setJourneyProgress). One requestAnimationFrame loop at a time; cancel() stops it for good.
import { pathLength, pointAlong, footprintsAlong, pathUpTo } from '../core/path.js';
import { setJourneyProgress, setJourneyTravel } from '../map/map.js';

const PRINT_PX = 15; // footprint spacing on screen
const MAX_PRINTS = 160; // per leg
const SHIP_REST_PX = 24; // distance from the stop where an arrived ship waits
const LEG_MS_MIN = 1800;
const LEG_MS_MAX = 4000;

/** Animation time for one leg: ~2.5 s, a little longer for long legs, never above 4 s. */
export const legDuration = (km) => Math.min(LEG_MS_MAX, Math.round(LEG_MS_MIN + 700 * Math.sqrt(Math.max(0, km) / 100)));

const ease = (t) => 0.5 - Math.cos(Math.PI * t) / 2;

/** Km per screen pixel at `zoom` and latitude `lat` (512 px tiles). */
const kmPerPx = (zoom, lat) => (40075.016686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);

function spacingFor(seg, zoom) {
  const mid = seg.coords[Math.floor(seg.coords.length / 2)];
  const len = pathLength(seg.coords);
  return Math.max(PRINT_PX * kmPerPx(zoom, mid[1]), len / MAX_PRINTS, 0.05);
}

const lineFeature = (seg, coords) => ({
  type: 'Feature',
  properties: { dashed: seg.dashed, index: seg.index, toIndex: seg.toIndex, mode: seg.mode, open: seg.open },
  geometry: { type: 'LineString', coordinates: coords },
});

/**
 * Reached route at `step`. `tOf(seg)` gives how far along each leg arriving at `step` the traveller
 * is (0..1); earlier legs are complete. Returns the progress lines, footprints and the traveller.
 */
function frame(segs, step, tOf, zoom) {
  const lines = [];
  const foot = [];
  let traveler = null;
  for (const seg of segs) {
    if (seg.toIndex > step) continue;
    const arriving = seg.toIndex === step;
    const t = arriving ? tOf(seg) : 1;
    if (t <= 0) continue;
    const coords = t >= 1 ? seg.coords : pathUpTo(seg.coords, t);
    if (coords.length >= 2) lines.push(lineFeature(seg, coords));
    if (seg.mode === 'sea' || seg.mode === 'river') {
      if (arriving) {
        // Once arrived, the ship waits just off the port so the numbered stop stays readable.
        const len = pathLength(seg.coords);
        const rest = len > 0 ? 1 - Math.min(0.5, (SHIP_REST_PX * kmPerPx(zoom, coords[coords.length - 1][1])) / len) : 1;
        const p = pointAlong(seg.coords, seg.open ? t : Math.min(t, rest));
        traveler = { coord: p.coord, bearing: p.bearing, kind: seg.mode === 'river' ? 'boat' : 'ship' };
      }
    } else {
      for (const p of footprintsAlong(coords, spacingFor(seg, zoom))) foot.push({ ...p, cur: arriving });
    }
  }
  return { progress: { type: 'FeatureCollection', features: lines }, foot, traveler };
}

export function createTravel(map, { reducedMotion }) {
  let raf = 0;
  let live = null; // {segs, step} of the state shown, for re-spacing prints after zoom

  function draw(segs, step, tOf) {
    const f = frame(segs, step, tOf, map.getZoom());
    setJourneyProgress(map, f.progress);
    setJourneyTravel(map, f.foot, f.traveler);
  }

  function cancel() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  map.on('zoomend', () => {
    if (!raf && live) draw(live.segs, live.step, () => 1);
  });

  return {
    /** Final state at `step`, no animation. */
    show(segs, step) {
      cancel();
      live = { segs, step };
      draw(segs, step, () => 1);
    },
    /**
     * Animates the legs arriving at `step` (the leg from step-1, then an open leg leaving the last
     * stop, in order). Returns the total duration in ms (0 when nothing moves).
     */
    animate(segs, step, { zoom } = {}) {
      cancel();
      live = { segs, step };
      const legs = segs.filter(s => s.toIndex === step);
      if (!legs.length || reducedMotion()) { draw(segs, step, () => 1); return 0; }
      const spans = legs.map(s => legDuration(pathLength(s.coords)));
      const total = spans.reduce((a, b) => a + b, 0);
      const z = zoom ?? map.getZoom();
      const t0 = performance.now();
      const tick = (now) => {
        let left = now - t0;
        const ts = new Map();
        legs.forEach((s, i) => {
          const t = Math.max(0, Math.min(1, left / spans[i]));
          ts.set(s, ease(t));
          left -= spans[i];
        });
        const f = frame(segs, step, (s) => ts.get(s) ?? 1, z);
        setJourneyProgress(map, f.progress);
        setJourneyTravel(map, f.foot, f.traveler);
        if (now - t0 < total) raf = requestAnimationFrame(tick);
        else { raf = 0; draw(segs, step, () => 1); }
      };
      raf = requestAnimationFrame(tick);
      return total;
    },
    /** Stops any animation and forgets the journey (no further map updates). */
    clear() {
      cancel();
      live = null;
    },
  };
}
