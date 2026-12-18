// Search results: the combobox list the search box drives (↑↓ pick, Enter opens), in the index's list.
import { searchResults, TYPE_KO, stepActive } from '../../core/search.js';
import { mapPadding } from '../layout.js';
import { freeCamera } from '../../core/padding.js';
import { placeCamera } from '../../core/hash.js';
import { el } from '../dom.js';

/** `list` is the index's list element; `example` makes a search-example link (start.js). */
export function createResults({ index, ds, store, act, map, colById, templesDoc = () => ({ status: 'idle', data: null }), people = () => null }, { list, example }) {
  // ---------- search results (combobox list driven from the search box) ----------
  let results = [];
  let active = -1;
  function openResult(r) {
    if (!r) return;
    // a pick ends the search's use (the text stays, filtering the list only) and the player (UI audit, UX 4–5)
    if (r.type === 'journey') { act.journeyFromSearch(r.journeyId); return; }
    // F4 a temple: its card, the 「성전」 layer switched on (the card brings it into view: ui/temple.js)
    if (r.type === 'temple') { act.templeFromSearch(r.templeId); return; }
    // F3 a person: the person view (their card in the index, their events on the map)
    if (r.type === 'person') { act.personFromSearch(r.personId); return; }
    // a chapter or hymn tied to no place opens where it is published (복음 자료실)
    if (!r.placeId) { if (r.url) window.open(r.url, '_blank', 'noopener'); return; }
    // a hymn or 「성도들」 chapter opens the card that holds it, scrolled to it (Task 54)
    if (r.focus) act.sectionFromSearch(r.placeId, r.focus); else act.placeFromSearch(r.placeId);
    const p = index.placeById.get(r.placeId);
    if (p && p.coord && store.get().surface === 'map') map.easeTo(freeCamera({ ...placeCamera(p, map.getZoom()), duration: 600 }, mapPadding()));
  }
  function paintActive() {
    const rows = list.querySelectorAll('.sr__r');
    rows.forEach((row, i) => row.setAttribute('aria-selected', String(i === active)));
    const input = document.querySelector('.search__input');
    if (input) {
      if (active >= 0 && rows[active]) { input.setAttribute('aria-activedescendant', rows[active].id); rows[active].scrollIntoView({ block: 'nearest' }); }
      else input.removeAttribute('aria-activedescendant');
    }
  }
  function renderResults(state) {
    const temples = templesDoc();
    const idx = people();
    results = searchResults(index, ds, state, { temples: temples.status === 'ready' ? temples.data : null, people: idx ? idx.list : null });
    active = results.length ? 0 : -1;
    const q = state.query.trim();
    const head = el('div', { class: 'sr__h' }, [
      el('span', { text: `「${q}」 결과 ${results.length}건` }),
      // keyboard hints only when there is something to pick (UI audit, finding 13)
      results.length ? el('span', { class: 'sr__kb', 'aria-hidden': 'true' }, [el('kbd', { text: '↑' }), el('kbd', { text: '↓' }), ' 고르기 ', el('kbd', { text: 'Enter' }), ' 열기']) : null,
    ]);
    if (!results.length) {
      return [head, el('div', { class: 'sr__none' }, [
        el('p', { class: 'empty', text: '검색 결과가 없습니다' }),
        el('p', { class: 'sr__try', text: '다른 이름으로 찾아 보세요: 오늘날 지명, 영어 이름, 성구(예: 행 17)' }),
        el('p', { class: 'sr__try sr__ex' }, [example('행 17'), ' ', example('나부'), ' ', example('시내 산')]),
      ])];
    }
    const ul = el('ul', { class: 'sr', id: 'search-results', role: 'listbox', 'aria-label': '검색 결과' }, results.map((r, i) => {
      const col = colById.get(r.collection);
      const row = el('li', {
        class: 'sr__r', id: `sr-${i}`, role: 'option', 'aria-selected': String(i === active), style: `--c:${col ? col.color : '#1B1E23'}`,
      }, [
        el('span', { class: `badge badge--${r.type}`, text: TYPE_KO[r.type] }),
        el('span', { class: 'sr__t', text: r.title }),
        r.meta || (!r.placeId && r.url) ? el('span', { class: 'sr__m', text: [r.meta, !r.placeId && r.url ? '복음 자료실에서 열기 ↗' : ''].filter(Boolean).join(' · ') }) : null,
      ]);
      row.addEventListener('click', () => { active = i; paintActive(); openResult(r); });
      return row;
    }));
    return [head, ul];
  }

  return {
    renderResults,
    paintActive,
    /** The list shows no results: nothing to pick. */
    clear() { results = []; active = -1; paintActive(); },
    /** ↑↓ / Enter from the search box. True when the key was used. */
    key(e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { active = stepActive(active, e.key === 'ArrowDown' ? 1 : -1, results.length); paintActive(); return true; }
      if (e.key === 'Enter' && active >= 0) { openResult(results[active]); return true; }
      return false;
    },
    hasResults: () => results.length > 0,
  };
}
