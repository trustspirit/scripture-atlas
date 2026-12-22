import { chronoErrors } from './chrono.js';
import { videoKind, relatedGroup } from './related.js';
import { legOfError, legModeRuns, MODES } from './journey.js';
import { vehicleError } from './vehicles.js';
import { isReceivedRef } from './revelations.js';
import { prophetErrors } from './prophets.js';
import { womenErrors } from './women.js';
import { personErrors } from './people.js';
import { parseJourneyDate } from './totals.js';
import { proposalErrors } from './proposals.js';
import { verseErrors } from './verses.js';
import { collectionRuleErrors } from './collections.js';
import { parseScriptureRef } from './refs.js';

const CERTAINTIES = ['known', 'probable', 'unknown'];
// written: the text was written here; setting: the text is set here; history: a documented moment of the hymn
// happened here (first sung, first published, sung at an event); inspired: the place that inspired the text
// (a Church source says so), where it was not necessarily written.
const HYMN_KINDS = ['written', 'setting', 'history', 'inspired'];
// The era a hymn's link (with no event) or a 「성도들」 chapter can sit in (Task 54: no collections of their own).
const ERAS = ['ot', 'nt', 'bom', 'history'];
const VIEWS = ['map', 'schematic'];
// What a place is on the map (its symbol); `temple: true` adds a temple badge to a city/mountain that has one.
// site: a building or spot inside a city (a fortress, a house, a tomb), shown only when zoomed in (minzoom).
export const PLACE_KINDS = ['city', 'mountain', 'river', 'sea', 'region', 'temple', 'site'];
// minzoom: the place shows on the map from this zoom on (Task 33: sites inside Jerusalem at 13).
const MAX_MINZOOM = 22;

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const arr = v => (Array.isArray(v) ? v : []);
const isStr = v => typeof v === 'string' && v.trim() !== '';
/** An https URL on churchofjesuschrist.org or one of its subdomains (the hymn page a card links to). */
function isChurchUrl(u) {
  try {
    const { protocol, hostname } = new URL(u);
    return protocol === 'https:' && (hostname === 'churchofjesuschrist.org' || hostname.endsWith('.churchofjesuschrist.org'));
  } catch { return false; }
}
const isCoord = c => Array.isArray(c) && c.length === 2 && c.every(Number.isFinite)
  && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90;
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
// "<publisher> · <title>"; Church and BYU hosts must say so, other hosts must not claim to be either.
const LINK_LABEL = /^\S[^·]*? · \S/;
const PUBLISHER_OF = { church: '교회', byu: 'BYU' };
// Wikimedia Commons photo licenses the site may show: public domain, CC0, CC BY, CC BY-SA (no NC/ND).
const PHOTO_LICENSE = /^(Public domain|PD(-[\w-]+)?|CC0( 1\.0)?|CC BY(-SA)? \d\.\d( [A-Za-z-]+)?)$/;
// Bare Commons file title (no "File:" prefix); ':' and '/' are legal in titles, #?|[]{}<> are not.
const PHOTO_FILE = /^(?!(File|Image):)[^#?|[\]{}<>]+\.(jpe?g|png|tiff?|webp)$/i;

/**
 * The Church's own temple photo, used on a temple card only where Commons has none (owner ruling 12-18):
 * {source: "church", url: its image on the Church's IIIF host, page: the temple's page, caption}.
 */
export function isChurchPhoto(ph) {
  return isObj(ph) && ph.source === 'church' && typeof ph.url === 'string'
    && /^https:\/\/www\.churchofjesuschrist\.org\/imgs\/[a-z0-9]+\/full\/[^/]+\/0\/default$/.test(ph.url)
    && typeof ph.page === 'string' && /^https:\/\/www\.churchofjesuschrist\.org\/(temples\/details|learn\/historic-sites)\//.test(ph.page) && isStr(ph.caption);
}

/** A photo record {file, author, license, caption} (places; data/temples.json too: tests/temples.test.mjs). */
export function isPhoto(ph) {
  return isObj(ph) && typeof ph.file === 'string' && PHOTO_FILE.test(ph.file)
    && isStr(ph.author) && typeof ph.license === 'string' && PHOTO_LICENSE.test(ph.license) && isStr(ph.caption);
}

/** A Flickr photo under a free license (owner 2026-12-20: beyond Commons): {source, url, page, author, license, caption}. */
export function isFlickrPhoto(ph) {
  return isObj(ph) && ph.source === 'flickr' && typeof ph.url === 'string'
    && /^https:\/\/live\.staticflickr\.com\/\d+\/\d+_[0-9a-f]+_b\.jpg$/.test(ph.url)
    && typeof ph.page === 'string' && /^https:\/\/www\.flickr\.com\/photos\/[^/]+\/\d+\/$/.test(ph.page)
    && isStr(ph.author) && typeof ph.license === 'string' && PHOTO_LICENSE.test(ph.license) && isStr(ph.caption);
}

function checkPhotos(errs, p) {
  if (p.photos === undefined) return;
  if (!Array.isArray(p.photos)) { errs.push(`invalid photos: ${p.id}`); return; }
  if (p.coord === null && p.photos.length) errs.push(`photo on unmapped place: ${p.id}`);
  p.photos.forEach((ph, i) => {
    if (!isPhoto(ph) && !isChurchPhoto(ph) && !isFlickrPhoto(ph)) errs.push(`invalid photo: ${p.id}#${i}`);
  });
}

function checkMedia(errs, owner) {
  if (owner.videos !== undefined) {
    if (!Array.isArray(owner.videos)) errs.push(`invalid videos: ${owner.id}`);
    else owner.videos.forEach((v, i) => {
      const ok = isObj(v) && typeof v.youtubeId === 'string' && YOUTUBE_ID.test(v.youtubeId)
        && isStr(v.title) && isStr(v.channel) && videoKind(v.channel) !== null
        && (v.start === undefined || (Number.isInteger(v.start) && v.start >= 0));
      if (!ok) errs.push(`invalid video: ${owner.id}#${i}`);
    });
  }
  if (owner.links !== undefined) {
    if (!Array.isArray(owner.links)) errs.push(`invalid links: ${owner.id}`);
    else owner.links.forEach((l, i) => {
      let ok = isObj(l) && isStr(l.label) && LINK_LABEL.test(l.label) && typeof l.url === 'string' && /^https:\/\//.test(l.url);
      if (ok) {
        const publisher = l.label.split(' · ')[0];
        const want = PUBLISHER_OF[relatedGroup(l.url)];
        ok = want ? publisher === want : !Object.values(PUBLISHER_OF).includes(publisher);
      }
      if (!ok) errs.push(`invalid link: ${owner.id}#${i}`);
    });
  }
}

const isYear = y => Number.isInteger(y) && y !== 0;

function checkYears(errs, label, year) {
  if (!Array.isArray(year) || year.length !== 2 || !year.every(isYear)) {
    errs.push(`invalid year in ${label}`);
  } else if (year[0] > year[1]) {
    errs.push(`year start after end in ${label}`);
  }
}

/** The sentences of a Korean prose field, each without trailing citations "(…)" and spaces (Task 46). */
export function proseSentences(text) {
  if (typeof text !== 'string') return [];
  return text.split(/(?<=[.!?])\s+/)
    .map(x => x.replace(/(\s*\([^()]*\))+(?=[.!?]?$)/, '').replace(/[.!?]$/, '').trim())
    .filter(x => x.length >= 10);
}

/**
 * Task 46: a place's 역사적 배경 should give context, not retell its events; this check catches only exact-sentence re-entry. Error when the background
 * has a sentence identical (citations aside) to a sentence of an event at that place.
 */
export function backgroundEchoErrors(places, events) {
  const byPlace = new Map();
  for (const e of events) {
    if (!e || typeof e.placeId !== 'string') continue;
    const set = byPlace.get(e.placeId) || new Set();
    for (const s of proseSentences(e.text)) set.add(s);
    byPlace.set(e.placeId, set);
  }
  const errs = [];
  for (const p of places) {
    const set = byPlace.get(p.id);
    if (!set) continue;
    for (const s of proseSentences(p.background)) {
      if (set.has(s)) errs.push(`background repeats an event sentence: ${p.id}: ${s}`);
    }
  }
  return errs;
}

/**
 * Task 52: a 「성도들」 chapter summary must let a reader with no background follow it — who (with a role), what happened and why it
 * mattered — in two to four sentences (the card is small). Quoted words (“…”, "…", ‘…’, 「…」) are taken out before counting, so a
 * quoted sentence ending in "다." is not counted as one of the summary's own. Then this flags:
 * - a missing summary, fewer than two or more than four sentences (counted by the narrative ending "다."). The owner's one-sentence
 *   scene list (old 4-37: "A 가족이 교회를 세워 가고, B 지진이 덮치며, C에는 송수관이 놓인다.") is caught here;
 * - a clause chain: one sentence with three or more "고, / 며," links, i.e. four or more clauses ("…했고, …했고, …했고, …했다."),
 *   whatever the sentence count. Two links (three clauses) are allowed: well-told sentences such as 1-44 and 4-31 use them.
 * A heuristic: it cannot tell whether two clauses are one scene or two, so it only flags the chain, not the subject switch.
 */
const QUOTED = /“[^”]*”|"[^"]*"|‘[^’]*’|「[^」]*」/g;
const SENTENCE_END = /다\.(?=\s|$)/g;
const CLAUSE_LINK = /[고며],\s/g;
export function saintsSummaryErrors(saints) {
  const errs = [];
  for (const c of saints || []) {
    const s = c && c.summary;
    if (typeof s !== 'string' || !s.trim()) { errs.push(`missing summary in saints ${c && c.id}`); continue; }
    const own = s.replace(QUOTED, '“…”');
    const sentences = (own.match(SENTENCE_END) || []).length;
    if (sentences < 2 || sentences > 4) errs.push(`saints ${c.id}: summary has ${sentences} sentences (2–4)`);
    const chained = own.split(/(?<=다\.)\s+/).some(t => (t.match(CLAUSE_LINK) || []).length >= 3);
    if (chained) errs.push(`saints ${c.id}: summary chains 4+ clauses (3+ links) in one sentence — a scene list; give each who, what and why`);
  }
  return errs;
}

