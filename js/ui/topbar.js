// Top bar, d1 「동판 지도책」 type hierarchy: what you look at (여정 / 장소) is the one strong row of
// underlined tabs; the basemap and the symbol legend sit behind a small layers button (js/ui/layers.js).
// The Book of Mormon schematic has no switch here: it is entered from the map (portal, edge cue, its places
// and journeys) and left from the plate itself (js/ui/schematic.js). Phones (≤ 600px): one 50px row —
// 「목록」 (the list drawer), the atlas mark and the search box (it takes the row while in use, with 취소).
import { visibleJourneys, placeCount } from '../core/query.js';
import { peopleRows } from '../core/people.js';
import { searchAll } from '../core/search.js';
import { el, svgEl } from './dom.js';
import { tabOf } from './layout.js';
import { isMobile, isTablet } from '../env.js';

const svg = (w, h, vb, parts, cls) =>
  svgEl('svg', { width: w, height: h, viewBox: vb, 'aria-hidden': 'true', class: cls }, parts.map(([tag, a]) => svgEl(tag, a)));
const SEARCH_ICON = () => svg(18, 18, '0 0 18 18', [
  ['circle', { cx: 7.5, cy: 7.5, r: 6, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7 }],
  ['path', { d: 'M12 12l5 5', stroke: 'currentColor', 'stroke-width': 1.7 }],
], 'search__ic');
/** 「목록」: three ruled lines, as an index page. */
export const LIST_ICON = () => svg(22, 22, '0 0 22 22', [
  ['path', { d: 'M3 6h16M3 11h16M3 16h16', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8 }],
], 'list-btn__ic');
/**
 * The atlas mark: the app icon's folded map with a dotted route and the red end dot (icons/favicon.svg),
 * without its paper tile, cropped to the map for 26–30px.
 */
