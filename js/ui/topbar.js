// Top bar, d1 「동판 지도책」 type hierarchy: what you look at (여정 / 장소) is the one strong row of
// underlined tabs; the basemap and the symbol legend sit behind a small layers button (js/ui/layers.js).
// The Book of Mormon schematic has no switch here: it is entered from the map (portal, edge cue, its places
// and journeys) and left from the plate itself (js/ui/schematic.js). Phones (≤ 600px): one 50px row —
// the atlas mark and the search box (it takes the whole row while in use, with 취소).
import { visibleJourneys, visiblePlaces } from '../core/query.js';
import { el } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
function svg(w, h, vb, parts, cls) {
  const s = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ width: w, height: h, viewBox: vb, 'aria-hidden': 'true', class: cls })) s.setAttribute(k, v);
  for (const [tag, a] of parts) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(a)) n.setAttribute(k, String(v));
    s.append(n);
  }
  return s;
}
const SEARCH_ICON = () => svg(18, 18, '0 0 18 18', [
  ['circle', { cx: 7.5, cy: 7.5, r: 6, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7 }],
  ['path', { d: 'M12 12l5 5', stroke: 'currentColor', 'stroke-width': 1.7 }],
], 'search__ic');
/** The atlas mark: a double-ruled plate with a graticule cross and a ring. */
export const MARK = () => svg(28, 28, '0 0 28 28', [
  ['rect', { x: 1.5, y: 1.5, width: 25, height: 25 }], ['rect', { x: 4.5, y: 4.5, width: 19, height: 19 }],
  ['path', { d: 'M14 4.5V23.5M4.5 14H23.5M9 4.5v2M19 4.5v2M4.5 9h2M4.5 19h2' }], ['circle', { cx: 14, cy: 14, r: 3 }],
], 'mark');

/** 여정 N / 장소 N view switch. Rendered once in the top bar and once in the mobile sheet. */
export function modesEl(ds, index, store, cls) {
  const btn = (view, label) => {
    const count = el('span', { class: 'modes__num num' });
    const b = el('button', { class: 'modes__btn', type: 'button', 'data-view': view }, [el('span', { text: label }), count]);
    b.addEventListener('click', () => store.set({ view, selectedJourneyId: null, player: false, step: 0, intro: false }));
    return { b, count };
  };
  const j = btn('journeys', '여정');
  const p = btn('places', '장소');
  const nav = el('nav', { class: `modes ${cls}`, 'aria-label': '보기' }, [j.b, p.b]);
  const render = (s) => {
    for (const x of [j, p]) x.b.setAttribute('aria-pressed', String(!s.intro && s.view === x.b.dataset.view));
    j.count.textContent = visibleJourneys(index, ds, s).length;
    const { mapped, unmapped } = visiblePlaces(index, ds, s);
    p.count.textContent = mapped.length + unmapped.length;
  };
  store.subscribe(render);
  render(store.get());
  return nav;
}

/**
 * Top bar: mark + title, view tabs, search, and a slot for the layers button.
 * Returns {search, layersSlot}. `onSearchKey(e)` gets the search box's keys first (↑↓ Enter).
 */
export function renderTopbar(root, ds, index, store, { onSearchKey = () => false, isMobile = () => false } = {}) {
  const search = el('input', {
    class: 'search__input', type: 'search', autocomplete: 'off', role: 'combobox', 'aria-autocomplete': 'list',
    'aria-controls': 'search-results', 'aria-expanded': 'false',
    placeholder: '여정, 장소, 오늘날 지명, 성구 검색 (예: 행 17)', 'aria-label': '여정, 장소, 오늘날 지명, 성구, 「성도들」 장 제목, 찬송가 제목 검색',
  });
  const cancel = el('button', { class: 'search__cancel', type: 'button', text: '취소' });
  search.addEventListener('input', () => {
    const query = search.value;
    const s = store.get();
    // A new search leaves the open journey (and, on phones where they share the sheet, the open card).
    const patch = { query };
    if (query.trim() && s.selectedJourneyId && !s.player) Object.assign(patch, { selectedJourneyId: null, step: 0 });
    if (query.trim() && isMobile() && s.selectedPlaceId) patch.selectedPlaceId = null;
    store.set(patch);
  });
  search.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (onSearchKey(e)) { e.preventDefault(); return; }
    if (e.key === 'Escape' && search.value) { e.preventDefault(); e.stopPropagation(); search.value = ''; store.set({ query: '' }); }
  });
  const searchBox = el('label', { class: 'search' }, [SEARCH_ICON(), search, el('kbd', { class: 'search__kbd', 'aria-hidden': 'true', text: '/' })]);
  // Phones: the box takes the whole row while it is in use.
  const setOpen = (on) => root.classList.toggle('is-searching', on);
  search.addEventListener('focus', () => setOpen(true));
  search.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== search && !search.value) setOpen(false); }, 0); });
  cancel.addEventListener('click', () => { search.value = ''; store.set({ query: '' }); setOpen(false); search.blur(); });
  // "/" focuses the search box from anywhere (not while typing).
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
    e.preventDefault();
    search.focus();
  });

  const layersSlot = el('div', { class: 'top__layers' });

  root.append(
    el('div', { class: 'brand' }, [
      MARK(),
      el('h1', { class: 'brand__title', text: '경전 지도' }),
      el('span', { class: 'brand__sub', text: 'Scripture Atlas' }),
    ]),
    modesEl(ds, index, store, 'modes--top'),
    searchBox,
    cancel,
    el('div', { class: 'top__r' }, [layersSlot]),
  );

  const render = (s) => {
    if (search.value !== s.query) search.value = s.query;
    search.setAttribute('aria-expanded', String(!!(s.query || '').trim() && !s.selectedJourneyId));
    if ((s.query || '').trim()) setOpen(true);
  };
  store.subscribe(render);
  render(store.get());
  return { search, layersSlot };
}
