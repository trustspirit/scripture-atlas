// F1 「그때의 왕과 선지자」: the strip under an event's text in its card — who reigned and who prophesied when
// it happened. Data: data/kings.json (sets ot / bom / jaredite). Pure, no DOM.
//   ot        Old Testament events of the divided kingdom (BD Bible Chronology, first column: BC 975–586)
//   bom       dated Book of Mormon events (the chapter-heading dates); time only, never geography
//   jaredite  undated Book of Mormon events told in Ether: the kings in order only (sequence mode)
import { parseScriptureRef, scriptureUrl } from './refs.js';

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
/** A year's place on a continuous axis with no year 0 (BC 1 is followed by AD 1). */
const pos = (y) => (y > 0 ? y - 1 : y);
const unpos = (p) => (p >= 0 ? p + 1 : p);

/**
 * The entries of one row that are "now". A span holds its start year; its end year too, unless another
 * entry of the row starts in it (a king's last year then belongs to his successor) — so the last king of
 * a line keeps his last year (호세아 at Samaria's fall, 시드기야 at Jerusalem's). Prophets keep their end year
 * always (엘리야 at his translation) and may overlap; a king or keeper row keeps one (the latest accession,
 * on a tie the longer reign).
 */
function currentIds(entries, all, now, kind) {
  const starts = new Set(all.map(e => e.from));
  const holds = (e) => e.from <= now && (now < e.to || (now === e.to && (kind === 'prophet' || isShort(e) || !starts.has(e.to))));
  const hits = entries.filter(holds);
  if (kind === 'prophet' || hits.length <= 1) return hits.map(e => e.id);
  hits.sort((a, b) => b.from - a.from || (b.to - b.from) - (a.to - a.from));
  return [hits[0].id];
}

/**
 * Lanes for a row whose names sit above their bars (prophets). The current ones are placed first and may
 * open lanes; the rest take the first lane free over their bar and name (about `charFrac` of the track per
 * character), bars before dots, up to `maxLanes`. Whoever does not fit is returned in `more` (a "+n" chip).
 * A name that would run past the track's right edge is set to end there (`nameEnd`).
 */
function assignLanes(segs, charFrac, maxLanes) {
  const span = (s) => {
    const w = (s.nameKo.length + 1) * charFrac;
    const a = s.dot ? s.x - charFrac : s.x0;
    const b = s.dot ? s.x + charFrac : s.x1;
    s.nameEnd = a + w > 1;
    return s.nameEnd ? [Math.min(a, 1 - w), Math.max(b, 1)] : [a, Math.max(b, a + w)];
  };
  const order = segs.slice().sort((p, q) => (q.current - p.current) || (p.dot - q.dot) || (p.from - q.from));
  const lanes = [];
  const more = [];
  for (const s of order) {
    const [a, b] = span(s);
    let lane = lanes.findIndex(l => l.every(([c, d]) => b <= c || a >= d));
    if (lane === -1 && (s.current || lanes.length < maxLanes)) { lane = lanes.length; lanes.push([]); }
    if (lane === -1) { more.push(s); continue; }
    lanes[lane].push([a, b]);
    s.lane = lane;
  }
  return { lanes: Math.max(1, lanes.length), more: more.sort((p, q) => p.from - q.from) };
}

/**
 * Positions for dots that would overlap (closer than `gap`, a fraction of the track — a 24px target over a
 * phone's track): each run of close dots is spread `gap` apart around its middle. Every dot is kept a half
 * target inside the track, so none is cut at its edge. Order is kept.
 */
export function spreadDots(xs, gap) {
  const idx = xs.map((x, i) => i).sort((a, b) => xs[a] - xs[b]);
  const out = xs.slice();
  let i = 0;
  while (i < idx.length) {
    let j = i;
    // a run grows while the next dot is within `gap` of where the spread run would end
    while (j + 1 < idx.length && xs[idx[j + 1]] - xs[idx[i]] < gap * (j + 1 - i + 1)) j++;
    const n = j - i + 1;
    if (n > 1) {
      const mid = (xs[idx[i]] + xs[idx[j]]) / 2;
      let first = mid - (gap * (n - 1)) / 2;
      first = Math.max(gap / 2, Math.min(first, 1 - gap / 2 - gap * (n - 1)));
      for (let k = 0; k < n; k++) out[idx[i + k]] = first + gap * k;
    } else out[idx[i]] = Math.max(gap / 2, Math.min(xs[idx[i]], 1 - gap / 2));
    i = j + 1;
  }
  return out;
}

