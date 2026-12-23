// Pure journey geometry helpers (no DOM).
import { smoothPath, smoothPathKnots, pathLength, unwrapLngs } from './path.js';
import { minZoomOf } from './symbols.js';
import { runVehicles, runHowKo, vehicleRows } from './vehicles.js';

// air (Task 61): a leg flown, drawn as its own thin line
export const MODES = ['land', 'sea', 'river', 'air'];

function stopPlace(stop, placeById) {
  const place = placeById.get(stop.placeId);
  return place && place.coord ? place : null;
}

const viaOf = (stop) => (Array.isArray(stop.via) ? stop.via : []);
const modeOf = (stop) => stop.mode || 'land';
const unsure = (place, stop) => place.certainty !== 'known' || stop.certainty === 'probable';

/**
 * Mode of each span of a stop's leg ([from, ...via, to], or [from, ...via] for an open leg).
 * `modes` (one per span) overrides `mode`; a malformed `modes` falls back to `mode`.
 */
function spanModes(stop, spans) {
  const m = stop.modes;
  if (Array.isArray(m) && m.length === spans && m.every(x => MODES.includes(x))) return m.slice();
  return Array(spans).fill(modeOf(stop));
}

/** The modes of a stop's leg in travel order, equal neighbours merged (e.g. ['sea', 'land']). */
export function legModeRuns(stop, { open = false } = {}) {
  const spans = Math.max(1, viaOf(stop).length + (open ? 0 : 1));
  const runs = [];
  for (const m of spanModes(stop, spans)) if (runs[runs.length - 1] !== m) runs.push(m);
  return runs;
}

/** The vehicle of each mode run of a stop's leg (core/vehicles.js; 'unknown' where none is recorded). */
export function legVehicles(stop, { open = false } = {}) {
  return runVehicles(stop, legModeRuns(stop, { open }));
}

/**
 * How a leg was travelled, in Korean and in travel order: "열차로", "배로·육로로", "증기선으로·역마차로".
 * A run with a recorded `vehicle` reads by it; otherwise by its mode, and an unknown land run is only
 * "육로로" — never "걸어서", which only a recorded walk says (Task 61). In a mixed leg a river run reads as
 * "배로" too, and repeats collapse. A stop with no `mode`, `modes` or `vehicle` gives "" (not recorded).
 */
export function legHowKo(stop, { open = false } = {}) {
  if (stop.mode === undefined && stop.modes === undefined && stop.vehicle === undefined) return '';
  const runs = legModeRuns(stop, { open });
  const vs = runVehicles(stop, runs);
  if (stop.mode === undefined && stop.modes === undefined && vs.every(v => v === 'unknown')) return '';
  const words = runs.map((m, k) => runHowKo(vs[k], m, { mixed: runs.length > 1 }));
  return words.filter((w, i) => w !== words[i - 1]).join('·');
}

/**
 * legHowKo for a headline that also shows the leg's note (the player): '' when the note already names how the
 * leg went ("열차로 멕시코시티까지" — no "열차로 이동 · … 열차로 …"). Only the vehicle and water words count;
 * a bare "육로로" never hides the note's own words, and is left out when the note speaks.
 */
export function legHowUnlessNoted(stop, { open = false } = {}) {
  const how = legHowKo(stop, { open });
  const note = stop.legNote || '';
  if (!how || !note) return how;
  const words = how.split('·').filter(w => w !== '육로로');
  return words.some(w => note.includes(w)) ? '' : how;
}

/**
 * Smooths one leg as a whole, then cuts it at the waypoints where the mode changes. Returns the
 * parts in order, each {mode, vehicle, coords}; `vehicles` has one entry per mode run.
 */
function legParts(points, modes, vehicles = []) {
  const { coords, knots } = smoothPathKnots(points);
  const parts = [];
  let start = 0;
  let run = 0;
  for (let k = 1; k <= modes.length; k++) {
    if (k < modes.length && modes[k] === modes[start]) continue;
    const c = coords.slice(knots[start], knots[k] + 1);
    if (c.length >= 2) parts.push({ mode: modes[start], vehicle: vehicles[run] || 'unknown', coords: c });
    start = k;
    run++;
  }
  return parts;
}

// Cheap planar distance (km) for overlap tests.
function nearKm(a, b) {
  const x = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  return Math.hypot(x, b[1] - a[1]) * 111.2;
}

