// Book of Mormon text-derived schematic ("개략도"): validation, scripture-reference links, relations
// and the planar geometry of journey trails. Grid units are unitless 0–100, x west→east,
// y north→south ("본문 기준 북"). Pure, no DOM.
import { smoothPath } from './path.js';

export const NODE_KINDS = ['city', 'land', 'hill', 'water', 'valley', 'temple', 'spot', 'way', 'river'];
export const RELATION_KINDS = ['elevation', 'direction', 'distance', 'adjacent', 'within', 'boundary'];

// Korean Gospel Library abbreviations (quad/abbreviations?lang=kor) → URL slug.
const BOOKS = {
  니전: '1-ne', 니후: '2-ne', 야곱: 'jacob', 이노: 'enos', 예이: 'jarom', 옴: 'omni', 몰말: 'w-of-m', 모사: 'mosiah',
  앨: 'alma', 힐: 'hel', '3니': '3-ne', '4니': '4-ne', 몰: 'morm', 이더: 'ether', 모로: 'moro',
};
const REF_RE = /^(\S+) (\d+):(\d+)(?:[–-]\d+)?(?:, ?\d+(?:[–-]\d+)?)*$/;

/** "앨 22:27", "모사 9:6–8", "앨 43:31, 35" → {book, slug, chapter, verse (first)}; null if not a BoM ref. */
export function parseRef(ref) {
  const m = REF_RE.exec(String(ref || '').trim());
  if (!m || !BOOKS[m[1]]) return null;
  return { book: m[1], slug: BOOKS[m[1]], chapter: Number(m[2]), verse: Number(m[3]) };
}

/** Korean Gospel Library link to the reference's first verse. */
export function refUrl(ref) {
  const r = parseRef(ref);
  if (!r) return null;
  return `https://www.churchofjesuschrist.org/study/scriptures/bofm/${r.slug}/${r.chapter}?lang=kor&id=p${r.verse}#p${r.verse}`;
}

const inGrid = (v) => Number.isFinite(v) && v >= 0 && v <= 100;
// Trail waypoints and shapes may run off the plate (into the seas) a little.
const nearGrid = (p) => Array.isArray(p) && p.length === 2 && p.every(v => Number.isFinite(v) && v >= -20 && v <= 120);
const arr = (v) => (Array.isArray(v) ? v : []);

export const isSchematicJourney = (j) => !!j && j.view === 'schematic';