/** The widest stretch of bar `s` that no target (centred at `hits`, `gap` wide) covers. */
function freeWidth(s, hits, gap) {
  const cuts = hits.map(h => [Math.max(h - gap / 2, s.x0), Math.min(h + gap / 2, s.x1)]).filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
  let free = 0, at = s.x0;
  for (const [a, b] of cuts) { free = Math.max(free, a - at); at = Math.max(at, b); }
  return Math.max(free, s.x1 - at);
}

const overrideFor = (set, event) => (set.overrides || []).find(o => o.event === event.id) || null;

function timeStrip(set, event, { width, before, tick, charFrac, maxLanes, dotGap }) {
  const ov = overrideFor(set, event);
  const now = ov && Number.isInteger(ov.now) ? ov.now : event.year[0];
  const all = set.entries;
  if (!all.length) return null;
  const min = Math.min(...all.map(e => e.from)), max = Math.max(...all.map(e => e.to));
  if (now < min || now > max) return null;
  let ps = floorTo(pos(now) - before, 5);
  ps = Math.max(pos(min), Math.min(ps, pos(max) - width));
  if (pos(max) - pos(min) < width) ps = pos(min);
  const start = unpos(ps), end = unpos(ps + width);
  const x = (y) => (pos(y) - ps) / width;
  const forced = new Set(ov && ov.current ? ov.current : []);
  const rows = set.rows.map((row) => {
    const rowAll = all.filter(e => e.row === row.id);
    const entries = rowAll.filter(e => e.from <= end && e.to >= start).sort((a, b) => a.from - b.from);
    const pinned = entries.filter(e => forced.has(e.id)).map(e => e.id);
    const cur = new Set(pinned.length ? pinned : currentIds(entries, rowAll, now, row.kind));
    const segments = entries.map((e) => {
      const dot = isShort(e);
      return {
        id: e.id, nameKo: e.nameKo, noteKo: e.noteKo || null, from: e.from, to: e.to, refs: e.refs,
        x0: Math.max(0, x(e.from)), x1: Math.min(1, x(e.to)), x: Math.min(1, Math.max(0, (x(e.from) + x(e.to)) / 2)),
        clipStart: e.from < start, clipEnd: e.to > end,
        dot, fuzzy: !!e.fuzzy, current: cur.has(e.id), lane: 0, nameEnd: false, padStart: 0, padEnd: 0, hit: null,
        label: spanLabel(e.from, e.to),
      };
    });
    let lanes = 1, more = [];
    if (row.kind === 'prophet') ({ lanes, more } = assignLanes(segments, charFrac, maxLanes));
    else {
      // tap targets (I-5, re-review 1): a dot, or a bar shorter than two targets, gets a target of its own
      // (`hit`, its centre); all of a row's targets are spread together so none covers another, and a longer
      // bar keeps at least one target's width clear of its neighbours' (half a target at either end)
      // a longer bar left with less than a target's width uncovered becomes a target too, until none is
      const targets = new Set(segments.filter(s => s.dot || s.x1 - s.x0 < 2 * dotGap));
      for (;;) {
        const list = segments.filter(s => targets.has(s));
        spreadDots(list.map(s => (s.dot ? s.x : (s.x0 + s.x1) / 2)), dotGap).forEach((v, i) => { list[i].hit = v; });
        const covered = segments.filter(s => !targets.has(s) && freeWidth(s, list.map(t => t.hit), dotGap) < dotGap - 1e-9);
        if (!covered.length) break;
        covered.forEach(s => targets.add(s));
      }
      const dots = segments.filter(s => s.dot);
      for (const d of dots) d.x = d.hit;
      // a bar with a dot over one of its ends keeps its name clear of it: the share of the track to leave
      const r = dotGap * 0.4;
      for (const s of segments) {
        if (s.dot) continue;
        const mid = (s.x0 + s.x1) / 2;
        for (const d of dots) {
          if (d.x + r <= s.x0 || d.x - r >= s.x1) continue;
          if (d.x < mid) s.padStart = Math.max(s.padStart, d.x + r - s.x0);
          else s.padEnd = Math.max(s.padEnd, s.x1 - (d.x - r));
        }
      }
    }
    const shown = segments.filter(s => !more.includes(s));
    return { id: row.id, labelKo: row.labelKo, kind: row.kind, lanes, segments: shown, more };
  });
  const ticks = [];
  for (let p = ps; p <= ps + width; p += tick) {
    const y = unpos(p);
    const prev = ticks[ticks.length - 1];
    ticks.push({ year: y, x: (p - ps) / width, label: prev && (y < 0) === (prev.year < 0) ? String(Math.abs(y)) : yearLabel(y) });
  }
  const current = Object.fromEntries(rows.map(r => [r.id, [...r.segments, ...r.more].filter(s => s.current).map(s => s.id)]));
  const moved = now !== event.year[0];
  return {
    mode: 'time', setId: set.id, collection: set.collection, titleKo: set.titleKo, basisKo: set.basisKo,
    now, nowX: x(now), nowLabel: `${event.circa || moved ? '약 ' : ''}${yearLabel(now)}`, nowNote: moved && ov.noteKo ? ov.noteKo : null,
    window: [start, end], ticks, rows, current,
  };
}