/** True when most of `coords` runs within a few km of `earlier` points (an out-and-back leg). */
function retraces(coords, earlier) {
  if (!earlier.length) return false;
  const tol = Math.min(8, Math.max(0.3, pathLength(coords) * 0.1));
  let near = 0;
  for (const p of coords) if (earlier.some(q => nearKm(p, q) <= tol)) near++;
  return near / coords.length >= 0.4;
}

/**
 * Segments between consecutive stops that both have coordinates. A leg runs from the stop through
 * its `via` waypoints to the next stop, smoothed as one curve; where its per-span `modes` change it
 * is cut into parts that share `index`/`toIndex` (`part`/`parts` give the order). A `via` on the
 * last stop is an open leg (e.g. setting out to sea, destination unknown): `open: true`,
 * `to: null`, reached together with the last stop.
 * `arrow` marks the longest part of each leg (one direction chevron per leg); `back` marks a leg
 * that retraces an earlier one (drawn slightly offset so both stay visible).
 */
export function journeySegments(journey, placeById) {
  const stops = journey.stops || [];
  const legs = [];
  // Unwrapped across the whole journey: a leg after an antimeridian crossing continues on the same
  // world copy as the leg before it.
  let lastLng;
  const unwrap = (coords) => {
    const out = unwrapLngs(coords, lastLng);
    lastLng = out[out.length - 1][0];
    return out;
  };
  for (let i = 0; i < stops.length - 1; i++) {
    const from = stopPlace(stops[i], placeById);
    const to = stopPlace(stops[i + 1], placeById);
    if (!from || !to) continue;
    const points = unwrap([from.coord, ...viaOf(stops[i]), to.coord]);
    legs.push({
      from, to, index: i, toIndex: i + 1, open: false,
      // legApproximate: no source gives the way, so the line is only a rough guess (Task 45 review)
      dashed: unsure(from, stops[i]) || unsure(to, stops[i + 1]) || stops[i].legApproximate === true,
      parts: legParts(points, spanModes(stops[i], points.length - 1), legVehicles(stops[i])),
    });
  }
  const last = stops.length - 1;
  const end = last >= 0 ? stopPlace(stops[last], placeById) : null;
  if (end && viaOf(stops[last]).length) {
    const points = unwrap([end.coord, ...viaOf(stops[last])]);
    legs.push({
      from: end, to: null, index: last, toIndex: last, open: true, dashed: unsure(end, stops[last]),
      parts: legParts(points, spanModes(stops[last], points.length - 1), legVehicles(stops[last], { open: true })),
    });
  }
  const segments = [];
  const earlierLegs = [];
  // orderApproximate: the sources do not fix the order of the stops (the Gospels differ), so the
  // connecting line is drawn softer.
  const loose = journey.orderApproximate === true;
  for (const leg of legs) {
    const all = leg.parts.flatMap(p => p.coords);
    // pass = how many earlier legs this one runs over (0 = first time along this way).
    const pass = earlierLegs.filter(prev => retraces(all, prev)).length;
    const back = pass > 0;
    earlierLegs.push(all);
    let longest = 0;
    leg.parts.forEach((p, k) => { p.km = pathLength(p.coords); if (p.km > leg.parts[longest].km) longest = k; });
    leg.parts.forEach((p, k) => segments.push({
      from: leg.from, to: leg.to, index: leg.index, toIndex: leg.toIndex, dashed: leg.dashed, open: leg.open,
      mode: p.mode, vehicle: p.vehicle, coords: p.coords, part: k, parts: leg.parts.length, arrow: k === longest, back, pass, loose,
    }));
  }
  return segments;
}

/** GeoJSON properties shared by the drawn route and the animated progress lines. */
export const segmentProps = (seg) => ({
  dashed: seg.dashed, index: seg.index, toIndex: seg.toIndex, mode: seg.mode, vehicle: seg.vehicle || 'unknown', open: seg.open, arrow: seg.arrow, back: seg.back, pass: seg.pass || 0,
  loose: !!seg.loose,
});

/**
 * The other routes scholars propose for a journey (`alternates`, Task 17) as faint LineStrings
 * ({alt: true, name}), smoothed like the route. They are only drawn, never played or reached.
 */
export function alternateFeatures(journey) {
  return (Array.isArray(journey.alternates) ? journey.alternates : [])
    .filter(a => a && Array.isArray(a.coords) && a.coords.length >= 2)
    .map(a => ({
      // on the map the name without its parenthesised gloss, short enough to fit along the line
      type: 'Feature', properties: { alt: true, name: a.nameKo.replace(/\s*\(.*\)\s*$/, '') || a.nameKo },
      geometry: { type: 'LineString', coordinates: smoothPath(unwrapLngs(a.coords)) },
    }));
}