export function validate(ds) {
  const errs = [];
  if (!isObj(ds)) return ['invalid dataset'];
  const lists = {};
  for (const key of ['collections', 'places', 'events', 'journeys', 'hymns', 'saints']) {
    if (!Array.isArray(ds[key])) errs.push(`invalid dataset: ${key} is not an array`);
    // Drop malformed entries (reporting each) so later checks can assume objects.
    lists[key] = arr(ds[key]).filter((e, i) => {
      if (isObj(e)) return true;
      errs.push(`invalid entry in ${key}[${i}]`);
      return false;
    });
  }
  const { collections, places, events, journeys, hymns, saints } = lists;

  const collectionIds = new Set(collections.map(c => c.id));
  const placeIds = new Set(places.map(p => p.id));
  const eventIds = new Set(events.map(e => e.id));
  const eventById = new Map(events.map(e => [e.id, e]));
  const journeyIds = new Set(journeys.map(j => j.id));
  const journeyById = new Map(journeys.map(j => [j.id, j]));
  const seen = new Set();
  const receivedSeen = new Map(); // received ref -> event id

  const checkId = id => {
    if (typeof id !== 'string' || id === '') errs.push(`invalid id: ${String(id)}`);
    if (seen.has(id)) errs.push(`duplicate id: ${id}`);
    seen.add(id);
  };
  const checkSources = (id, sources) => {
    if (!Array.isArray(sources) || sources.length === 0) errs.push(`no sources: ${id}`);
    else if (sources.some(x => !x || typeof x.url !== 'string' || !/^https:\/\//.test(x.url))) errs.push(`source url must be https: ${id}`);
  };
  const checkPlace = (pid, kind, id) => {
    if (!placeIds.has(pid)) errs.push(`unknown place: ${pid} in ${kind} ${id}`);
  };
  const checkCollection = (cid, kind, id) => {
    if (!collectionIds.has(cid)) errs.push(`unknown collection: ${cid} in ${kind} ${id}`);
  };
  const checkEnum = (value, allowed, what, id) => {
    if (!allowed.includes(value)) errs.push(`invalid ${what}: ${String(value)} in ${id}`);
  };

  for (const c of collections) checkId(c.id);

  for (const p of places) {
    checkId(p.id);
    checkMedia(errs, p);
    checkPhotos(errs, p);
    errs.push(...verseErrors(p)); // 핵심 구절 (Task 36): 1–2 verses, ≤ 200 chars, a verse ref
    checkSources(p.id, p.sources);
    checkEnum(p.certainty, CERTAINTIES, 'certainty', `place ${p.id}`);
    checkEnum(p.kind, PLACE_KINDS, 'kind', `place ${p.id}`);
    if (p.temple !== undefined && p.temple !== true) errs.push(`invalid temple: ${p.id}`);
    // labelPriority "high": the name wins collisions inside its tier (a core place boxed in by busier neighbours)
    if (p.labelPriority !== undefined && !(p.labelPriority === 'high' && p.coord !== null)) errs.push(`invalid labelPriority: ${p.id}`);
    if (p.minzoom !== undefined && !(Number.isFinite(p.minzoom) && p.minzoom > 0 && p.minzoom <= MAX_MINZOOM)) errs.push(`invalid minzoom: ${p.id}`);
    if (p.minzoom !== undefined && p.coord === null) errs.push(`minzoom on unmapped place: ${p.id}`);
    // seeAlso: other places for the same thing (two traditional sites of one event), shown as 함께 보기
    if (p.seeAlso !== undefined && !(Array.isArray(p.seeAlso) && p.seeAlso.every(id => typeof id === 'string' && id !== p.id))) errs.push(`invalid seeAlso: ${p.id}`);
    // collection: a place no item names yet, listed under the scripture whose official map features it
    // (query.js listedOnItsOwn) — an event or journey collection, as on the place cards' 경전 row
    if (p.collection !== undefined && !(['ot', 'nt', 'bom', 'history'].includes(p.collection) && collectionIds.has(p.collection))) errs.push(`invalid place collection: ${p.id}`);
    if (p.temple === true && p.kind === 'temple') errs.push(`temple badge on a temple: ${p.id}`);
    // templeId: the temple of today (data/temples.json; tests/temples.test.mjs checks the id is there) the
    // badge stands for — its own marker replaces the badge while the 「성전」 layer is on (js/map/places.js) — or
    // that a place of kind "temple" is (the layer then leaves that temple out: core/temples.js templeStandIns)
    if (p.templeId !== undefined && !((p.temple === true || p.kind === 'temple') && typeof p.templeId === 'string' && p.templeId)) errs.push(`invalid templeId: ${p.id}`);
    // Task 66: no temple badge on the map any more — a mapped place keeps `temple` only for its temple of today
    // (templeId); the temple of old is a place of its own (kind "temple" with `years`)
    if (p.temple === true && p.coord !== null && !p.templeId) errs.push(`temple badge without templeId: ${p.id}`);
    // a temple of old: years [built, destroyed | null] (BC negative), its collection (the colour and the glyph),
    // `site` (a place id: the temples on one site show one at a time), yearsCirca (the first year approximate)
    // and yearsNote (how the years are known)
    if (p.years !== undefined) {
      const y = p.years;
      const ok = Array.isArray(y) && y.length === 2 && Number.isInteger(y[0]) && y[0] !== 0
        && (y[1] === null || (Number.isInteger(y[1]) && y[1] !== 0 && y[1] >= y[0]));
      if (!ok) errs.push(`invalid years: ${p.id}`);
      if (p.kind !== 'temple' || p.templeId !== undefined) errs.push(`years only on a temple of old: ${p.id}`);
      if (!['ot', 'nt', 'history'].includes(p.collection)) errs.push(`temple of old needs its collection: ${p.id}`);
      if (!(typeof p.yearsNote === 'string' && p.yearsNote.trim())) errs.push(`temple of old needs yearsNote: ${p.id}`);
    }
    if (p.yearsCirca !== undefined && !(p.yearsCirca === true && p.years !== undefined)) errs.push(`invalid yearsCirca: ${p.id}`);
    if (p.yearsNote !== undefined && p.years === undefined) errs.push(`yearsNote without years: ${p.id}`);
    if (p.site !== undefined && !(p.years !== undefined && typeof p.site === 'string' && placeIds.has(p.site) && p.site !== p.id)) errs.push(`invalid site: ${p.id}`);
    if (p.coord !== null && !isCoord(p.coord)) errs.push(`invalid coord in place ${p.id}`);
    if (p.certainty === 'unknown' && p.coord !== null) errs.push(`unknown certainty must have null coord: ${p.id}`);
    if (p.certainty !== 'unknown' && p.coord === null) errs.push(`null coord requires unknown certainty: ${p.id}`);
    // 학자들의 여러 제안 (Task 23): text only, on unmapped places, two models at least, BYU/기타 sources.
    errs.push(...proposalErrors(p));
    if (p.modern !== undefined) {
      const m = p.modern;
      const ok = isObj(m) && isStr(m.nameKo) && isStr(m.country)
        && (m.nameEn === undefined || typeof m.nameEn === 'string')
        && (m.note === undefined || typeof m.note === 'string');
      if (!ok) errs.push(`invalid modern: ${p.id}`);
      if (p.coord === null) errs.push(`modern on unknown place: ${p.id}`);
    }
  }

  for (const p of places) for (const id of arr(p.seeAlso)) if (!placeIds.has(id)) errs.push(`unknown place: ${id} in seeAlso of ${p.id}`);
  errs.push(...altNameErrors(places));

  for (const e of events) {
    checkId(e.id);
    checkMedia(errs, e);
    checkSources(e.id, e.sources);
    // placeId null: the text records the event but names no place (e.g. 아브 3) — listed under 위치 미상, never
    // on the map. Such an event must carry the refs that say so.
    if (e.placeId === null) {
      if (!(Array.isArray(e.refs) && e.refs.length && e.refs.every(isStr))) errs.push(`unplaced event needs refs: ${e.id}`);
    } else checkPlace(e.placeId, 'event', e.id);
    checkCollection(e.collection, 'event', e.id);
    // relatedPlaceIds: places the event is about but did not happen at (구스 for the eunuch met on the road
    // to 가사); the event stays pinned at placeId and shows on those places' cards as a related event
    if (e.relatedPlaceIds !== undefined) {
      const r = e.relatedPlaceIds;
      if (!(Array.isArray(r) && r.length && r.every(isStr) && new Set(r).size === r.length && !r.includes(e.placeId))) errs.push(`invalid relatedPlaceIds: ${e.id}`);
      else for (const id of r) checkPlace(id, 'related places of event', e.id);
    }
    if (e.year !== null) checkYears(errs, `event ${e.id}`, e.year); // null = undated event
    errs.push(...chronoErrors(`event ${e.id}`, e));
    // received (Task 31): D&C sections whose heading says they were received here — {ref, date, where?} in the
    // heading's words; every one is also a ref of the event (whole or a verse of it). No `where` when unplaced.
    if (e.received !== undefined) {
      if (!Array.isArray(e.received) || !e.received.length) errs.push(`invalid received: ${e.id}`);
      for (const r of arr(e.received)) {
        const ok = isObj(r) && isReceivedRef(r.ref) && isStr(r.date) && (r.where === undefined || isStr(r.where))
          && (r.note === undefined || isStr(r.note));
        if (!ok) { errs.push(`invalid received: ${e.id}`); continue; }
        // one place and date per section, across all events
        if (receivedSeen.has(r.ref)) errs.push(`received ref twice: ${r.ref} in ${receivedSeen.get(r.ref)} and ${e.id}`);
        else receivedSeen.set(r.ref, e.id);
        if (e.placeId !== null && r.where === undefined) errs.push(`received needs where: ${r.ref} in ${e.id}`);
        if (!arr(e.refs).some(x => x === r.ref || String(x).startsWith(`${r.ref}:`))) errs.push(`received not in refs: ${r.ref} in ${e.id}`);
        if (e.placeId === null && r.where !== undefined) errs.push(`received where on unplaced event: ${e.id}`);
      }
    }
  }

  for (const j of journeys) {
    checkId(j.id);
    checkMedia(errs, j);
    checkSources(j.id, j.sources);
    checkCollection(j.collection, 'journey', j.id);
    if (j.year !== null) checkYears(errs, `journey ${j.id}`, j.year); // null = undated (e.g. the Jaredites)
    errs.push(...chronoErrors(`journey ${j.id}`, j));
    checkEnum(j.certainty, CERTAINTIES, 'certainty', `journey ${j.id}`);
    if (j.view !== undefined) checkEnum(j.view, VIEWS, 'view', `journey ${j.id}`);
    // Journey-level refs: the scripture that occasioned the whole trip (e.g. D&C 118 for the Twelve's mission).
    if (j.refs !== undefined && !(Array.isArray(j.refs) && j.refs.every(isStr))) errs.push(`invalid refs: journey ${j.id}`);
    // related: other journeys over the same ground (e.g. 아브라함서 and 창세기 tellings of Abraham's journey).
    if (j.related !== undefined && !(Array.isArray(j.related) && j.related.every(id => journeyIds.has(id) && id !== j.id))) {
      errs.push(`invalid related: journey ${j.id}`);
    }
    // dates (Task 17): [start, end] as "YYYY-MM-DD" or "YYYY-MM", within the journey's years; duration: a stated
    // length ("약 6개월") shown as written. Either gives the header its duration.
    if (j.dates !== undefined) {
      const d = Array.isArray(j.dates) && j.dates.length === 2 ? j.dates.map(parseJourneyDate) : [];
      const yearsOk = !Array.isArray(j.year) || d.every(x => x && x.y >= j.year[0] && x.y <= j.year[1]);
      if (!(d.length === 2 && d.every(Boolean) && yearsOk && j.dates[0] <= j.dates[1])) errs.push(`invalid dates: journey ${j.id}`);
    }
    if (j.duration !== undefined && !isStr(j.duration)) errs.push(`invalid duration: journey ${j.id}`);
    // distance: a length the text or sources state, shown as written instead of the drawn line's length;
    // null: they state only part of the way, so no length is shown
    if (j.distance !== undefined && j.distance !== null && !isStr(j.distance)) errs.push(`invalid distance: journey ${j.id}`);
    // orderApproximate (Task 17): the sources do not fix the order of the stops (the Gospels differ).
    if (j.orderApproximate !== undefined && j.orderApproximate !== true) errs.push(`invalid orderApproximate: journey ${j.id}`);
    // alternates (Task 17): other routes scholars propose, drawn faint and never played.
    if (j.alternates !== undefined) {
      if (!Array.isArray(j.alternates) || !j.alternates.length) errs.push(`invalid alternates: journey ${j.id}`);
      arr(j.alternates).forEach((a, k) => {
        const ok = isObj(a) && isStr(a.nameKo) && Array.isArray(a.coords) && a.coords.length >= 2 && a.coords.every(isCoord)
          && (a.note === undefined || isStr(a.note));
        if (!ok) errs.push(`invalid alternate: ${j.id}#${k}`);
        else checkSources(`${j.id}#alt${k}`, a.sources);
      });
    }
    if (!Array.isArray(j.stops)) errs.push(`invalid stops in journey ${j.id}`);
    arr(j.stops).forEach((s, i) => {
      if (!isObj(s)) { errs.push(`invalid stop ${i} in journey ${j.id}`); return; }
      checkPlace(s.placeId, 'journey', j.id);
      if (s.eventId !== undefined && !eventIds.has(s.eventId)) errs.push(`unknown event: ${s.eventId} in journey ${j.id}`);
      if (s.certainty !== undefined) checkEnum(s.certainty, CERTAINTIES, 'certainty', `stop ${i} of journey ${j.id}`);
      if (s.via !== undefined && !(Array.isArray(s.via) && s.via.every(isCoord))) errs.push(`invalid via: ${j.id}#${i}`);
      if (s.mode !== undefined && !MODES.includes(s.mode)) errs.push(`invalid mode: ${j.id}#${i}`);
      if (s.legOf !== undefined) {
        const err = legOfError(j, i, journeyById);
        if (err) errs.push(`invalid legOf: ${j.id}#${i} (${err})`);
      }
      if (s.legNote !== undefined && typeof s.legNote !== 'string') errs.push(`invalid legNote: ${j.id}#${i}`);
      // Schematic legs: text-given duration ("8일"), a short verbatim quote and its reference.
      for (const k of ['duration', 'legQuote', 'legRef']) {
        if (s[k] !== undefined && !isStr(s[k])) errs.push(`invalid ${k}: ${j.id}#${i}`);
      }
      if (s.legDisputed !== undefined && typeof s.legDisputed !== 'boolean') errs.push(`invalid legDisputed: ${j.id}#${i}`);
      // legApproximate: the way to the next stop is not in the sources; drawn dashed (no last stop: no leg)
      if (s.legApproximate !== undefined && (s.legApproximate !== true || i === arr(j.stops).length - 1)) errs.push(`invalid legApproximate: ${j.id}#${i}`);
      if (s.refs !== undefined && !(Array.isArray(s.refs) && s.refs.every(isStr))) errs.push(`invalid refs: ${j.id}#${i}`);
      if (s.modes !== undefined) {
        // One mode per span: [stop, ...via, next stop], or [stop, ...via] for the last stop's open leg.
        const spans = (Array.isArray(s.via) ? s.via.length : 0) + (i === j.stops.length - 1 ? 0 : 1);
        const ok = Array.isArray(s.modes) && s.modes.length === spans && spans > 0 && s.modes.every(m => MODES.includes(m));
        if (!ok) errs.push(`invalid modes: ${j.id}#${i}`);
      }
      // vehicle (Task 61): one of VEHICLES, or one per mode run, each fitting its run's mode
      if (s.vehicle !== undefined) {
        const last = i === arr(j.stops).length - 1;
        const err = last && !(Array.isArray(s.via) && s.via.length) ? 'no leg' : vehicleError(s, legModeRuns(s, { open: last }));
        if (err) errs.push(`invalid vehicle: ${j.id}#${i} (${err})`);
      }
    });
  }

  for (const h of hymns) {
    checkId(h.id);
    checkSources(h.id, h.sources);
    if (h.url !== undefined && !isChurchUrl(h.url)) errs.push(`invalid url in hymn ${h.id}`);
    checkMedia(errs, h);
    if (!Array.isArray(h.places)) errs.push(`invalid places in hymn ${h.id}`);
    arr(h.places).forEach((hp, i) => {
      if (!isObj(hp)) { errs.push(`invalid place entry ${i} in hymn ${h.id}`); return; }
      checkPlace(hp.placeId, 'hymn', h.id);
      checkEnum(hp.kind, HYMN_KINDS, 'kind', `hymn ${h.id}`);
      // Task 54: a link shows inside its event (same place) and takes its era; one with no event names its era
      if (hp.era !== undefined) checkEnum(hp.era, ERAS, 'era', `hymn ${h.id}`);
      if (hp.eventId !== undefined) {
        const e = eventById.get(hp.eventId);
        if (!e) errs.push(`unknown event: ${hp.eventId} in hymn ${h.id}`);
        else if (e.placeId !== hp.placeId) errs.push(`hymn ${h.id}: event ${hp.eventId} is not at ${hp.placeId}`);
        else if (hp.era !== undefined && hp.era !== e.collection) errs.push(`hymn ${h.id}: era ${hp.era} differs from event ${hp.eventId}`);
        if (hp.year !== undefined) errs.push(`hymn ${h.id}: a link to event ${hp.eventId} takes the event's years`);
      } else {
        // the year the hymn was written, sung or inspired here: the year filter needs it (review fix, Task 54)
        checkYears(errs, `hymn ${h.id} at ${hp.placeId}`, hp.year);
      }
    });
    const n = h.numbers;
    if (n !== undefined && !(isObj(n) && Object.entries(n).every(([k, v]) => ['ko', 'hfhc', 'en'].includes(k) && Number.isInteger(v) && v > 0))) errs.push(`invalid numbers in hymn ${h.id}`);
  }

  for (const c of saints) {
    checkId(c.id);
    checkSources(c.id, c.sources);
    checkYears(errs, `saints ${c.id}`, c.year);
    if (!Array.isArray(c.placeIds)) errs.push(`invalid placeIds in saints ${c.id}`);
    for (const pid of arr(c.placeIds)) checkPlace(pid, 'saints', c.id);
    // Task 54: the 교회 역사 events whose own sources cite the chapter; it shows inside them
    if (c.eventIds !== undefined && !Array.isArray(c.eventIds)) errs.push(`invalid eventIds in saints ${c.id}`);
    for (const eid of arr(c.eventIds)) {
      const e = eventById.get(eid);
      if (!e) errs.push(`unknown event: ${eid} in saints ${c.id}`);
      else if (e.collection !== 'history') errs.push(`saints ${c.id}: event ${eid} is not 교회 역사`);
    }
  }

  // 후기의 선지자 (Task 34): optional list; every id it names must exist.
  // People (F3): every id a person names must exist; the groups point at people.
  const personById = new Map((ds.people || []).map(p => [p && p.id, p]));
  errs.push(...personErrors(ds.people, { eventIds, journeyIds }));
  if (ds.prophets !== undefined) errs.push(...prophetErrors(ds.prophets, { placeIds, personById }));
  // 여성들의 이야기 (Task 35): optional list; each points at a person.
  if (ds.women !== undefined) errs.push(...womenErrors(ds.women, { collectionIds, personById }));
  // Collections by era (Task 44): no `pgp` / `dc` collection; PGP-grounded items sit in their era.
  errs.push(...collectionRuleErrors({ collections, events, journeys }));
  // Task 46: the background is context; the story is told once, in the event.
  errs.push(...backgroundEchoErrors(places, events));
  errs.push(...saintsSummaryErrors(saints));

  return errs;
}

const ALT_KEYS = new Set(['name', 'refs', 'note', 'kind']);
/**
 * altNames: [{name, refs, note?}], the other names scripture gives the same place (가다라 for 거라사인의 땅,
 * 마 8:28). Each name is non-empty, used once in the whole data, never its own nameKo, another place's nameKo
 * only with a note that tells them apart, and has 1+ references that parse (a verse that gives the name);
 * note, when present, is non-empty text; kind, when present, is "nearby" (a neighbour the passage names
 * with it, shown apart on the card).
 */
export function altNameErrors(places) {
  const errs = [];
  const names = new Set(places.map(p => p.nameKo));
  const seen = new Map();
  for (const p of places) {
    if (p.altNames === undefined) continue;
    if (!(Array.isArray(p.altNames) && p.altNames.length)) { errs.push(`invalid altNames: ${p.id}`); continue; }
    for (const a of p.altNames) {
      const name = a && typeof a.name === 'string' ? a.name.trim() : '';
      if (!a || typeof a !== 'object' || !name || name !== a.name || Object.keys(a).some(k => !ALT_KEYS.has(k))) { errs.push(`invalid altName in ${p.id}`); continue; }
      if (seen.has(name)) errs.push(`altName used twice: ${name} (${seen.get(name)}, ${p.id})`);
      seen.set(name, p.id);
      // its own name never; another place's name only with a note that tells the two apart (살렘: 시 76:2's
      // Jerusalem, not 매사추세츠주 살렘)
      if (name === p.nameKo) errs.push(`altName is its own name: ${name} in ${p.id}`);
      else if (names.has(name) && a.note === undefined) errs.push(`altName is a place name without a note: ${name} in ${p.id}`);
      if (!(Array.isArray(a.refs) && a.refs.length && a.refs.every(r => typeof r === 'string' && parseScriptureRef(r)))) errs.push(`altName needs refs that parse: ${name} in ${p.id}`);
      if (a.note !== undefined && !(typeof a.note === 'string' && a.note.trim())) errs.push(`invalid altName note: ${name} in ${p.id}`);
      // kind "nearby": a neighbouring place named in the same passage (엘라 골짜기 by 아세가), not another name
      if (a.kind !== undefined && a.kind !== 'nearby') errs.push(`invalid altName kind: ${name} in ${p.id}`);
    }
  }
  return errs;
}
