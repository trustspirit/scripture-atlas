// 여성들의 이야기 (Task 35): women of scripture and Church history (data/women.json), in file order, each with
// the events of her story that have a place — the browse group lists them; a row opens her first place, a chip
// opens that event's place, a journey chip opens the journey. Built the same way as 후기의 선지자 (prophets.js).
import { verseSpan } from './verses.js';

const isStr = v => typeof v === 'string' && v.trim() !== '';
/** [start, end] years, start ≤ end, BC negative, no year 0. */
const isYear = v => Number.isInteger(v) && v !== 0;
const isSpan = s => Array.isArray(s) && s.length === 2 && isYear(s[0]) && isYear(s[1]) && s[0] <= s[1];

/** "1804–1879", "약 1822–1908" when the birth year is approximate, "1932–" for someone still living. */
export function lifeLabel(w) {
  if (!w.life) return '';
  return `${w.lifeCirca ? '약 ' : ''}${w.life[0]}–${w.life[1] === null ? '' : w.life[1]}`;
}

/** Years her story covers: her life when given, else the span of her dated events (null = undated). */
function storySpan(w, events) {
  if (w.life) return w.life;
  const ys = events.filter(e => e.year).flatMap(e => e.year);
  return ys.length ? [Math.min(...ys), Math.max(...ys)] : null;
}

function overlaps(span, range) {
  if (!range || !span) return true;
  return span[0] <= range[1] && span[1] >= range[0];
}

/**
 * The women in the box's order: each the person (data/people.json) she points at, with her era as `collection` and
 * the events and journeys her row shows (`eventIds`, `journeyIds` picked in data/women.json, else all of hers).
 */
export function womenOf(ds) {
  const personById = new Map((ds.people || []).map(p => [p.id, p]));
  return (ds.women || []).map(g => { const p = personById.get(g.personId); return p ? { ...p, ...g, collection: p.collections[0] } : null; })
    .filter(Boolean);
}

/**
 * Women to list for the current filters (her collection on, her story overlapping the era range), in file
 * order, each with `stops`: her events that have a place, oldest first ({event, place}); undated events keep
 * their order after the dated ones.
 */
export function womenRows(ds, index, state) {
  const women = womenOf(ds);
  if (!women.length) return [];
  const eventById = new Map(ds.events.map(e => [e.id, e]));
  return women
    .filter(w => state.collections.has(w.collection))
    .map(w => {
      const events = w.eventIds.map(id => eventById.get(id)).filter(Boolean);
      return { w, events };
    })
    .filter(({ w, events }) => overlaps(storySpan(w, events), state.yearRange))
    .map(({ w, events }) => {
      const stops = events
        .map(event => ({ event, place: event.placeId ? index.placeById.get(event.placeId) : null }))
        .filter(s => s.place)
        .sort((a, b) => (a.event.year ? a.event.year[0] : Infinity) - (b.event.year ? b.event.year[0] : Infinity));
      return { woman: w, stops };
    });
}

/** Collections whose women are named from the Korean scripture text (`nameRefs` by verse `ref`). */
export const SCRIPTURE_WOMEN = new Set(['ot', 'nt', 'bom']);

/** What may stand between two checked words of a descriptive name: a space, or a possessive (의, 들의). */
export const NAME_JOINS = [' ', '의 ', '들의 '];

const CHURCH_PAGE = /^https:\/\/www\.churchofjesuschrist\.org\/study\/\S+\?lang=kor$/;

/**
 * Where each woman is named (Task 55): [{ref|url, terms}]. A woman of scripture cites 1–2 verses of one
 * chapter (`ref`); a woman of Church history cites a Church page in Korean (`url`: 「성도들」, 교회 역사 주제).
 * `terms` are the words that verse or page spells, byte for byte (default: the whole nameKo). A woman the
 * text does not name is named as the text describes her ("라모나이 왕의 왕후"): every term, read in order
 * across all her refs, joined only by NAME_JOINS, must make up nameKo exactly — so the joining words are
 * checked too, and "왕후 라모나이" would fail. tests/women-names.test.mjs checks each term against the cached
 * text in tests/fixtures/women-names.json; scripts/check-women-names.mjs against the live page.
 */