export function validateSchematic(sch, ds) {
  const errs = [];
  if (!sch || typeof sch !== 'object') return ['invalid schematic'];
  const placeById = new Map(arr(ds.places).map(p => [p.id, p]));
  const journeyById = new Map(arr(ds.journeys).map(j => [j.id, j]));
  const checkRefs = (refs, what) => {
    if (!Array.isArray(refs) || !refs.length) { errs.push(`no refs: ${what}`); return; }
    for (const r of refs) if (!parseRef(r)) errs.push(`invalid ref: ${r}`);
  };

  const nodeIds = new Set();
  for (const n of arr(sch.nodes)) {
    const id = n.placeId;
    const place = placeById.get(id);
    if (!place) errs.push(`unknown place: ${id} in schematic node`);
    else if (place.coord) errs.push(`schematic node on a mapped place: ${id}`);
    if (nodeIds.has(id)) errs.push(`duplicate schematic node: ${id}`);
    nodeIds.add(id);
    if (!inGrid(n.x) || !inGrid(n.y)) errs.push(`invalid position: ${id}`);
    if (!NODE_KINDS.includes(n.kind)) errs.push(`invalid kind: ${n.kind} in schematic node ${id}`);
    checkRefs(n.refs, `schematic node ${id}`);
  }
  // Places the text names but does not locate well enough to draw (listed with the reason).
  for (const u of arr(sch.unplaced)) {
    const id = u.placeId;
    const place = placeById.get(id);
    if (!place) errs.push(`unknown place: ${id} in unplaced`);
    else if (place.coord) errs.push(`unplaced place has coordinates: ${id}`);
    if (nodeIds.has(id)) errs.push(`unplaced place is also a node: ${id}`);
    if (typeof u.note !== 'string' || !u.note.trim()) errs.push(`no text: unplaced ${id}`);
    checkRefs(u.refs, `unplaced ${id}`);
  }
  const featureIds = new Set();
  for (const f of arr(sch.features)) {
    if (!f.id || nodeIds.has(f.id) || featureIds.has(f.id)) errs.push(`invalid feature id: ${f.id}`);
    featureIds.add(f.id);
    if (!inGrid(f.x) || !inGrid(f.y)) errs.push(`invalid position: ${f.id}`);
  }
  const ends = new Set([...nodeIds, ...featureIds]);
  for (const r of arr(sch.relations)) {
    for (const e of [r.from, r.to]) if (!ends.has(e)) errs.push(`unknown relation end: ${e}`);
    if (!RELATION_KINDS.includes(r.kind)) errs.push(`invalid relation kind: ${r.kind}`);
    if (typeof r.text !== 'string' || !r.text.trim()) errs.push(`no text: relation ${r.from}→${r.to}`);
    checkRefs(r.refs, `relation ${r.from}→${r.to}`);
    if (r.disputed !== undefined && typeof r.disputed !== 'boolean') errs.push(`invalid disputed: relation ${r.from}→${r.to}`);
  }

  // Arrivals: a world-map journey that continues on the schematic (the sea crossings). Either a landfall
  // point (x, y, coming in `from` off the plate) or an `area` (a whole land, when the text names no
  // landing place); `origin` is the mapped place the world-map chip returns to; `crossing` an
  // illustrative sea path on the world map ([lng, lat], may run past 180° eastward).
  const arrivalIds = new Set();
  for (const a of arr(sch.arrivals)) {
    const id = a && a.journeyId;
    const j = journeyById.get(id);
    if (!j) { errs.push(`unknown journey in arrivals: ${id}`); continue; }
    if (isSchematicJourney(j)) errs.push(`arrival for a schematic journey: ${id}`);
    if (arrivalIds.has(id)) errs.push(`duplicate arrival: ${id}`);
    arrivalIds.add(id);
    const origin = placeById.get(a.origin);
    if (!origin || !origin.coord) errs.push(`arrival origin not on the map: ${id}`);
    const point = a.x !== undefined || a.y !== undefined;
    if (point && (!inGrid(a.x) || !inGrid(a.y) || !nearGrid(a.from))) errs.push(`invalid arrival point: ${id}`);
    if (!point && !(Array.isArray(a.area) && a.area.length >= 3 && a.area.every(nearGrid))) errs.push(`invalid arrival area: ${id}`);
    // A landfall point may name the place node it lands at; that node then stands for the landfall.
    if (a.placeId !== undefined) {
      if (!point) errs.push(`arrival place on an area landing: ${id}`);
      else if (!nodeIds.has(a.placeId)) errs.push(`arrival place is not a schematic node: ${id}`);
    }
    for (const k of ['label', 'note', 'hint']) if (typeof a[k] !== 'string' || !a[k].trim()) errs.push(`no ${k}: arrival ${id}`);
    checkRefs(a.refs, `arrival ${id}`);
    if (a.crossing !== undefined) {
      const ok = Array.isArray(a.crossing) && a.crossing.length >= 2
        && a.crossing.every(p => Array.isArray(p) && p.length === 2 && Math.abs(p[0]) <= 540 && Math.abs(p[1]) <= 85);
      if (!ok) errs.push(`invalid crossing: ${id}`);
      if (typeof a.crossingNote !== 'string' || !a.crossingNote.trim()) errs.push(`no crossingNote: arrival ${id}`);
      if (typeof a.crossingLabel !== 'string' || !a.crossingLabel.trim()) errs.push(`no crossingLabel: arrival ${id}`);
    }
  }

  const trails = sch.trails || {};
  for (const [jid, legs] of Object.entries(trails)) {
    const j = journeyById.get(jid);
    if (!j) { errs.push(`unknown journey in trails: ${jid}`); continue; }
    if (!isSchematicJourney(j)) { errs.push(`trail for a map journey: ${jid}`); continue; }
    if (!Array.isArray(legs) || legs.length !== j.stops.length - 1) errs.push(`trail legs != stops - 1: ${jid}`);
    arr(legs).forEach((leg, i) => {
      if (!Array.isArray(leg) || !leg.every(nearGrid)) errs.push(`invalid trail: ${jid}#${i}`);
    });
  }
  for (const j of arr(ds.journeys)) {
    if (!isSchematicJourney(j)) continue;
    arr(j.stops).forEach((s, i) => { if (!nodeIds.has(s.placeId)) errs.push(`schematic journey stop not on the schematic: ${j.id}#${i}`); });
    if (!trails[j.id]) errs.push(`no trail for schematic journey: ${j.id}`);
  }
  return errs;
}

export function isSchematicPlace(sch, placeId) {
  return !!sch && arr(sch.nodes).some(n => n.placeId === placeId);
}

/** {placeId, note, refs} for a place the schematic deliberately leaves out, else null. */
export function unplacedOf(sch, placeId) {
  return (sch && arr(sch.unplaced).find(u => u.placeId === placeId)) || null;
}

export function nodeOf(sch, placeId) {
  return (sch && arr(sch.nodes).find(n => n.placeId === placeId)) || null;
}

/** Relations with `placeId` at either end, in data order; `other` is the far end's id. */
/**
 * The places the plate names in its overview before the reader zooms in (owner 2026-12-20: the overview named
 * every place, or none in the journeys tab): those with at least `min` Book of Mormon events and schematic
 * journey stops between them. The rest keep their glyph and get their name at zoom 2 or on a pick.
 */
export function majorPlaces(sch, events, journeys, min = 3) {
  const count = new Map(sch.nodes.map(n => [n.placeId, 0]));
  const add = (id) => { if (count.has(id)) count.set(id, count.get(id) + 1); };
  for (const e of events) add(e.placeId);
  for (const j of journeys) if (j.view === 'schematic') for (const st of j.stops) add(st.placeId);
  return new Set([...count].filter(([, n]) => n >= min).map(([id]) => id));
}

