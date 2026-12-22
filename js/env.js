// The browser environment the views adapt to, in one place: the phone layout (core/sheet.js MOBILE_MQ, the
// same query the CSS phone blocks use) and reduced motion. Shared by js/map and js/ui (so it sits above both,
// not inside ui: the map layer never imports the ui). js/core stays free of it — its rules take these as
// arguments.
import { MOBILE_MQ, TABLET_MQ } from './core/sheet.js';

export { MOBILE_MQ };

/** Phone layout: map + bottom sheet + list drawer. */
export const isMobile = () => window.matchMedia(MOBILE_MQ).matches;

/** Tablet layout: an open card folds the index to its rail. */
export const isTablet = () => window.matchMedia(TABLET_MQ).matches;

/** Calls `fn` whenever the phone layout starts or ends. */
export function onMobileChange(fn) {
  window.matchMedia(MOBILE_MQ).addEventListener('change', fn);
}

/** The reader asked for reduced motion: jumps and cross-fades instead of eases, flights and slides. */
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The primary pointer is a finger (wider hit tolerance on the map). */
export const coarsePointer = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