export const MARK = (size = 28) => svg(size, size, '3 3 58 58', [
  ['polygon', { points: '6,14 22,9 42,14 58,9 58,50 42,55 22,50 6,55', fill: '#FBFBF8', stroke: '#1B1E23', 'stroke-width': 4, 'stroke-linejoin': 'round' }],
  ['path', { d: 'M14,44 C22,34 24,26 34,26 S46,22 50,16', fill: 'none', stroke: '#1B1E23', 'stroke-width': 4, 'stroke-dasharray': '1 7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }],
  ['circle', { cx: 14, cy: 44, r: 5, fill: '#1B1E23', stroke: '#FBFBF8', 'stroke-width': 2 }],
  ['circle', { cx: 50, cy: 16, r: 5.5, fill: '#b23a2e', stroke: '#FBFBF8', 'stroke-width': 2.2 }],
], 'mark');

/**
 * 여정 N / 장소 N / 인물 N view switch. Rendered once in the top bar and once in the mobile sheet. `people()`: the
 * roster's index, null while the people file is not in (its count is left blank).
 */
export function modesEl(ds, index, store, cls, { people = () => null, searchDocs = () => ({}) } = {}) {
  const { act } = store;
  const btn = (view, label) => {
    const count = el('span', { class: 'modes__num num' });
    const b = el('button', { class: 'modes__btn', type: 'button', 'data-view': view }, [el('span', { text: label }), count]);
    b.addEventListener('click', () => act.showTab(view, { closeCard: isTablet() }));
    return { b, count };
  };
  const j = btn('journeys', '여정');
  const p = btn('places', '장소');
  const h = btn('people', '인물');
  const order = ds.collections.map(c => c.id);
  const nav = el('nav', { class: `modes ${cls}`, 'aria-label': '보기' }, [j.b, p.b, h.b]);
  const render = (s) => {
    const on = tabOf(s);
    for (const x of [j, p, h]) x.b.setAttribute('aria-pressed', String(on === x.b.dataset.view));
    const idx = people();
    if ((s.query || '').trim()) {
      // the search's own results, by kind: the tabs say what the list below holds
      const { counts } = searchAll(index, ds, s, searchDocs());
      j.count.textContent = counts.journeys;
      p.count.textContent = counts.places;
      h.count.textContent = idx ? counts.people : '';
      return;
    }
    j.count.textContent = visibleJourneys(index, ds, s).length;
    p.count.textContent = placeCount(index, ds, s);
    h.count.textContent = idx ? peopleRows(idx.list, s.collections, order).reduce((n, g) => n + g.items.length, 0) : '';
  };
  store.subscribe(render);
  render(store.get());
  return nav;
}

/**
 * Top bar: mark + title, view tabs, search, and a slot for the layers button.
 * Returns {search, layersSlot, howtoSlot, listBtn, fold}. `onSearchKey(e)` gets the search box's keys first (↑↓ Enter).
 */
export function renderTopbar(root, ds, index, store, { onSearchKey = () => false, people = () => null, searchDocs = () => ({}) } = {}) {
  const { act } = store;
  const search = el('input', {
    class: 'search__input', type: 'search', autocomplete: 'off', role: 'combobox', 'aria-autocomplete': 'list',
    'aria-controls': 'search-results', 'aria-expanded': 'false',
    placeholder: '장소, 인물, 여정, 성구, 주제 검색 (예: 행 17)', 'aria-label': '장소, 인물, 여정, 오늘날 지명, 성구, 주제, 「성도들」 장 제목, 찬송가 제목 검색',
  });
  const cancel = el('button', { class: 'search__cancel', type: 'button', text: '취소' });
  search.addEventListener('input', () => {
    const query = search.value;
    // Typing keeps the open journey: the results show over it while the search is in use (queryLive,
    // layout.js `search`), and picking a result or clearing the box returns to it (Task 47 re-review m-3).
    act.setQuery(query);
  });
  search.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (onSearchKey(e)) { e.preventDefault(); return; }
    if (e.key === 'Escape' && search.value) { e.preventDefault(); e.stopPropagation(); search.value = ''; act.clearQuery(); }
  });
  // 「×」 inside the box whenever it holds text, at every width: the way to clear it by touch (UI audit, UX 4)
  const clear = el('button', { class: 'search__clear', type: 'button', 'aria-label': '검색어 지우기', hidden: true }, [el('span', { 'aria-hidden': 'true', text: '×' })]);
  clear.addEventListener('click', (e) => {
    e.preventDefault(); // inside the label: no second click on the box
    const had = document.activeElement === search;
    search.value = '';
    act.clearQuery();
    if (had || !isMobile()) search.focus();
  });
  const searchBox = el('label', { class: 'search' }, [SEARCH_ICON(), search, clear, el('kbd', { class: 'search__kbd', 'aria-hidden': 'true', text: '/' })]);
  // Phones: the box takes the whole row while it is in use.
  const setOpen = (on) => root.classList.toggle('is-searching', on);
  search.addEventListener('focus', () => setOpen(true));
  search.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== search && !search.value) setOpen(false); }, 0); });
  cancel.addEventListener('click', () => { search.value = ''; act.clearQuery(); setOpen(false); search.blur(); });
  // Phones: 「목록」 opens the list drawer (js/ui/listdrawer.js), left of the mark
  const listBtn = el('button', { class: 'list-btn', type: 'button', 'aria-label': '목록', title: '목록' }, [LIST_ICON()]);
  // "/" focuses the search box from anywhere (not while typing).
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
    e.preventDefault();
    search.focus();
  });

  const layersSlot = el('div', { class: 'top__layers' });
  // F5 wide screens: 「사용법」 left of the layers button (main.js fills it; phones have it in the menu list)
  const howtoSlot = el('div', { class: 'top__help' });

  root.append(
    listBtn,
    el('div', { class: 'brand' }, [
      MARK(),
      el('h1', { class: 'brand__title', text: '경전 지도' }),
      el('span', { class: 'brand__sub', lang: 'en', text: 'Scripture Atlas' }),
    ]),
    modesEl(ds, index, store, 'modes--top', { people, searchDocs }),
    searchBox,
    cancel,
    el('div', { class: 'top__r' }, [howtoSlot, layersSlot]),
  );

  const render = (s) => {
    if (search.value !== s.query) search.value = s.query;
    clear.hidden = !s.query;
    root.classList.toggle('has-query', !!s.query);
    // results show unless a journey hides the list — not while the search is in use (they show over it), and
    // on phones they are in the drawer, shown either way
    search.setAttribute('aria-expanded', String(!!(s.query || '').trim() && (!s.selectedJourneyId || s.queryLive || isMobile())));
    // (phones) a query keeps the bar open only while the box is in use: after a pick it folds back to the
    // mark and the box, the text kept (UI audit, UX 11)
    if ((s.query || '').trim() && document.activeElement === search) setOpen(true);
  };
  store.subscribe(render);
  render(store.get());
  /** Folds the phone bar back to 목록 + mark + box (the query stays). */
  const fold = () => { if (document.activeElement === search) search.blur(); setOpen(false); };
  return { search, layersSlot, howtoSlot, listBtn, fold };
}
