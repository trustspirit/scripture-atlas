// Search results: the combobox list the search box drives (↑↓ pick, Enter opens), in the index's list.
import { searchAll, searchResults, KIND_TYPE, TYPE_KO, stepActive } from '../../core/search.js';
import { mapPadding } from '../layout.js';
import { freeCamera } from '../../core/padding.js';
import { placeCamera } from '../../core/hash.js';
import { el } from '../dom.js';

/** `list` is the index's list element; `example` makes a search-example link (start.js). */
export function createResults({ index, ds, store, act, map, colById, order = [], searchDocs = () => ({}) }, { list, example }) {
  // ---------- search results (combobox list driven from the search box) ----------
  const PAGE = 40;
  let results = [];
  let active = -1;
  let moved = false; // the reader moved off the first row with ↑↓
  let shownFor = null; // the query (and kind) the rows are for, and how many of them (「더 보기」 adds a page)
  let limit = PAGE;
  // how many there are, said once the typing pauses: a live region beside the list, which is drawn again on every letter
  const live = el('p', { class: 'sr-only', role: 'status' });
  let sayLater = 0;
  const say = (text) => {
    if (!live.isConnected && list.parentNode) list.after(live);
    clearTimeout(sayLater);
    sayLater = setTimeout(() => { if (live.textContent !== text) live.textContent = text; }, 600);
  };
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
    const q = state.query.trim();
    const kind = state.queryKind; // a tab pressed: only its kind
    const what = `${kind || ''}|${q}`;
    if (shownFor !== what) { shownFor = what; limit = PAGE; moved = false; }
    // the row the reader moved to stays theirs when more arrives under the same words (the people, the temples, the topics)
    const keyOf = (r) => `${r.type}:${r.id}`;
    const was = moved && results[active] ? keyOf(results[active]) : null;
    const docs = searchDocs();
    const all = searchAll(index, ds, state, docs);
    results = searchResults(index, ds, state, { limit, kind, ...docs });
    const total = kind ? all.counts[kind] : all.total;
    const named = kind ? `${TYPE_KO[KIND_TYPE[kind]]} ` : '';
    active = results.length ? Math.max(0, results.findIndex(r => keyOf(r) === was)) : -1;
    say(total ? `${named}결과 ${total}건` : `${named}검색 결과가 없습니다`);
    const head = el('div', { class: 'sr__h' }, [
      el('span', { text: `「${q}」 ${named}결과 ${total}건${results.length < total ? ` 중 ${results.length}건` : ''}` }),
      // keyboard hints only when there is something to pick (UI audit, finding 13)
      results.length ? el('span', { class: 'sr__kb', 'aria-hidden': 'true' }, [el('kbd', { text: '↑' }), el('kbd', { text: '↓' }), ' 고르기 ', el('kbd', { text: 'Enter' }), ' 열기']) : null,
    ]);
    // one kind only: the way back to all of them
    const every = kind ? el('p', { class: 'sr__hid sr__hid--top' }, [
      total ? null : el('span', { text: `${named}결과는 없습니다. ` }),
      el('button', { class: 'sr__all sr__every', type: 'button', text: `모든 결과 ${all.total}건 보기`, onclick: () => act.showAllKinds() }),
    ].filter(Boolean)) : null;
    // the list the search box names (aria-controls) is there, empty, when nothing answers
    const none = el('ul', { id: 'search-results', role: 'listbox', 'aria-label': '검색 결과', hidden: true });
    if (kind && !total) return [head, every, none];
    // what the collections and years chosen keep out, with the way to see it
    const hidden = all.hidden && !kind ? el('p', { class: 'sr__hid' }, [
      el('span', { text: `고른 경전과 연대 밖에 ${all.hidden}건이 더 있습니다. ` }),
      el('button', { class: 'sr__all', type: 'button', text: '모두 보기', onclick: () => act.clearFilters(order) }),
    ]) : null;
    if (!results.length) {
      return [head, none, el('div', { class: 'sr__none' }, hidden ? [el('p', { class: 'empty', text: '고른 경전과 연대에는 결과가 없습니다' }), hidden] : [
        el('p', { class: 'empty', text: '검색 결과가 없습니다' }),
        ...(all.near.length ? [
          el('p', { class: 'sr__try', text: '혹시 이 이름을 찾으셨나요?' }),
          el('p', { class: 'sr__try sr__ex' }, all.near.flatMap(n => [example(n), ' '])),
        ] : [
          el('p', { class: 'sr__try', text: '다른 이름으로 찾아 보세요: 오늘날 지명, 영어 이름, 성구(예: 행 17), 주제(예: 침례)' }),
          el('p', { class: 'sr__try sr__ex' }, [example('행 17'), ' ', example('나부'), ' ', example('침례')]),
        ]),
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
    const left = total - results.length;
    const more = left > 0 ? el('button', { class: 'sr__more', type: 'button', text: `${Math.min(PAGE, left)}건 더 보기`, onclick: (e) => {
      const shown = new Set(results.map(keyOf));
      limit += PAGE;
      list.replaceChildren(...renderResults(store.get()));
      active = Math.max(0, results.findIndex(r => !shown.has(keyOf(r)))); // the first row that was not there
      moved = true;
      paintActive();
      // pressed by key: on to the box whose ↑↓ drive the rows (this button was just drawn again)
      const input = e.detail === 0 && document.querySelector('.search__input');
      if (input) input.focus();
    } }) : null;
    return [head, every, ul, more, hidden].filter(Boolean);
  }

  return {
    renderResults,
    paintActive,
    /** The list shows no results: nothing to pick. */
    clear() { results = []; active = -1; shownFor = null; clearTimeout(sayLater); live.textContent = ''; paintActive(); },
    /** ↑↓ / Enter from the search box. True when the key was used. */
    key(e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { active = stepActive(active, e.key === 'ArrowDown' ? 1 : -1, results.length); moved = true; paintActive(); return true; }
      if (e.key === 'Enter' && active >= 0) { openResult(results[active]); return true; }
      return false;
    },
    hasResults: () => results.length > 0,
  };
}