const refKey = (r) => r.chapter * 1000 + (r.verse || 0);
const keyOfRef = (ref) => { const r = parseScriptureRef(ref); return r ? refKey(r) : null; };
/** Index of the sequence entry whose span (its `at` up to the next one's) holds Ether ref `r`, or -1. */
const seqIndex = (list, r) => { let idx = -1; list.forEach((e, i) => { if (keyOfRef(e.at) <= refKey(r)) idx = i; }); return idx; };

function sequenceStrip(set, event, { span }) {
  const at = firstEtherRef(event);
  const list = set.entries;
  if (!at || !list.length) return null;
  const idx = seqIndex(list, at);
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
  }));
  const row = set.rows[0];
  return {
    mode: 'sequence', setId: set.id, collection: set.collection, titleKo: set.titleKo, basisKo: set.basisKo,
    now: null, nowX: (edge(idx - first) + edge(idx - first + 1)) / 2, nowLabel: '연대 미상', nowNote: null, window: [first, first + n],
    moreBefore: first, moreAfter: list.length - (first + n), ticks: [],
    rows: [{ id: row.id, labelKo: row.labelKo, kind: row.kind, lanes: 1, segments, more: [] }],
    current: { [row.id]: [list[idx].id] },
  };
}

/**
 * The strip model for an event, or null when none applies (another collection, outside the years, no data):
 * {mode: 'time'|'sequence', setId, titleKo, basisKo, now, nowX, nowLabel, nowNote, window, ticks: [{year, x, label}],
 *  rows: [{id, labelKo, kind, lanes, segments: [{id, nameKo, noteKo, from, to, x0, x1, x, dot, fuzzy, current,
 *  lane, nameEnd, clipStart, clipEnd, label, refs, hit: a separate tap target's centre or null}], more: [segments folded into a "+n" chip]}],
 *  current: {rowId: [ids]}}. x values are fractions of the track. `overrides` in the data pin who is current
 * for an event at a same-year succession (and may move its year onto the chronology the strip uses).
 */
export function kingStrip(event, kings, { width = 60, before = 25, tick = 15, span = 5, charFrac = 0.028, maxLanes = 2, dotGap = 0.095 } = {}) {
  const kind = stripKind(event);
  const set = kind && kings && (kings.sets || []).find(s => s.id === kind);
  if (!set) return null;
  return set.mode === 'sequence' ? sequenceStrip(set, event, { span }) : timeStrip(set, event, { width, before, tick, charFrac, maxLanes, dotGap });
}

// ---------- a name's events (the popover) ----------

const HANGUL = /[가-힣]/;
// what may follow a name inside a word: Korean particles and 왕 ("아합의", "아합이", "아합 왕")
const AFTER = new Set(['의', '이', '가', '은', '는', '을', '를', '에', '와', '과', '도', '께', '로', '만', '왕', '부', '에게']);

/**
 * Whether the `len` characters at `i` stand as a word in `text`: no Hangul right before them, and after them a
 * particle or a non-Hangul character (F3 core/people.js marks names in event text by the same rule).
 */
export function wordAt(text, i, len) {
  if (i > 0 && HANGUL.test(text[i - 1])) return false;
  const next = text[i + len] || '';
  return !(next && HANGUL.test(next) && !AFTER.has(next));
}