/**
 * FeatureCollection of LineString segments and Point stops.
 * upToStep: only include stops with order <= upToStep (and segments ending there).
 */
export function journeyToGeoJSON(journey, placeById, upToStep = Infinity) {
  // alternate routes first (drawn underneath), only with the whole route
  const features = upToStep === Infinity ? alternateFeatures(journey) : [];
  for (const seg of journeySegments(journey, placeById)) {
    if (seg.toIndex > upToStep) continue;
    features.push({ type: 'Feature', properties: segmentProps(seg), geometry: { type: 'LineString', coordinates: seg.coords } });
  }
  (journey.stops || []).forEach((stop, order) => {
    if (order > upToStep) return;
    const place = stopPlace(stop, placeById);
    if (!place) return;
    features.push({
      type: 'Feature',
      properties: { placeId: stop.placeId, order },
      geometry: { type: 'Point', coordinates: place.coord },
    });
  });
  return { type: 'FeatureCollection', features };
}

/** 1-based stop numbers for 0-based steps: runs of three or more collapse ("2–9"), others join with "·". */
export function formatSteps(steps) {
  const n = [...new Set(steps)].sort((a, b) => a - b).map(i => i + 1);
  const out = [];
  for (let i = 0; i < n.length;) {
    let j = i;
    while (j + 1 < n.length && n[j + 1] === n[j] + 1) j++;
    if (j - i >= 2) out.push(`${n[i]}–${n[j]}`);
    else for (let k = i; k <= j; k++) out.push(String(n[k]));
    i = j + 1;
  }
  return out.join('·');
}

/** Pill width (px) that fits a stop label such as "3" or "3·5·7·9". */
export const badgeWidth = (label) => Math.max(22, Math.ceil(label.length * 7.2 + 10));
const BADGE_H = 22;

const leadRank = (b) => (b.state === 'cur' ? 0 : b.role !== 'mid' ? 1 : 2);

const plain = (s) => String(s || '').replace(/\s*\([^)]*\)/g, '').replace(/[\s·.,“”‘’「」—-]+/g, '');
/**
 * What the player says at a stop: {note, text}, the stop's own note, then its event as the card tells it. A note that
 * only repeats the event's title (「루디아와 감옥 (행 16:11–40)」 under 「빌립보의 루디아와 감옥」; the references stand
 * under the text) gives way to the event, once its text is in.
 */
export function stopStory(stop, ev) {
  const note = stop.note || '';
  const text = (ev && ev.text) || '';
  return { note: text && note && plain(ev.title).includes(plain(note)) ? '' : note, text };
}

/** The first sentence of a Korean text, a quotation that closes in it included. */
export function firstSentence(text) {
  const m = /^[\s\S]*?다\.(?=\s|$)/.exec(String(text || ''));
  return m ? m[0] : String(text || '');
}

export const DWELL_MIN = 1800;
export const DWELL_MAX = 9000;
/**
 * How long a stop is held for its text once its leg (`travelMs`) has been drawn: until its text (`text`, up since the leg
 * set out) can have been read, at some ten characters a second after a moment to find it.
 */
export function dwellMs(text, travelMs = 0) {
  return Math.min(DWELL_MAX, Math.max(DWELL_MIN, 800 + 100 * String(text).length - travelMs));
}

/**
 * How long autoplay stays on a stop: the same moment on each, as playing is to see the whole way (owner 2026-12-23), or
 * with `byText` (「글이 길수록 오래 머무르기」 in the menu) as long as its text takes to read (dwellMs).
 */
export const stayMs = (text, travelMs, byText) => (byText ? dwellMs(text, travelMs) : DWELL_MIN);

/**
 * Combines numbered stop badges that would overlap on screen into one ("3·5·7·9", "2–9").
 * `badges`: [{x, y, steps, placeId, name, state, role, ...}] in screen px. The merged badge sits
 * where its lead sits (the current stop, else a start/end stop, else the earliest), keeps the
 * lead's fields and lists every merged place in `members`.
 */
