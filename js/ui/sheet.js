// Mobile bottom-sheet height. The level is mirrored on <html> so CSS can size the sheet.
import { cutHeight } from '../core/related.js';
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

/**
 * Sets the half-height sheet (`--half-h`) so its bottom edge cuts through a block of `scroller`
 * instead of landing on a block boundary. Clears it when there is no scroller or the sheet is not half.
 */
export function fitSheetCut(sheet, scroller) {
  if (!sheet) return;
  sheet.style.removeProperty('--half-h');
  if (!scroller || !scroller.isConnected || !isMobile() || getSheet() !== 'half' || scroller.scrollTop > 0) return;
  const base = Math.round(window.innerHeight * 0.46);
  const offset = scroller.getBoundingClientRect().top - sheet.getBoundingClientRect().top;
  const cue = scroller.querySelector(':scope > .cue');
  const visible = base - offset - (cue ? cue.offsetHeight : 0);
  const sTop = scroller.getBoundingClientRect().top;
  const blocks = scroller.querySelectorAll(':scope > *:not(.cue):not(.snav), .pc-intro > *, .pc-ev, .vid, .stops > li, .pc-sec > *');
  const bounds = [];
  for (const b of blocks) {
    const r = b.getBoundingClientRect();
    if (!r.height) continue;
    bounds.push(Math.round(r.top - sTop), Math.round(r.bottom - sTop));
  }
  // Buttons (e.g. 여정 재생) are never cut through or hidden under the cue.
  const avoid = [];
  for (const c of scroller.querySelectorAll('button:not(.cue):not(.snav__chip), a.vid__yt, .vid__frame')) {
    const r = c.getBoundingClientRect();
    if (r.height && r.top - sTop < visible + 200) avoid.push([Math.round(r.top - sTop), Math.round(r.bottom - sTop)]);
  }
  const fitted = cutHeight(visible, [...new Set(bounds)].sort((a, b) => a - b), { gap: 36, max: visible + 96, avoid });
  if (fitted !== visible) sheet.style.setProperty('--half-h', `${base + fitted - visible}px`);
}