/**
 * Whether `text` names `name` as a word: not inside a longer word before it, followed by a particle or a
 * non-Hangul character, and not the start of a longer name of the same set ("아사" is not "아사랴").
 */
export function namesIn(text, name, longer = []) {
  if (!text || !name) return false;
  for (let i = text.indexOf(name); i !== -1; i = text.indexOf(name, i + 1)) {
    if (!wordAt(text, i, name.length)) continue;
    if (longer.some(l => text.startsWith(l, i))) continue;
    return true;
  }
  return false;
}

const startYear = (e) => (Array.isArray(e.year) ? e.year[0] : null);
const byTime = (a, b) => (startYear(a) ?? Infinity) - (startYear(b) ?? Infinity) || String(a.title).localeCompare(String(b.title), 'ko');

/**
 * The events of one person of a time set: the set's collection, with the start year inside the span
 * (both ends included), plus those whose title or text names the person. A name that more than one entry
 * of the set uses (니파이, 앨마, 여로보암) counts only inside that person's own span.
 */
export function personEvents(set, entryId, events) {
  const e = set.entries.find(x => x.id === entryId);
  if (!e || set.mode !== 'time') return [];
  const words = e.match || [e.nameKo];
  const allWords = set.entries.flatMap(x => (x.match || [x.nameKo]).map(w => [x, w]));
  const shared = (w) => allWords.some(([x, v]) => v === w && x.id !== e.id && x.nameKo !== e.nameKo);
  const longer = [...new Set(allWords.map(([, w]) => w))].filter(w => words.some(v => w.length > v.length && w.startsWith(v)));
  const inSpan = (ev) => { const y = startYear(ev); return y !== null && y >= e.from && y <= e.to; };
  return events.filter((ev) => {
    if (ev.collection !== set.collection) return false;
    if (inSpan(ev)) return true;
    const hay = `${ev.title || ''} ${ev.text || ''}`;
    return words.some(w => namesIn(hay, w, longer) && (!shared(w) || inSpan(ev)));
  }).sort(byTime);
}

/**
 * The events told in Ether (any ref in 이더), in text order, grouped under the king of that point of the
 * sequence: [{entry, events}] for the kings that have any.
 */
export function etherGroups(set, events) {
  const list = set.entries;
  const groups = new Map();
  const told = events.map(ev => ({ ev, r: firstEtherRef(ev) })).filter(x => x.r && x.ev.collection === set.collection)
    .sort((a, b) => refKey(a.r) - refKey(b.r));
  for (const { ev, r } of told) {
    const i = seqIndex(list, r);
    if (i === -1) continue;
    if (!groups.has(i)) groups.set(i, []);
    groups.get(i).push(ev);
  }
  return [...groups.keys()].sort((a, b) => a - b).map(i => ({ entry: list[i], events: groups.get(i) }));
}

/**
 * What opening an event from the popover does: a `#place=` link, as the card's own 함께 보기 links are — the
 * browser pushes an entry for it (js/ui/backstack.js reads it as a layer over this one), so Back returns to
 * the card it came from; a Book of Mormon place opens on the schematic (js/core/surface.js). The ruler, the
 * collections and the query are kept. An event with no place opens its first ref in 복음 자료실 instead.
 */
export function eventAction(event) {
  if (event.placeId) return { href: `#place=${encodeURIComponent(event.placeId)}` };
  const url = scriptureUrl((event.refs || [])[0]);
  return url ? { url } : null;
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
    for (const o of set.overrides || []) {
      const at = `${set.id}/override ${o.event}`;
      if (typeof o.event !== 'string' || !o.event) errs.push(`${at}: no event`);
      if (o.current && (!Array.isArray(o.current) || o.current.some(id => !ids.has(id)))) errs.push(`${at}: unknown entry`);
      if ('now' in o && (!Number.isInteger(o.now) || o.now === 0)) errs.push(`${at}: bad now`);
      if (!Array.isArray(o.refs) || !o.refs.length || o.refs.some(r => !parseScriptureRef(r))) errs.push(`${at}: bad refs`);
    }
    if (set.mode === 'sequence') {
      const keys = (set.entries || []).map(e => parseScriptureRef(e.at)).filter(Boolean).map(refKey);
      if (keys.some((k, i) => i && k < keys[i - 1])) errs.push(`${set.id}: entries not in text order`);
    }
  }
  return errs;
}
