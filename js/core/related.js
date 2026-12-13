// Pure helpers for the card's "관련 영상" / "관련 자료" sections and its mobile section navigation (no DOM).
import { sourceGroup } from './sources.js';

/** Further-study links, grouped by publisher. Independent research groups always come last. */
export const RELATED_GROUPS = [
  { id: 'church', title: '교회' },
  { id: 'byu', title: 'BYU' },
  { id: 'independent', title: '독립 연구 단체' },
];

/** church | byu | independent, from the URL host (lookalike hosts are independent). */
export function relatedGroup(url) {
  const g = sourceGroup(url);
  return g === 'church' || g === 'byu' ? g : 'independent';
}

const isKorean = (url) => /[?&]lang=kor(?:&|$)/.test(url || '');

/** Dedupes by URL and groups in RELATED_GROUPS order; Korean Church pages first within the church group. */
export function groupRelated(links) {
  const seen = new Set();
  const buckets = new Map(RELATED_GROUPS.map(g => [g.id, []]));
  for (const l of links || []) {
    if (!l || !l.url || seen.has(l.url)) continue;
    seen.add(l.url);
    buckets.get(relatedGroup(l.url)).push(l);
  }
  const church = buckets.get('church');
  buckets.set('church', [...church.filter(l => isKorean(l.url)), ...church.filter(l => !isKorean(l.url))]);
  return RELATED_GROUPS.filter(g => buckets.get(g.id).length).map(g => ({ ...g, items: buckets.get(g.id) }));
}

/** Number of distinct related links (as shown by groupRelated). */
export const relatedCount = (links) => groupRelated(links).reduce((n, g) => n + g.items.length, 0);

// YouTube channel names exactly as oEmbed `author_name` reports them (content guide item 15).
const CHURCH_CHANNELS = [
  'The Church of Jesus Christ of Latter-day Saints',
  'Book of Mormon Videos',
  'Book of Mormon: Another Testament of Jesus Christ',
  'Bible Videos',
  'Church History',
  '예수 그리스도 후기 성도 교회', // @churchofjesuschrist_kr
  '예수 그리스도 교회', // @MormonMessagesKOR (Church's Korean channel)
];
const BYU_CHANNELS = ['BYU', 'BYU Religious Education', 'BYU Jerusalem Center', 'BYU Studies', 'BYU Speeches'];
// Owner-approved independent research groups, shown only on their related place and labelled as such.
const INDEPENDENT_CHANNELS = ['Beit Lehi Foundation'];

/** church | byu | independent for allowed channels, null for anything else (never shown). */
export function videoKind(channel) {
  if (CHURCH_CHANNELS.includes(channel)) return 'church';
  if (BYU_CHANNELS.includes(channel)) return 'byu';
  if (INDEPENDENT_CHANNELS.includes(channel)) return 'independent';
  return null;
}

const startOf = (v) => (Number.isInteger(v.start) && v.start > 0 ? v.start : 0);

/** Privacy-enhanced embed (no autoplay); related videos limited to the same channel. */
export function videoEmbedUrl(v) {
  const s = startOf(v);
  return `https://www.youtube-nocookie.com/embed/${v.youtubeId}?rel=0${s ? `&start=${s}` : ''}`;
}

export function videoWatchUrl(v) {
  const s = startOf(v);
  return `https://www.youtube.com/watch?v=${v.youtubeId}${s ? `&t=${s}s` : ''}`;
}

export function videoThumbUrl(v) {
  return `https://i.ytimg.com/vi/${v.youtubeId}/hqdefault.jpg`;
}

/**
 * Where a scrolling card is: the section whose heading has reached the top (`active`), the one after
 * it (`next`, -1 when none) and whether the bottom is reached (`atEnd`; then the last section is active).
 * `tops` are section offsets within the scroll content, ascending.
 */
export function sectionProgress(tops, { scrollTop, clientHeight, scrollHeight, offset = 8 }) {
  if (!tops.length) return { active: -1, next: -1, atEnd: false };
  const atEnd = scrollTop + clientHeight >= scrollHeight - 2;
  let active = -1;
  for (let i = 0; i < tops.length; i++) if (tops[i] <= scrollTop + offset) active = i;
  if (atEnd) active = tops.length - 1;
  const next = atEnd || active + 1 >= tops.length ? -1 : active + 1;
  return { active, next, atEnd };
}

/**
 * Visible height for a sheet so its bottom edge cuts through a block instead of landing on a block
 * boundary (which would read as "the end"). Grows past a boundary that is within `gap` of the cut so the
 * block below shows by `gap`; if that would reach the next boundary or `max`, shrinks into the block above.
 */
export function cutHeight(h, boundaries, { gap = 32, max = Infinity, avoid = [] } = {}) {
  const cut = cutAtBoundary(h, boundaries, gap, max);
  // Controls (`avoid`: [top, bottom] ranges) must be wholly above the cut, or wholly below it.
  const hit = avoid.find(([t, b]) => cut > t - 8 && cut < b + 12);
  if (!hit) return cut;
  return hit[1] + gap <= max ? hit[1] + gap : hit[0] - 8;
}

function cutAtBoundary(h, boundaries, gap, max) {
  const near = (y) => boundaries.some(b => Math.abs(b - y) < gap);
  const b = boundaries.find(x => Math.abs(x - h) < gap);
  if (b === undefined) return h;
  const grow = b + gap;
  if (grow <= max && !boundaries.some(x => x !== b && Math.abs(x - grow) < gap)) return grow;
  const shrink = b - gap;
  return near(shrink) && boundaries.some(x => x !== b && Math.abs(x - shrink) < gap) ? h : shrink;
}
