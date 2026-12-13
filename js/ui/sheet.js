// Mobile bottom-sheet height. The level is mirrored on <html> so CSS can size the sheet.
export const SHEET_LEVELS = ['peek', 'half', 'full'];
const MOBILE_MQ = '(max-width: 899px)';

export function getSheet() {
  return document.documentElement.dataset.sheet || 'half';
}

export function setSheet(level) {
  if (!SHEET_LEVELS.includes(level)) return;
  document.documentElement.dataset.sheet = level;
}

export const isMobile = () => window.matchMedia(MOBILE_MQ).matches;

export function onMobileChange(fn) {
  window.matchMedia(MOBILE_MQ).addEventListener('change', fn);
}