export function mergeBadges(badges, { labelOf = formatSteps } = {}) {
  let groups = badges.map(b => ({ items: [b] }));
  const summary = (g) => {
    const lead = [...g.items].sort((a, b) => leadRank(a) - leadRank(b) || Math.min(...a.steps) - Math.min(...b.steps))[0];
    const steps = [...new Set(g.items.flatMap(b => b.steps))].sort((a, b) => a - b);
    const label = labelOf(steps);
    return { lead, steps, label, w: badgeWidth(label) };
  };
  const overlap = (a, b) => Math.abs(a.lead.x - b.lead.x) < (a.w + b.w) / 2 && Math.abs(a.lead.y - b.lead.y) < BADGE_H;
  for (let changed = true; changed;) {
    changed = false;
    const s = groups.map(summary);
    outer: for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        if (!overlap(s[i], s[j])) continue;
        groups[i] = { items: [...groups[i].items, ...groups[j].items] };
        groups = groups.filter((_, k) => k !== j);
        changed = true;
        break outer;
      }
    }
  }
  return groups.map(g => {
    const { lead, steps, label } = summary(g);
    const items = g.items;
    const has = (r) => items.some(b => b.role === r || b.role === 'startend');
    const start = has('start');
    const end = has('end');
    const state = items.some(b => b.state === 'cur') ? 'cur' : items.some(b => b.state === 'all') ? 'all'
      : items.some(b => b.state === 'done') ? 'done' : 'todo';
    return {
      ...lead, steps, label, state,
      role: start && end ? 'startend' : start ? 'start' : end ? 'end' : 'mid',
      name: items.length > 1 ? `${lead.name} 외 ${items.length - 1}곳` : lead.name,
      members: items.map(b => b.placeId),
    };
  });
}

/** The note shown with every drawn route. */
export const ROUTE_NOTE = '경로는 대략적인 묘사입니다.';

/**
 * Legend rows ({kind: land|sea|dashed|rail|air|trail|unknown|loose|alt, label}, then {kind: 'mark', mark, label}
 * for the vehicles recorded on the drawn legs) and note for a journey's drawn route, shown
 * in the journey panel header and the player header (not over the map). `segs` = journeySegments();
 * `crossing` adds the sea crossing drawn only as a picture. Null when nothing is drawn.
 */
export function routeKey(journey, segs, { crossing = false } = {}) {
  if (journey.view === 'schematic') {
    const rows = [{ kind: 'trail', label: '여정 경로 (개략도)' }];
    if ((journey.stops || []).some(s => s.legDisputed)) rows.push({ kind: 'dashed', label: '방향은 해석에 따라 다름' });
    return { rows, note: '개략도 · 본문 해석' };
  }
  if (!segs.length) return null;
  const train = (s) => s.mode === 'land' && s.vehicle === 'train';
  const rows = [
    [segs.some(s => s.mode === 'land' && !s.dashed && !train(s)), 'land', '육로'],
    [segs.some(s => s.mode === 'sea' || s.mode === 'river'), 'sea', '뱃길'],
    [segs.some(s => s.mode === 'land' && s.dashed), 'dashed', '불확실 · 길 미상'],
    // Task 61: a railway (thin line with ticks) and a flight (thin long dashes)
    [segs.some(train), 'rail', '철도 · 열차'],
    [segs.some(s => s.mode === 'air'), 'air', '항공 · 비행기'],
    [crossing, 'unknown', '경로 미상 (그림으로만)'],
    [journey.orderApproximate === true, 'loose', '순서는 대략적'],
    [alternateFeatures(journey).length > 0, 'alt', '다른 학설 경로'],
  ].filter(r => r[0]).map(([, kind, label]) => ({ kind, label }));
  // the marks the player leaves (footprints, hoof prints, ruts), the ship wherever one is drawn (any water leg),
  // and the plain ink dot of a land leg whose vehicle is not recorded
  const water = (s) => s.mode === 'sea' || s.mode === 'river';
  const shown = segs.map(s => (water(s) && (!s.vehicle || s.vehicle === 'unknown') ? 'ship' : s.vehicle));
  for (const r of vehicleRows(shown)) rows.push({ kind: 'mark', mark: r.mark, label: r.label });
  if (segs.some(s => s.mode === 'land' && (!s.vehicle || s.vehicle === 'unknown'))) rows.push({ kind: 'mark', mark: 'dot', label: '이동 수단 미상' });
  return { rows, note: ROUTE_NOTE };
}

/*
 * Shared legs: a stop with `legOf: {journey, from}` travels the same leg as another journey does, from the
 * place `from` (this stop's own place) to the same next place — e.g. the 아브라함서 journey and the 창세기 one
 * from 우르 to 하란. The leg is found by its places, not by position, so stops added to the other journey
 * do not shift it. The route (`via`, `mode`, `modes`, `vehicle`) is kept once, in the other journey, and copied in at
 * load time.
 */
