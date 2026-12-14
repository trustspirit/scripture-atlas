// Pure helpers for presenting sources by publisher (no DOM).

export const SOURCE_GROUPS = [
  { id: 'church', title: '교회 자료' },
  { id: 'byu', title: 'BYU 자료' },
  { id: 'coord-photo', title: '좌표·사진' },
  { id: 'other', title: '기타' },
];

const hostIs = (host, domain) => host === domain || host.endsWith('.' + domain);

/**
 * Classifies a source by publisher, derived from the URL host. The optional label lets
 * "좌표 · " / "사진 · " sources (e.g. Wikipedia or OpenStreetMap used only for coordinates) group with
 * coordinates and photos.
 */
export function sourceGroup(url, label = '') {
  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch { /* fall through to labels */ }
  // The Church Historian's Press is the Church History Department's imprint.
  if (hostIs(host, 'churchofjesuschrist.org') || hostIs(host, 'churchhistorianspress.org')) return 'church';
  if (hostIs(host, 'byu.edu')) return 'byu';
  if (hostIs(host, 'openbible.info') || hostIs(host, 'commons.wikimedia.org')) return 'coord-photo';
  if (typeof label === 'string' && /^(좌표|사진) · /.test(label)) return 'coord-photo';
  return 'other';
}

const isKorean = (url) => /[?&]lang=kor(?:&|$)/.test(url || '');

/** Dedupes by URL and groups by publisher; Korean Church pages come first within the church group. */
export function groupSources(sources) {
  const seen = new Set();
  const buckets = new Map(SOURCE_GROUPS.map(g => [g.id, []]));
  for (const s of sources || []) {
    if (!s || !s.url || seen.has(s.url)) continue;
    seen.add(s.url);
    buckets.get(sourceGroup(s.url, s.label)).push(s);
  }
  const church = buckets.get('church');
  buckets.set('church', [...church.filter(s => isKorean(s.url)), ...church.filter(s => !isKorean(s.url))]);
  return SOURCE_GROUPS.filter(g => buckets.get(g.id).length).map(g => ({ ...g, items: buckets.get(g.id) }));
}

/** Place sources + sources of the events shown on the card + the selected journey's sources. */
export function collectSources(place, events = [], journey = null) {
  const all = [...(place.sources || []), ...events.flatMap(e => e.sources || []), ...((journey && journey.sources) || [])];
  const seen = new Set();
  return all.filter(s => s && s.url && !seen.has(s.url) && seen.add(s.url));
}
