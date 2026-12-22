// How near the map comes to a person's event (js/ui/person.js): near enough that its badge stands apart from the
// person's other places, far enough that the event before and the event after are in view when they can be. Most of a
// life in the scriptures happens in one land, where at a fixed zoom every step showed the same few merged badges.
// Pure, no DOM.

const WORLD = 512; // MapLibre's world, px at zoom 0
/** [lng, lat] on the Web Mercator square, 0..1. */
function mercator([lng, lat]) {
  const r = lat * Math.PI / 180;
  return [(lng + 180) / 360, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2];
}

/** The zoom at which `a` and `b` ([lng, lat]) are `px` apart on screen, the short way round; Infinity for one point. */
export function zoomApart(a, b, px) {
  const [ax, ay] = mercator(a);
  const [bx, by] = mercator(b);
  const dx = Math.abs(ax - bx);
  const d = Math.hypot(Math.min(dx, 1 - dx), ay - by);
  return d ? Math.log2(px / (WORLD * d)) : Infinity;
}

export const MIN_ZOOM = 5; // never farther than this (a place is told from its neighbours there)
export const MAX_ZOOM = 10; // a town and the villages around it; places nearer than this can part are one town
export const CITY_ZOOM = 13.5; // the sites inside one town (the last week in Jerusalem), from one to the next
const APART_PX = 72; // two badges side by side, 「3·7 외」 among them
// a zoom this near to what is wanted is left as it is: a little too far would join the badges, a little too near only
// puts a neighbour past the edge
const SLACK = { far: 0.2, near: 0.8 };

/**
 * The zoom for event `step` of `stops` (core/people.js personStops). `now`: the zoom the map is at, kept while it still
 * serves, so stepping within a region only moves the map; `room`: how far from the middle of the free map (px) a
 * neighbour is still in view.
 */
export function eventZoom(stops, step, { now, room }) {
  const here = stops[step].place;
  // (two places at one point, as 시내 산 and 시내 광야, cannot be parted)
  const other = (s) => s.view === 'map' && Number.isFinite(zoomApart(here.coord, s.place.coord, 1));
  const near = stops.filter(other).map(s => s.place.coord);
  if (!near.length) return Math.max(now, MIN_ZOOM);
  // the last place before it and the first after it
  const beside = [stops.slice(0, step).reverse().find(other), stops.slice(step + 1).find(other)].filter(Boolean).map(s => s.place.coord);
  const apart = (c) => zoomApart(here.coord, c, APART_PX);
  const inTown = (c) => apart(c) > MAX_ZOOM;
  const clamp = (z) => Math.min(CITY_ZOOM, Math.max(MIN_ZOOM, z));
  // near enough: apart from the nearest of them all, those in the same town only when the reader comes from one or goes
  // on to one; far enough: the ones beside it in view, if that leaves it apart
  const lo = clamp(Math.max(...near.filter(c => !inTown(c)).map(apart), ...beside.filter(inTown).map(apart)));
  const hi = Math.max(lo, clamp(Math.min(...beside.map(c => zoomApart(here.coord, c, room)))));
  if (now >= Math.max(MIN_ZOOM, lo - SLACK.far) && now <= hi + SLACK.near) return now;
  return Math.min(hi, Math.max(lo, now));
}