const ROUTE_KEYS = ['via', 'mode', 'modes', 'vehicle'];

/** The stop of `other` that starts the leg placeId → nextPlaceId (null next: a journey's last stop). */
function legStop(other, placeId, nextPlaceId) {
  const st = other.stops;
  return st.find((s, k) => s && s.placeId === placeId && (st[k + 1] ? st[k + 1].placeId : null) === nextPlaceId) || null;
}

/** Why stop `i` of journey `j` cannot share its leg as `legOf` says, or null when it can. */
export function legOfError(j, i, journeyById) {
  const stop = j.stops[i];
  const ref = stop && stop.legOf;
  if (!ref || typeof ref !== 'object' || typeof ref.journey !== 'string' || typeof ref.from !== 'string') return 'malformed';
  if (ref.from !== stop.placeId) return 'from is not this stop';
  const other = journeyById.get(ref.journey);
  if (!other || other === j || !Array.isArray(other.stops)) return 'unknown journey';
  const next = j.stops[i + 1];
  const from = legStop(other, stop.placeId, next ? next.placeId : null);
  if (!from) return 'different leg';
  if (from.legOf) return 'chained';
  // (after resolveSharedLegs the stop holds the very same route values: still valid)
  if (ROUTE_KEYS.some(k => stop[k] !== undefined && stop[k] !== from[k])) return 'own route too';
  return null;
}

/** Journeys with every valid `legOf` stop given the shared leg's route (new objects; input untouched). */
export function resolveSharedLegs(journeys) {
  const byId = new Map(journeys.map(j => [j.id, j]));
  return journeys.map(j => {
    if (!Array.isArray(j.stops) || !j.stops.some(s => s && s.legOf)) return j;
    const stops = j.stops.map((s, i) => {
      if (!s || !s.legOf || legOfError(j, i, byId)) return s;
      const next = j.stops[i + 1];
      const from = legStop(byId.get(s.legOf.journey), s.placeId, next ? next.placeId : null);
      const route = Object.fromEntries(ROUTE_KEYS.filter(k => from[k] !== undefined).map(k => [k, from[k]]));
      return { ...s, ...route };
    });
    return { ...j, stops };
  });
}

/**
 * Zoom a played leg must reach so the detail places it joins (a `minzoom`, e.g. the sites inside Jerusalem)
 * stand apart on screen: the highest minzoom among `places`, or null when `current` is already there (or
 * none of them is a detail place). Legs between ordinary places never force a zoom-in.
 */
export function legDetailZoom(places, current) {
  let z = 0;
  for (const p of places || []) z = Math.max(z, minZoomOf(p));
  return z > 0 && z > current ? z : null;
}

/**
 * Which stops the player strip names, and in which row (final review M1). Every `every`-th stop is named,
 * alternating below/above the line, plus both ends and the current stop. A current stop between two named
 * ones would sit in the row of one of them, a slot or two away, and the names would run into each other:
 * it takes the row opposite its nearer named neighbour, and the named neighbour left in its row (the
 * farther one) gives up its name, unless that one is an end, whose name always shows — then the nearer
 * one gives it up instead. Returns [{named, up}] for stops 0..n-1.
 */
export function stripNames(n, step, every) {
  const last = n - 1;
  const e = Math.max(1, Math.floor(every) || 1);
  const rowOf = (i) => Math.floor(i / e) % 2 === 1;
  const out = Array.from({ length: n }, (_, i) => ({ named: i % e === 0 || i === 0 || i === last, up: rowOf(i) }));
  // the last stop sits off the grid: never in the row of the grid stop just before it
  const pl = last - (last % e);
  if (n > 1 && pl !== last && pl !== 0) out[last].up = !out[pl].up;
  if (n === 0 || step < 0 || step > last || out[step].named) return out;
  const isEnd = (i) => i === 0 || i === last;
  const left = step - (step % e);
  const right = Math.min(left + e, last);
  const [near, far] = step - left <= right - step ? [left, right] : [right, left];
  const cur = out[step];
  cur.named = true;
  if (!isEnd(far) || isEnd(near)) {
    cur.up = !out[near].up;
    if (out[far].up === cur.up && !isEnd(far)) out[far].named = false;
  } else {
    cur.up = !out[far].up;
    if (out[near].up === cur.up) out[near].named = false;
  }
  return out;
}
