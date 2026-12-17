// F1 「그때의 왕과 선지자」: the strip under an event's text in its card — who reigned and who prophesied when
// it happened. Data: data/kings.json (sets ot / bom / jaredite). Pure, no DOM.
//   ot        Old Testament events of the divided kingdom (BD Bible Chronology, first column: BC 975–586)
//   bom       dated Book of Mormon events (the chapter-heading dates); time only, never geography
//   jaredite  undated Book of Mormon events told in Ether: the kings in order only (sequence mode)
import { parseScriptureRef } from './refs.js';

export const KINGS_FILE = 'data/kings.json';

/** Old Testament events this strip is for: from the division of the kingdom (BC 975) to the fall of Jerusalem. */
export const OT_RANGE = [-975, -586];

const ETHER = '이더';
const firstEtherRef = (e) => (e.refs || []).map(parseScriptureRef).find(r => r && r.book === ETHER) || null;

/** Which strip an event gets ('ot' | 'bom' | 'jaredite'), or null. Needs no data (the card reserves the slot). */
export function stripKind(event) {
  if (!event) return null;
  const y = Array.isArray(event.year) ? event.year[0] : null;
  if (event.collection === 'ot') return Number.isFinite(y) && y >= OT_RANGE[0] && y <= OT_RANGE[1] ? 'ot' : null;
  if (event.collection !== 'bom') return null;
  if (Number.isFinite(y)) return 'bom';
  const first = parseScriptureRef((event.refs || [])[0]);
  return first && first.book === ETHER ? 'jaredite' : null;
}

/** "BC 910" / "AD 34" (no year 0: 0 reads as AD 1). */
export function yearLabel(y) {
  return y < 0 ? `BC ${-y}` : `AD ${Math.max(1, y)}`;
}

/** "약 BC 918–898", "약 BC 929", "약 BC 6–AD 1" for an entry's years. */
export function spanLabel(from, to) {
  if (from === to) return `약 ${yearLabel(from)}`;
  const same = (from < 0) === (to < 0);
  return `약 ${yearLabel(from)}–${same ? Math.abs(to === 0 ? 1 : to) : yearLabel(to)}`;
}

const floorTo = (v, step) => Math.floor(v / step) * step;
const isShort = (e) => e.to - e.from <= 1;

/**
 * The entries of one row that are "now": the one whose span holds `now` (start included, end excluded, so a
 * king's last year belongs to his successor; a one-year reign or a single year holds its own years). A king
 * row keeps one (the latest accession; on a tie the longer reign); prophets may overlap (이사야 and 미가).
 */
function currentIds(entries, now, kind) {
  const hits = entries.filter(e => e.from <= now && (now < e.to || (isShort(e) && now <= e.to)));
  if (kind === 'prophet' || hits.length <= 1) return hits.map(e => e.id);
  hits.sort((a, b) => b.from - a.from || (b.to - b.from) - (a.to - a.from));
  return [hits[0].id];
}

/**
 * Lanes for a row whose names sit above their bars (prophets): an entry goes to the first lane whose last
 * entry (with its name, about `charFrac` of the track per character) ends before it starts.
 */
function assignLanes(segs, charFrac) {
  const ends = [];
  for (const s of segs) {
    const start = s.dot ? s.x - charFrac : s.x0;
    const end = Math.max(s.dot ? s.x + charFrac : s.x1, start + s.nameKo.length * charFrac + charFrac);
    let lane = ends.findIndex(x => x <= start);
    if (lane === -1) { lane = ends.length; ends.push(end); } else ends[lane] = end;
    s.lane = lane;
  }
  return Math.max(1, ends.length);
}

function timeStrip(set, event, { width, before, tick, charFrac }) {
  const now = event.year[0];
  const all = set.entries;
  if (!all.length) return null;
  const min = Math.min(...all.map(e => e.from)), max = Math.max(...all.map(e => e.to));
  if (now < min || now > max) return null;
  let start = floorTo(now - before, 5);
  start = Math.max(min, Math.min(start, max - width));
  if (max - min < width) start = min;
  const end = start + width;
  const x = (y) => (y - start) / width;
  const rows = set.rows.map((row) => {
    const entries = all.filter(e => e.row === row.id && e.from <= end && e.to >= start).sort((a, b) => a.from - b.from);
    const cur = new Set(currentIds(entries, now, row.kind));
    const segments = entries.map((e) => {
      const dot = isShort(e);
      return {
        id: e.id, nameKo: e.nameKo, noteKo: e.noteKo || null, from: e.from, to: e.to, refs: e.refs,
        x0: Math.max(0, x(e.from)), x1: Math.min(1, x(e.to)), x: Math.min(1, Math.max(0, x((e.from + e.to) / 2))),
        clipStart: e.from < start, clipEnd: e.to > end,
        dot, fuzzy: !!e.fuzzy, current: cur.has(e.id), lane: 0,
        label: spanLabel(e.from, e.to),
        link: { type: 'range', collection: set.collection, yearRange: [e.from, e.to] },
      };
    });
    const lanes = row.kind === 'prophet' ? assignLanes(segments, charFrac) : 1;
    return { id: row.id, labelKo: row.labelKo, kind: row.kind, lanes, segments };
  });
  const ticks = [];
  for (let y = start; y <= end; y += tick) ticks.push({ year: y, x: x(y), label: ticks.length && (y < 0) === (ticks[ticks.length - 1].year < 0) ? String(Math.abs(y) || 1) : yearLabel(y) });
  const current = Object.fromEntries(rows.map(r => [r.id, r.segments.filter(s => s.current).map(s => s.id)]));
  return {
    mode: 'time', setId: set.id, collection: set.collection, titleKo: set.titleKo, basisKo: set.basisKo,
    now, nowX: x(now), nowLabel: `${event.circa ? '약 ' : ''}${yearLabel(now)}`, window: [start, end], ticks, rows, current,
  };
}

