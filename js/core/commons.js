// Pure URL/format helpers (no DOM).

const COMMONS = 'https://commons.wikimedia.org/wiki';

export function commonsThumbUrl(file, width) {
  return `${COMMONS}/Special:FilePath/${encodeURIComponent(file)}?width=${width}`;
}

export function commonsPageUrl(file) {
  return `${COMMONS}/File:${encodeURIComponent(file)}`;
}

export function googleMapsUrl([lng, lat]) {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

/** One year as "BC 2000" / "AD 46"; '' for missing or non-finite values. */
export function formatSingleYear(y) {
  if (y == null || !Number.isFinite(y)) return '';
  return y < 0 ? `BC ${-y}` : `AD ${y}`;
}

/** Year range as "BC 1446년경", "30–33년", "BC 4–AD 30년". Years are integers, BC negative. */
export function formatYear([a, b], circa = false) {
  let text;
  if (a === b) text = formatSingleYear(a);
  else if (a < 0 && b < 0) text = `BC ${-a}–${-b}`;
  else if (a > 0 && b > 0) text = `${a}–${b}`;
  else text = `${formatSingleYear(a)}–${formatSingleYear(b)}`;
  return `${text}${circa ? '년경' : '년'}`;
}
