// Which 교회 역사 events cite which 「성도들」 chapter (Task 54), from the events' own sources. Pure.

/** A Gospel Library url without its query and trailing slash: the same page in any language. */
export const pageOf = (url) => String(url || '').split(/[?#]/)[0].replace(/\/$/, '');

/** Map chapter id → [event id] (data order) of the 교회 역사 events whose sources cite the chapter's page. */
export function saintsEventIds(saints, events) {
  const byPage = new Map((saints || []).filter(c => c.url).map(c => [pageOf(c.url), c.id]));
  const out = new Map();
  for (const e of events || []) {
    if (e.collection !== 'history' || !e.placeId) continue;
    const cited = new Set((e.sources || []).map(s => byPage.get(pageOf(s && s.url))).filter(Boolean));
    for (const id of cited) {
      if (!out.has(id)) out.set(id, []);
      out.get(id).push(e.id);
    }
  }
  return out;
}
