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

// Widths Wikimedia renders thumbnails at (the API itself answers with these: 800 → 960px).
export const THUMB_BUCKETS = [250, 330, 500, 960, 1280, 1920];

/** The rendered thumbnail width for a wanted `width`: the smallest standard width that covers it. */
export function thumbBucket(width) {
  return THUMB_BUCKETS.find(b => b >= width) || THUMB_BUCKETS[THUMB_BUCKETS.length - 1];
}

/**
 * The thumbnail URL without asking the API first (final review I2): Commons stores a file under the first
 * one and two hex digits of the MD5 of its name (`hash`, "9/91", written into data/core.json by
 * scripts/lib/core-data.mjs). Only for JPEG and PNG, whose thumbnails keep the name; null otherwise.
 * A file narrower than the bucket has no such thumbnail: the caller falls back to commonsInfoUrl().
 */
export function commonsDirectThumb(file, hash, width) {
  if (typeof file !== 'string' || !/^[0-9a-f]\/[0-9a-f]{2}$/.test(hash || '') || !/\.(jpe?g|png)$/i.test(file)) return null;
  const name = encodeURIComponent(file.replace(/ /g, '_'));
  return `https://thumb.wikimedia.org/wikipedia/commons/thumb/${hash}/${name}/${thumbBucket(width)}px-${name}`;
}

/**
 * The Church's own photo of a temple (the picture on its page at churchofjesuschrist.org/temples/details/…),
 * served by the Church's IIIF image host: `url` is ".../imgs/<id>/full/<size>/0/default", asked here at
 * `width` px wide. Null for any other URL. Hotlinked only, never copied (owner ruling 12-18).
 */
export function churchPhotoUrl(url, width) {
  const m = /^(https:\/\/www\.churchofjesuschrist\.org\/imgs\/[a-z0-9]+\/full\/)[^/]+(\/0\/default)$/.exec(url || '');
  return m ? `${m[1]}${Math.round(width)}%2C${m[2]}` : null;
}

// The Church's image host serves a temple photo no wider than the original (Seoul's is 1033 px: 1280 is a 400),
// and every one of the 55 at 960: the widths asked for, largest first, the next one tried when one fails.
const CHURCH_WIDTHS = [960, 500, 330];

/** The widths to ask the Church's image host for a frame needing `width` px: at most 960, then the smaller ones to fall back to. */
export function churchPhotoWidths(width) {
  const first = Math.min(Math.max(1, Math.round(width) || 0), CHURCH_WIDTHS[0]);
  return [first, ...CHURCH_WIDTHS.filter(w => w < first)];
}

// Flickr's sizes by their URL suffix (n 320, z 640, b 1024 px on the long side): every photo has these three.
const FLICKR_SIZES = [[320, 'n'], [640, 'z'], [1024, 'b']];
const FLICKR_URL = /^(https:\/\/live\.staticflickr\.com\/\d+\/\d+_[0-9a-f]+_)[a-z]\.jpg$/;

/** The Flickr image URLs to try for a frame needing `width` px: the smallest size that fills it, then the smaller ones. */
export function flickrPhotoSrcs(url, width) {
  const m = FLICKR_URL.exec(url || '');
  if (!m) return [];
  const i = FLICKR_SIZES.findIndex(([w]) => w >= width);
  const from = i < 0 ? FLICKR_SIZES.length - 1 : i;
  return FLICKR_SIZES.slice(0, from + 1).reverse().map(([, s]) => `${m[1]}${s}.jpg`);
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

/** A ruler range [from, to] (either end may be open) as "BC 1313 – 오늘날"; the whole span when null. */
export function rangeLabel(range) {
  if (!range) return 'BC 2100 – 오늘날';
  const [a, b] = range;
  const lo = Number.isFinite(a) ? formatSingleYear(a) : '처음';
  const hi = Number.isFinite(b) ? formatSingleYear(b) : '오늘날';
  return `${lo} – ${hi}`;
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

// Widths Commons renders (THUMB_BUCKETS), from the 330 a player thumbnail needs to the 1280 a wide card
// on a 2x screen needs: asking for another width only makes Commons send the next bucket up.
const PHOTO_WIDTHS = [330, 500, 960, 1280];

/**
 * Commons thumbnail width for a frame `cssPx` wide at `dpr`: the smallest standard width that covers it.
 * Screens denser than 2x get the 2x width — on a phone, a 3x photo is three times the bytes for little
 * that shows (and the card's photo is what a #place link waits for: final review I2).
 */
export function photoWidth(cssPx, dpr = 1) {
  const need = Math.max(0, cssPx || 0) * Math.min(2, dpr > 0 ? dpr : 1);
  return PHOTO_WIDTHS.find(w => w >= need) || PHOTO_WIDTHS[PHOTO_WIDTHS.length - 1];
}