export function relationsOf(sch, placeId) {
  if (!sch) return [];
  return arr(sch.relations)
    .filter(r => r.from === placeId || r.to === placeId)
    .map(r => ({ ...r, other: r.from === placeId ? r.to : r.from }));
}

/**
 * Legs of a schematic journey in grid units: from each stop's node through the trail's waypoints to
 * the next stop's node, smoothed (same centripetal Catmull–Rom as the map routes).
 */
export function schematicLegs(journey, sch) {
  const legsVia = sch && sch.trails && sch.trails[journey.id];
  if (!legsVia) return [];
  const stops = journey.stops || [];
  const out = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = nodeOf(sch, stops[i].placeId);
    const b = nodeOf(sch, stops[i + 1].placeId);
    if (!a || !b) continue;
    const points = [[a.x, a.y], ...arr(legsVia[i]), [b.x, b.y]];
    out.push({ index: i, toIndex: i + 1, coords: smoothPath(points, 10), disputed: !!stops[i].legDisputed });
  }
  return out;
}

// ---------- planar geometry (screen or grid units) ----------

function cumulative(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + Math.hypot(coords[i][0] - coords[i - 1][0], coords[i][1] - coords[i - 1][1]));
  return cum;
}

export const planarLength = (coords) => { const c = cumulative(coords || []); return c[c.length - 1] || 0; };

const angleOf = (a, b) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;

function locate(coords, cum, d) {
  let i = 0;
  while (i < cum.length - 2 && cum[i + 1] < d) i++;
  const len = cum[i + 1] - cum[i];
  return { i, f: len > 0 ? Math.max(0, Math.min(1, (d - cum[i]) / len)) : 0 };
}

/** Point at fraction t (clamped) of the length, with the direction of travel in degrees (0 = east). */
export function planarPointAt(coords, t) {
  if (!coords || !coords.length) return null;
  if (coords.length === 1) return { x: coords[0][0], y: coords[0][1], angle: 0 };
  const cum = cumulative(coords);
  const total = cum[cum.length - 1];
  const { i, f } = locate(coords, cum, Math.max(0, Math.min(1, t)) * total);
  const a = coords[i];
  const b = coords[i + 1];
  return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, angle: angleOf(a, b) };
}

/** The path from its start to fraction t of its length. */
export function planarUpTo(coords, t) {
  if (!coords || coords.length < 2 || t >= 1) return (coords || []).slice();
  const cum = cumulative(coords);
  const d = Math.max(0, t) * cum[cum.length - 1];
  const { i, f } = locate(coords, cum, d);
  const out = coords.slice(0, i + 1);
  if (f > 0) out.push([coords[i][0] + (coords[i + 1][0] - coords[i][0]) * f, coords[i][1] + (coords[i + 1][1] - coords[i][1]) * f]);
  return out;
}

/** Footprints every `spacing` along the path (the first half a step in), alternating L/R. */
export function planarFootprints(coords, spacing) {
  if (!coords || coords.length < 2 || !(spacing > 0)) return [];
  const cum = cumulative(coords);
  const total = cum[cum.length - 1];
  const out = [];
  let side = 'L';
  for (let d = spacing / 2; d <= total + 1e-9; d += spacing) {
    const { i, f } = locate(coords, cum, d);
    const a = coords[i];
    const b = coords[i + 1];
    out.push({ x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, angle: angleOf(a, b), side, d });
    side = side === 'L' ? 'R' : 'L';
  }
  return out;
}

/**
 * Phones: the bottom caption and the one-line explainer at the top say the same thing, so the caption is shown
 * only when the explainer is not (closed for good, or hidden by css while a place card is open) — owner 2026-12-20.
 */
export const phoneCaption = ({ introShown, placeOpen }) => !introShown || placeOpen;

/**
 * The plate's relief image (scripts/build-relief.mjs draws it from the text's heights): `box` is the grid area it
 * covers [x0, y0, x1, y1] (the land runs north under a fade and closes at about y 122), `pxPerUnit` its pixels per grid unit of y, `aspect` the
 * plate's x stretch (js/ui/schematic/layout.js ASPECT), `ink` its grey, `strength` and `zFactor` the shading, `tint` the darkening of the highest land.
 */
export const RELIEF = Object.freeze({ file: 'data/schematic/bom-relief.png', box: [0, -15, 100, 126], pxPerUnit: 9, aspect: 1.1, ink: 92, strength: 3.2, zFactor: 1.6, tint: 0.09 });

/**
 * The grid rows [y0, y1] the plate is fitted to (js/ui/schematic/layout.js computeArea): the grid's 0 at the top
 * (the land northward fades out above it) down to the closed south coast and a little sea, never less than 0–100.
 */
export function plateSpan(sch) {
  const land = (sch && sch.shapes && sch.shapes.land) || [];
  const bottom = land.length ? Math.max(...land.map(p => p[1])) : 100;
  return [0, Math.max(100, bottom + 2)];
}
