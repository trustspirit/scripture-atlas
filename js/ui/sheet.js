// Mobile bottom-sheet height. The level is mirrored on <html> so CSS can position the
// journey player directly above the sheet (--sheet-h).
export const SHEET_LEVELS = ['peek', 'half', 'full'];

export function getSheet() {
  return document.documentElement.dataset.sheet || 'peek';
}

export function setSheet(level) {
  if (!SHEET_LEVELS.includes(level)) return;
  document.documentElement.dataset.sheet = level;
  const sidebar = document.getElementById('sidebar');
  if (sidebar) sidebar.dataset.sheet = level;
}

export const isMobile = () => window.matchMedia('(max-width: 899px)').matches;
