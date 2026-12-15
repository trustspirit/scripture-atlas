// Era overlays (Task 32): approximate ancient boundaries, one set per era, shown faintly under the routes.
// Pure logic (no DOM, no map): which era's boundaries go with what the reader is looking at.
// The geometry lives in data/overlays/eras.json and is fetched only when the overlay is first turned on.
import { MIN_YEAR, MAX_YEAR } from './era.js';

export const ERA_OVERLAY_URL = 'data/overlays/eras.json';

/** 'auto': follow the selected journey / the ruler; otherwise an era id picked in the layers popover. */
export const AUTO = 'auto';

/** Years both ranges share (0 for ranges that only touch; negative when they are apart). */
export function overlap([a, b], [c, d]) {
  return Math.min(b, d) - Math.max(a, c);
}

/**
 * The years the reader is looking at: the selected journey's years, else the ruler's range (open ends
 * clamped to the ruler), else null (whole ruler, nothing narrowed).
 */
export function eraFocus({ selectedJourneyId, yearRange } = {}, journeyById = new Map()) {
  const j = selectedJourneyId ? journeyById.get(selectedJourneyId) : null;
  if (j && j.year) return [j.year[0], j.year[1]];
  if (yearRange) {
    const a = Number.isFinite(yearRange[0]) ? yearRange[0] : MIN_YEAR;
    const b = Number.isFinite(yearRange[1]) ? yearRange[1] : MAX_YEAR;
    return [Math.min(a, b), Math.max(a, b)];
  }
  return null;
}

/**
 * The era whose years share the most with `focus` ([start, end]); ties go to the era whose middle is
 * nearer the focus's middle. Null when no era touches the focus (e.g. the patriarchs or the Restoration).
 */
export function pickEra(eras, focus) {
  if (!focus) return null;
  const mid = (r) => (r[0] + r[1]) / 2;
  let best = null;
  let bestO = -1;
  let bestD = Infinity;
  for (const e of eras) {
    const o = overlap(e.year, focus);
    if (o < 0) continue;
    const d = Math.abs(mid(e.year) - mid(focus));
    if (o > bestO || (o === bestO && d < bestD)) { best = e; bestO = o; bestD = d; }
  }
  return best ? best.id : null;
}

/** The era to draw: the reader's own pick, or the one that goes with the current focus ('auto'). */
export function activeEra(eras, choice, state, journeyById) {
  if (choice && choice !== AUTO) return eras.some(e => e.id === choice) ? choice : null;
  return pickEra(eras, eraFocus(state, journeyById));
}
