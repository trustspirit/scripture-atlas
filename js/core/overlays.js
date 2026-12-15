// Era overlays (Task 32): approximate ancient boundaries, one set per era, shown faintly under the routes.
// Pure logic (no DOM, no map): which era's boundaries go with what the reader is looking at.
// The geometry lives in data/overlays/eras.json and is fetched only when the overlay is first turned on.
import { MIN_YEAR, MAX_YEAR } from './era.js';
import { isSchematicJourney } from './schematic.js';

export const ERA_OVERLAY_URL = 'data/overlays/eras.json';

/** 'auto': follow the selected journey / the ruler; otherwise an era id picked in the layers popover. */
export const AUTO = 'auto';

/** Years both ranges share (0 for ranges that only touch; negative when they are apart). */
export function overlap([a, b], [c, d]) {
  return Math.min(b, d) - Math.max(a, c);
}

/**
 * Era hints for journeys the scriptures leave undated: the time of the Judges and Ruth goes with the
 * twelve tribes' lands (the land divided under Joshua, before the kingdom). A journey may also carry its
 * own `era` field, which wins. Any other undated journey gets no automatic overlay.
 */
export const ERA_HINTS = Object.freeze({
  'ot-gideon': 'tribes',
  'ot-ruth': 'tribes',
  'ot-samuel-circuit': 'tribes',
  'ot-ark-journey': 'tribes',
});

/**
 * What the reader is looking at:
 * - a selected journey: {era} when undated (its hint, or null: no overlay; never the ruler), {years, journey}
 *   when dated; a schematic (Book of Mormon plate) journey has no place on the map, so it gets {era: null};
 * - else the ruler's range as {years} (open ends clamped to the ruler);
 * - else null (whole ruler, nothing narrowed).
 */
export function eraFocus({ selectedJourneyId, yearRange } = {}, journeyById = new Map()) {
  const j = selectedJourneyId ? journeyById.get(selectedJourneyId) : null;
  if (j) {
    if (isSchematicJourney(j)) return { era: null };
    if (!j.year) return { era: j.era || ERA_HINTS[j.id] || null };
    return { years: [j.year[0], j.year[1]], journey: true };
  }
  if (yearRange) {
    const a = Number.isFinite(yearRange[0]) ? yearRange[0] : MIN_YEAR;
    const b = Number.isFinite(yearRange[1]) ? yearRange[1] : MAX_YEAR;
    return { years: [Math.min(a, b), Math.max(a, b)] };
  }
  return null;
}

/**
 * The era whose years share the most with `years` ([start, end]); ties go to the era whose middle is
 * nearer. Null when no era touches them (e.g. the patriarchs or the Restoration). With `minShare`, the
 * winner must also cover at least that share of `years` (a journey that only grazes an era, like the
 * Exodus's last three years against the tribes' allotment, gets none).
 */
export function pickEra(eras, years, { minShare = 0 } = {}) {
  if (!years) return null;
  const mid = (r) => (r[0] + r[1]) / 2;
  const span = years[1] - years[0];
  let best = null;
  let bestO = -1;
  let bestD = Infinity;
  for (const e of eras) {
    const o = overlap(e.year, years);
    if (o < 0) continue;
    const d = Math.abs(mid(e.year) - mid(years));
    if (o > bestO || (o === bestO && d < bestD)) { best = e; bestO = o; bestD = d; }
  }
  if (best && span > 0 && bestO < minShare * span) return null;
  return best ? best.id : null;
}

/** The era for a focus from eraFocus: its hint, else the era its years fall in (a journey must sit mostly in it). */
export function eraForFocus(eras, focus) {
  if (!focus) return null;
  if ('era' in focus) return eras.some(e => e.id === focus.era) ? focus.era : null;
  return pickEra(eras, focus.years, { minShare: focus.journey ? 0.5 : 0 });
}

/** The era to draw: the reader's own pick, or the one that goes with the current focus ('auto'). */
export function activeEra(eras, choice, state, journeyById) {
  if (choice && choice !== AUTO) return eras.some(e => e.id === choice) ? choice : null;
  return eraForFocus(eras, eraFocus(state, journeyById));
}