const refKey = (r) => r.chapter * 1000 + (r.verse || 0);

function sequenceStrip(set, event, { span }) {
  const at = firstEtherRef(event);
  const list = set.entries;
  if (!at || !list.length) return null;
  const keys = list.map(e => refKey(parseScriptureRef(e.at)));
  let idx = -1;
  keys.forEach((k, i) => { if (k <= refKey(at)) idx = i; });
  if (idx === -1) return null;
  const n = Math.min(span, list.length);
  const first = Math.max(0, Math.min(idx - Math.floor(n / 2), list.length - n));
  const shown = list.slice(first, first + n);
  // the current king's cell is twice as wide, so a long name ("야렛과 야렛의 형제") fits on a phone
  const weight = (i) => (first + i === idx ? 2 : 1);
  const total = shown.reduce((t, _, i) => t + weight(i), 0);
  const edge = (i) => shown.slice(0, i).reduce((t, _, j) => t + weight(j), 0) / total;
  const segments = shown.map((e, i) => ({
    id: e.id, nameKo: e.nameKo, noteKo: e.noteKo || null, refs: e.refs, index: first + i,
    x0: edge(i), x1: edge(i + 1), current: first + i === idx, dot: false, fuzzy: false, lane: 0, label: e.at,
    link: e.query ? { type: 'query', collection: set.collection, query: e.query } : null,
  }));
  const row = set.rows[0];
  return {
    mode: 'sequence', setId: set.id, collection: set.collection, titleKo: set.titleKo, basisKo: set.basisKo,
    now: null, nowX: (edge(idx - first) + edge(idx - first + 1)) / 2, nowLabel: '연대 미상', window: [first, first + n],
    moreBefore: first, moreAfter: list.length - (first + n), ticks: [],
    rows: [{ id: row.id, labelKo: row.labelKo, kind: row.kind, lanes: 1, segments }],
    current: { [row.id]: [list[idx].id] },
  };
}

/**
 * The strip model for an event, or null when none applies (another collection, outside the years, no data):
 * {mode: 'time'|'sequence', titleKo, basisKo, now, nowX, nowLabel, window, ticks: [{year, x, label}],
 *  rows: [{id, labelKo, kind, lanes, segments: [{id, nameKo, noteKo, x0, x1, x, dot, fuzzy, current, lane,
 *  clipStart, clipEnd, label, refs, link}]}], current: {rowId: [ids]}}. x values are fractions of the track.
 * A link is {type: 'range', collection, yearRange} (show that reign's events) or {type: 'query', collection, query}.
 */
export function kingStrip(event, kings, { width = 60, before = 25, tick = 15, span = 5, charFrac = 0.028 } = {}) {
  const kind = stripKind(event);
  const set = kind && kings && (kings.sets || []).find(s => s.id === kind);
  if (!set) return null;
  return set.mode === 'sequence' ? sequenceStrip(set, event, { span }) : timeStrip(set, event, { width, before, tick, charFrac });
}

/** Errors in data/kings.json: shape, ids, rows, years, refs and sources. */
export function kingsErrors(kings) {
  const errs = [];
  if (!kings || !Array.isArray(kings.sets)) return ['invalid kings data'];
  for (const set of kings.sets) {
    const rowIds = new Set((set.rows || []).map(r => r.id));
    if (!['time', 'sequence'].includes(set.mode)) errs.push(`${set.id}: bad mode`);
    if (!(set.sources || []).length) errs.push(`${set.id}: no sources`);
    const ids = new Set();
    for (const e of set.entries || []) {
      const at = `${set.id}/${e.id}`;
      if (ids.has(e.id)) errs.push(`${at}: duplicate id`);
      ids.add(e.id);
      if (!rowIds.has(e.row)) errs.push(`${at}: unknown row ${e.row}`);
      if (typeof e.nameKo !== 'string' || !e.nameKo.trim()) errs.push(`${at}: no nameKo`);
      if (!Array.isArray(e.refs) || !e.refs.length || e.refs.some(r => !parseScriptureRef(r))) errs.push(`${at}: bad refs`);
      if (!e.source || !/^교회 · /.test(e.source.label || '') || !/^https:\/\//.test(e.source.url || '')) errs.push(`${at}: bad source`);
      if (set.mode === 'time') {
        if (!Number.isInteger(e.from) || !Number.isInteger(e.to) || e.from > e.to || e.from === 0 || e.to === 0) errs.push(`${at}: bad years`);
      } else if (!parseScriptureRef(e.at)) errs.push(`${at}: bad at`);
    }
    if (set.mode === 'sequence') {
      const keys = (set.entries || []).map(e => parseScriptureRef(e.at)).filter(Boolean).map(refKey);
      if (keys.some((k, i) => i && k < keys[i - 1])) errs.push(`${set.id}: entries not in text order`);
    }
  }
  return errs;
}
