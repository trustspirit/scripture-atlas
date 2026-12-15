// Pure URL/format helpers (no DOM).

const COMMONS = 'https://commons.wikimedia.org/wiki';

export function commonsThumbUrl(file, width) {
  return `${COMMONS}/Special:FilePath/${encodeURIComponent(file)}?width=${width}`;
}

/**
 * Commons imageinfo API query for a thumbnail `width` px wide. It answers with CORS (origin=*), and the
 * thumbnail it names (upload.wikimedia.org) does too, so the photo can be loaded with crossorigin and
 * cached by the service worker as a normal response — Special:FilePath's redirects carry no CORS headers.
 */
export function commonsInfoUrl(file, width) {
  const q = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', redirects: '1',
    prop: 'imageinfo', iiprop: 'url', iiurlwidth: String(width), titles: `File:${file}`, origin: '*',
  });
  return `https://commons.wikimedia.org/w/api.php?${q}`;
}

/** The thumbnail URL from a commonsInfoUrl() answer, or null (missing file, no image info). */
export function thumbFromInfo(json) {
  const page = json && json.query && Array.isArray(json.query.pages) ? json.query.pages[0] : null;
  const info = page && Array.isArray(page.imageinfo) ? page.imageinfo[0] : null;
  const url = info && (info.thumburl || info.url);
  return typeof url === 'string' && /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(url) ? url : null;
}

export function commonsPageUrl(file) {
  return `${COMMONS}/File:${encodeURIComponent(file)}`;
}

export function googleMapsUrl([lng, lat]) {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

/** Google Maps satellite view centred on [lng, lat]; zoom is rounded and clamped to 3-20. */
export function googleSatelliteUrl([lng, lat], zoom = 16) {
  const z = Math.min(20, Math.max(3, Math.round(zoom)));
  const r = (v) => Math.round(v * 1e6) / 1e6;
  return `https://www.google.com/maps/@?api=1&map_action=map&center=${r(lat)},${r(lng)}&zoom=${z}&basemap=satellite`;
}

/** One year as "BC 2000" / "AD 46" / "1834" (AD only below 1000); '' for missing or non-finite values. */
export function formatSingleYear(y) {
  if (y == null || !Number.isFinite(y)) return '';
  return y < 0 ? `BC ${-y}` : y < 1000 ? `AD ${y}` : String(y);
}

/** Year range as "BC 1446년경", "30–33년", "BC 4–AD 30년". Years are integers, BC negative. */
export function formatYear(year, circa = false) {
  if (!year) return '연대 미상';
  const [a, b] = year;
  let text;
  if (a === b) text = formatSingleYear(a);
  else if (a < 0 && b < 0) text = `BC ${-a}–${-b}`;
  else if (a > 0 && b > 0) text = `${a}–${b}`;
  else text = `${formatSingleYear(a)}–${formatSingleYear(b)}`;
  return `${text}${circa ? '년경' : '년'}`;
}

const PHOTO_WIDTHS = [400, 800, 1200];

/** Commons thumbnail width for a frame `cssPx` wide at `dpr`: the smallest of 400/800/1200 that covers it. */
export function photoWidth(cssPx, dpr = 1) {
  const need = Math.max(0, cssPx || 0) * (dpr > 0 ? dpr : 1);
  return PHOTO_WIDTHS.find(w => w >= need) || PHOTO_WIDTHS[PHOTO_WIDTHS.length - 1];
}