export function nameChecks(w) {
  return (Array.isArray(w.nameRefs) ? w.nameRefs : []).map(r => ({
    key: r && (r.ref || r.url),
    ref: r && r.ref,
    url: r && r.url,
    terms: r && Array.isArray(r.terms) ? r.terms : [w.nameKo],
  }));
}

/** True when `name` is exactly `terms` in order, joined by NAME_JOINS. */
export function composesName(name, terms) {
  if (!terms.length) return name === '';
  if (!name.startsWith(terms[0])) return false;
  const rest = name.slice(terms[0].length);
  if (terms.length === 1) return rest === '';
  return NAME_JOINS.some(j => rest.startsWith(j) && composesName(rest.slice(j.length), terms.slice(1)));
}

function nameRefErrors(w) {
  const id = w.id;
  if (w.nameRefs === undefined) return [`no nameRefs: ${id}`];
  if (!Array.isArray(w.nameRefs) || !w.nameRefs.length) return [`invalid nameRefs: ${id}`];
  const errs = [];
  const scripture = SCRIPTURE_WOMEN.has(w.collection);
  for (const r of w.nameRefs) {
    const where = r && (r.ref || r.url);
    if (!r || (scripture ? !verseSpan(r.ref) || r.url !== undefined : !CHURCH_PAGE.test(r.url || '') || r.ref !== undefined)) {
      errs.push(`invalid nameRef: ${where} in ${id}`); continue;
    }
    if (r.terms !== undefined && (!Array.isArray(r.terms) || !r.terms.length || !r.terms.every(isStr))) {
      errs.push(`invalid nameRef terms: ${where} in ${id}`);
    }
  }
  if (errs.length || !isStr(w.nameKo)) return errs;
  const checks = nameChecks(w);
  // one ref with no terms checks the whole name; with terms, all of them (in order) must spell the name
  const spelled = checks.filter(c => w.nameRefs[checks.indexOf(c)].terms !== undefined).flatMap(c => c.terms);
  // the name she goes by, or one of her other names (「막달라 마리아」 for 마리아 (막달라))
  if (spelled.length && ![w.nameKo, ...(w.aliases || [])].some(n => composesName(n, spelled))) errs.push(`nameRef terms do not spell the name: ${spelled.join(' + ')} in ${id}`);
  return errs;
}

/**
 * Errors in data/women.json against the rest of the dataset: each entry points at a person (`personId`) of one era,
 * with her story, her name's sources in the Korean text (nameRefs), a Church page and sources.
 */
export function womenErrors(women, { collectionIds, personById }) {
  const errs = [];
  if (!Array.isArray(women)) return ['invalid women'];
  const seen = new Set();
  for (const g of women) {
    const id = g && g.personId;
    if (!g || typeof g !== 'object' || !isStr(id)) { errs.push('invalid woman entry'); continue; }
    if (seen.has(id)) errs.push(`duplicate woman: ${id}`);
    seen.add(id);
    for (const k of Object.keys(g)) if (k !== 'personId' && k !== 'eventIds' && k !== 'journeyIds') errs.push(`woman ${id}: ${k} belongs in data/people.json`);
    const p = personById.get(id);
    if (!p) { errs.push(`unknown person: ${id} in women`); continue; }
    const w = { ...p, collection: (p.collections || [])[0] };
    if (!collectionIds.has(w.collection)) errs.push(`unknown collection: ${w.collection} in ${id}`);
    if (w.life !== undefined && !isSpan(w.life)) errs.push(`invalid life: ${id}`);
    if (w.lifeCirca !== undefined && (w.lifeCirca !== true || w.life === undefined)) errs.push(`invalid lifeCirca: ${id}`);
    if (!isStr(w.story)) errs.push(`no story: ${id}`);
    // the events her row shows: a few of the person's
    for (const e of Array.isArray(g.eventIds) ? g.eventIds : []) if (!(p.eventIds || []).includes(e)) errs.push(`woman ${id}: event ${e} is not the person’s`);
    for (const j of Array.isArray(g.journeyIds) ? g.journeyIds : []) if (!(p.journeyIds || []).includes(j)) errs.push(`woman ${id}: journey ${j} is not the person’s`);
    if (collectionIds.has(w.collection)) errs.push(...nameRefErrors(w)); // which kind of ref depends on the era
    if (typeof w.url !== 'string' || !/^https:\/\/www\.churchofjesuschrist\.org\//.test(w.url)) errs.push(`invalid url: ${id}`);
  }
  return errs;
}
