// Left index panel: collection chips + journey/place lists, or the selected journey's detail with
// its ordered stop list. While the player is open (desktop) it collapses to a narrow rail.
// Its parts live in js/ui/browse/: start.js (the first-visit start panel), results.js (search results),
// boxes.js (후기의 선지자, 여성들의 이야기), journey.js (the open journey's detail). This file keeps the rail,
// the chips, the journey and place lists, and decides what the list shows.
import { visibleJourneys, visiblePlaces, unplacedEvents, groupByCollection, placeCollection } from '../core/query.js';
import { rangeLabel } from '../core/commons.js';
import { whenText } from '../core/chrono.js';
import { el, refEl, moduleNote } from './dom.js';
import { lazyModule } from '../core/load.js';
import { icon } from './icons.js';
import { mapPadding } from './layout.js';
import { freeCamera } from '../core/padding.js';
import { placeCamera } from '../core/hash.js';
import { isSchematicJourney, nodeOf } from '../core/schematic.js';
import { kingsStrip } from './kings.js';
import { eventTextEl } from './names.js';
import { peopleRows, comparePeople, displayName, summaryLine } from '../core/people.js';
import { relatedPlacesEl } from './related.js';
import { schTag, peopleTextNote } from './browse/common.js';
import { createLetters } from './browse/letters.js';
import { createBoxes } from './browse/boxes.js';
import { createStart } from './browse/start.js';
import { createResults } from './browse/results.js';
import { createJourneyDetail } from './browse/journey.js';
import { isTablet } from '../env.js';

export function renderBrowse(root, ds, index, store, { map, sch = null, journeyDetail = null, personDetail = null, listDetail = () => ({ status: 'ready', key: 'ready' }), listRetry = () => {}, openList = null, journeyMetrics = () => null, templesDoc = () => ({ status: 'idle', data: null }), studyDoc = () => ({ status: 'idle', data: null }), searchDocs = () => ({}), people = () => null, personStops = () => [], stepBack = () => false, howto = null }) {
  const regionName = new Map(((sch && sch.regions) || []).map(r => [r.id, r.nameKo]));
  const regionOrder = ((sch && sch.regions) || []).map(r => r.id);
  const colById = new Map(ds.collections.map(c => [c.id, c]));
  const order = ds.collections.map(c => c.id);
  const byFirstEvent = comparePeople(index);
  const { act } = store;

  // ---------- rail (player open; on tablets a card too) ----------
  const railBtn = (label, ic, onClick) => {
    const b = el('button', { class: 'rail__btn', type: 'button' }, [icon(ic), el('span', { text: label })]);
    b.addEventListener('click', onClick);
    return b;
  };
  const railTab = (view, label, ic) => {
    const b = railBtn(label, ic, () => act.unfoldIndex(view, { closeCard: isTablet() }));
    b.dataset.view = view;
    return b;
  };
  const rail = el('nav', { class: 'rail', 'aria-label': '패널 열기' }, [
    railTab('journeys', '여정', 'route'),
    railTab('places', '장소', 'pin'),
    railTab('people', '인물', 'person'),
    railBtn('연대', 'ruler', () => act.closePlayer()),
  ]);

  // ---------- collection chips ----------
  const chips = ds.collections.map(c => {
    const b = el('button', { class: 'chip', type: 'button', 'data-id': c.id, style: `--c:${c.color}` }, [
      el('span', { class: 'chip__sw', 'aria-hidden': 'true' }),
      el('span', { text: c.nameKo }),
    ]);
    b.addEventListener('click', () => act.toggleCollection(c.id, order));
    return b;
  });
  const allBtn = el('button', { class: 'chip-all', type: 'button', text: '모두 보기' });
  allBtn.addEventListener('click', () => {
    // it goes once every collection is on: the keyboard stays with the chips
    const had = document.activeElement === allBtn;
    act.allCollections(order);
    if (had) chips[0].focus();
  });
  const filters = el('div', { class: 'filters', role: 'group', 'aria-label': '경전과 교회 역사 선택' }, [...chips, allBtn]);

  // ---------- lists ----------
  const list = el('div', { class: 'list' });
  const letters = createLetters(list);
  const browse = el('div', { class: 'browse' }, [filters, letters, list]);

  // ---------- journey detail ----------
  const jd = el('div', { class: 'jd' });

  root.append(rail, browse, jd);

  const groupHead = (id, label, count) => el('h2', { class: 'grp' }, [
    el('span', { class: 'grp__bar', style: `--c:${id ? colById.get(id).color : '#111'}`, 'aria-hidden': 'true' }),
    el('span', { text: label }),
    el('span', { class: 'grp__num num', text: String(count) }),
  ]);

  function journeyItem(j, state) {
    const b = el('button', {
      class: 'item', type: 'button', 'data-journey': j.id, 'data-refocus': `item:journey:${j.id}`,
      'aria-current': state.selectedJourneyId === j.id ? 'true' : 'false',
    }, [
      el('span', { class: 'item__t' }, [el('span', { text: j.title }), isSchematicJourney(j) ? schTag() : null]),
      el('span', { class: 'item__m num', text: whenText(j) }),
      el('span', { class: 'item__c num', text: `${j.stops.length}곳` }),
    ]);
    b.addEventListener('click', () => act.openJourney(j.id));
    return b;
  }

  function placeItem(p, state) {
    const node = nodeOf(sch, p.id);
    const meta = node ? `${node.note} · ${node.refs.join('; ')}` : p.modern ? `${p.nameEn} · 오늘날 ${p.modern.nameKo}` : p.nameEn;
    const b = el('button', {
      class: 'item', type: 'button', 'data-place': p.id, 'data-refocus': `item:place:${p.id}`,
      'aria-current': state.selectedPlaceId === p.id ? 'true' : 'false',
    }, [
      el('span', { class: 'item__t' }, [el('span', { text: p.nameKo }), node && state.surface !== 'schematic' ? schTag() : null]),
      el('span', { class: 'item__m', text: meta }),
    ]);
    b.addEventListener('click', () => {
      act.placeFromList(p.id);
      // Centre in the area the panels leave free (the drawer has just opened).
      if (p.coord) map.easeTo(freeCamera({ ...placeCamera(p, map.getZoom()), duration: 600 }, mapPadding()));
    });
    return b;
  }

  /** Nothing passes: said, with the way to every collection and year when they are what leaves it empty. */
  function emptyNote(text, state) {
    const narrowed = !!state.yearRange || state.collections.size < order.length;
    return el('div', { class: 'empty' }, [
      el('p', { text }),
      narrowed ? el('button', { class: 'sr__all', type: 'button', text: '모든 경전과 전체 기간 보기', onclick: () => act.clearFilters(order) }) : null,
    ].filter(Boolean));
  }

  // on the Book of Mormon plate its own journeys and people lead the lists, as its places do
  const orderIn = (state) => (state.surface === 'schematic' ? ['bom', ...order.filter(id => id !== 'bom')] : order);

  function renderJourneys(state) {
    const groups = groupByCollection(visibleJourneys(index, ds, state), orderIn(state), j => j.collection);
    const prophets = prophetsBox(state);
    if (!groups.length) return [emptyNote('조건에 맞는 여정이 없습니다', state), prophets, womenBox(state)].filter(Boolean);
    const out = groups.map(g => el('section', { class: 'grp-sec' }, [
      groupHead(g.id, colById.get(g.id).nameKo, g.items.length),
      g.id === 'history' ? prophets : null,
      ...g.items.map(j => journeyItem(j, state)),
    ]));
    if (prophets && !groups.some(g => g.id === 'history')) out.push(prophets);
    const women = womenBox(state);
    if (women) out.push(women);
    return out;
  }

  // ---------- 인물 tab: the roster (people, prophets, women) by collection, each in time order ----------
  function personItem(p) {
    const b = el('button', { class: 'item', type: 'button', 'data-person': p.id, 'data-refocus': `item:person:${p.id}` }, [
      el('span', { class: 'item__t' }, [el('span', { text: displayName(p) })]),
      p.summary || p.story ? el('span', { class: 'item__m', text: summaryLine(p.summary || p.story) }) : null,
      el('span', { class: 'item__c num', text: `사건 ${(p.eventIds || []).length}` }),
    ]);
    b.addEventListener('click', () => act.personFromList(p.id));
    return b;
  }
  function renderPeople(state) {
    const idx = people();
    const groups = peopleRows(idx.list, state.collections, orderIn(state), byFirstEvent);
    // the people's text did not load: said over the names, with 다시 시도 (the names are in the core)
    const note = peopleTextNote(listDetail(), listRetry);
    if (!groups.length) return [note, emptyNote('조건에 맞는 인물이 없습니다', state)].filter(Boolean);
    return [note, ...groups.map(g => el('section', { class: 'grp-sec' }, [
      groupHead(g.id, colById.get(g.id).nameKo, g.items.length),
      ...g.items.map(personItem),
    ]))].filter(Boolean);
  }

  function renderPlaces(state) {
    const { mapped, unmapped } = visiblePlaces(index, ds, state);
    const byName = (a, b) => a.nameKo.localeCompare(b.nameKo, 'ko');
    const groups = groupByCollection(mapped.slice().sort(byName), order, p => placeCollection(index, p.id, state));
    const prophets = prophetsBox(state);
    const out = groups.map(g => el('section', { class: 'grp-sec' }, [
      groupHead(g.id, g.id ? colById.get(g.id).nameKo : '기타', g.items.length),
      g.id === 'history' ? prophets : null,
      ...g.items.map(p => placeItem(p, state)),
    ]));
    if (prophets && !groups.some(g => g.id === 'history')) out.push(prophets);
    const women = womenBox(state);
    if (women) out.push(women);
    // Book of Mormon New-World places live on the schematic: their own group, first on the schematic.
    const onSch = unmapped.filter(p => nodeOf(sch, p.id));
    const rest = unmapped.filter(p => !nodeOf(sch, p.id));
    if (onSch.length) {
      const showBtn = state.surface === 'schematic' ? null : el('button', { class: 'grp__link', type: 'button', text: '개략도에서 보기' });
      if (showBtn) showBtn.addEventListener('click', () => act.showSchematic());
      const items = [];
      if (state.surface === 'schematic') {
        // grouped by region, in the schematic's north→south order
        const byRegion = (a, b) => regionOrder.indexOf(nodeOf(sch, a.id).region) - regionOrder.indexOf(nodeOf(sch, b.id).region) || byName(a, b);
        let lastRegion = null;
        for (const p of onSch.slice().sort(byRegion)) {
          const r = nodeOf(sch, p.id).region;
          if (r !== lastRegion) { items.push(el('h3', { class: 'subgrp', text: regionName.get(r) || r })); lastRegion = r; }
          items.push(placeItem(p, state));
        }
      } else items.push(...onSch.slice().sort(byName).map(p => placeItem(p, state)));
      const box = el('details', { class: 'grp-sec unmapped schematic-grp' }, [
        el('summary', { class: 'grp grp--toggle' }, [
          el('span', { class: 'grp__bar', style: `--c:${colById.has('bom') ? colById.get('bom').color : '#111'}`, 'aria-hidden': 'true' }),
          el('span', { text: '몰몬경 미 대륙 (개략도)' }),
          el('span', { class: 'grp__num num', text: String(onSch.length) }),
        ]),
        el('p', { class: 'unmapped__note' }, ['본문의 방향·거리 묘사로 그린 개략도에 있는 곳입니다. 실제 위치는 알려져 있지 않습니다. ', showBtn].filter(Boolean)),
        ...items,
      ]);
      if (state.surface === 'schematic' || onSch.some(p => p.id === state.selectedPlaceId) || lastSchOpen || (state.query || '').trim()) box.open = true;
      box.addEventListener('toggle', () => { lastSchOpen = box.open; });
      if (state.surface === 'schematic') out.unshift(box); else out.push(box);
    }
    // events the text records without naming a place (e.g. 아브 3): shown whole here, under the places
    const uevs = unplacedEvents(index, ds, state);
    if (rest.length || uevs.length) {
      const box = el('details', { class: 'grp-sec unmapped' }, [
        el('summary', { class: 'grp grp--toggle' }, [
          el('span', { class: 'grp__bar grp__bar--hollow', 'aria-hidden': 'true' }),
          el('span', { text: '위치 미상' }),
          el('span', { class: 'grp__num num', text: String(rest.length + uevs.length) }),
        ]),
        el('p', { class: 'unmapped__note', text: '지도에 점을 찍지 않은 곳입니다.' }),
        ...rest.slice().sort(byName).map(p => placeItem(p, state)),
        ...(uevs.length ? [el('h3', { class: 'subgrp', text: '장소가 기록되지 않은 사건' }), ...uevs.map(unplacedEventEl)] : []),
      ]);
      if (rest.some(p => p.id === state.selectedPlaceId) || lastUnmappedOpen || (uevs.length && (state.query || '').trim())) box.open = true;
      box.addEventListener('toggle', () => { lastUnmappedOpen = box.open; });
      out.push(box);
    }
    if (!out.length) out.push(emptyNote('조건에 맞는 장소가 없습니다', state));
    return out;
  }
  /** An event with no recorded place, shown whole (there is no place card to open). */
  function unplacedEventEl(e) {
    const col = colById.get(e.collection);
    return el('article', { class: 'pc-ev uev', 'data-event': e.id, style: `--c:${col ? col.color : '#1B1E23'}` }, [
      el('div', { class: 'pc-ev__meta' }, [
        el('span', { class: 'sw', style: `--c:${col ? col.color : '#111'}`, 'aria-hidden': 'true' }),
        el('span', { text: col ? col.nameKo : e.collection }),
        el('span', { class: 'pc-ev__year num', text: whenText(e) }),
      ]),
      el('h4', { class: 'pc-ev__title', text: e.title }),
      eventTextEl(e, people(), (id) => act.personFromCard(id)), // F3: tappable names
      kingsStrip(e, { store, events: ds.events }), // F1: who reigned and prophesied then
      e.refs && e.refs.length ? el('div', { class: 'pc-refs' }, e.refs.map(r => refEl(r))) : null,
      relatedPlacesEl(index, e),
    ]);
  }
  let lastUnmappedOpen = false;
  let lastSchOpen = false;

  // a narrowed ruler range, said at the top of the list so a shorter list explains itself (UI audit, UX 3)
  function rangeNote(state) {
    if (!state.yearRange) return null;
    const reset = el('button', { class: 'yr-note__reset', type: 'button', text: '전체 기간' });
    reset.addEventListener('click', () => act.clearYearRange());
    return el('p', { class: 'yr-note' }, [el('span', { class: 'yr-note__k', text: '연대' }), el('span', { class: 'num', text: rangeLabel(state.yearRange) }), reset]);
  }
  const inDrawer = () => !!browse.closest('#listdrawer');
  const searchLive = (s) => !!(s.queryLive && (s.query || '').trim());

  // ---------- the parts ----------
  const ctx = { ds, index, store, act, map, sch, colById, journeyDetail, eventsDetail: personDetail, listDetail, listRetry, openList, journeyMetrics, templesDoc, people, personStops, stepBack, howto, study: () => studyDoc().data, order, searchDocs };
  const { prophetsBox, womenBox, spend } = createBoxes(ctx);
  const { renderStart, example } = createStart(ctx);
  const results = createResults(ctx, { list, example });
  const journeyView = createJourneyDetail(ctx, { jd, inDrawer });
  // F3 the person card: js/ui/browse/person.js is fetched the first time a person opens (review I2); until it is
  // in, the detail says it is on its way (or, when it did not load, says so with 다시 시도)
  let personView = null;
  const redraw = () => { last = null; render(store.get()); };
  const personMod = lazyModule(() => import('./browse/person.js'), (m) => {
    personView = m.createPersonDetail(ctx, { jd, inDrawer });
    // through the store, so that the keyboard follows what is drawn now (ui/focus.js)
    last = null;
    act.detailArrived();
  }, redraw);
  const personCard = () => {
    personMod.need();
    return personView || { render: () => jd.replaceChildren(moduleNote(personMod, redraw)), clear() {} };
  };

  // ---------- render ----------
  const KEYS = ['collections', 'yearRange', 'query', 'view', 'selectedJourneyId', 'selectedPlaceId', 'surface', 'step', 'player', 'intro', 'detail', 'queryLive', 'selectedPersonId', 'personStep', 'files', 'queryKind'];
  // 'detail' is what this panel shows of it: the open journey's files, the open person's (their events' texts and
  // their own), else the list boxes' text — detail
  // arriving for a place card leaves the list and the journey (and its video frames) alone
  const detailKey = (state) => {
    const j = state.selectedJourneyId && index.journeyById.get(state.selectedJourneyId);
    if (j && journeyDetail) return journeyDetail(j).key;
    return `${state.selectedPersonId && personDetail ? personDetail(state.selectedPersonId).key : ''}|${listDetail().key}`;
  };
  // 'files' (14): F2 / F4 the journey's metrics and the temples file (search results) arriving draw it again too
  const filesKey = (state) => {
    const j = state.selectedJourneyId && index.journeyById.get(state.selectedJourneyId);
    const m = j ? journeyMetrics(j) : null;
    return `${m ? m.status : ''}|${templesDoc().status}|${state.selectedPersonId || (state.query || '').trim() ? studyDoc().status : ''}`;
  };
  // Only the 후기의 선지자 / 여성들의 이야기 text arrived (after the first frame), over the plain list: those two
  // boxes are drawn again in place, not the whole list (review optimization 3c). False when that cannot be done.
  function refreshBoxes(state, prev, keys) {
    if (!prev || state.selectedJourneyId || state.selectedPersonId || state.intro || (state.query || '').trim()) return false;
    if (!keys.every((v, i) => i === 10 || v === prev[i])) return false;
    const boxes = [['details.prophets', prophetsBox], ['details.women', womenBox]].map(([sel, make]) => [list.querySelector(sel), make]);
    if (boxes.some(([old]) => !old)) return false;
    for (const [old, make] of boxes) old.replaceWith(make(state) || '');
    return true;
  }
  let last = null;
  function render(state) {
    spend(state); // moved elsewhere: a pick in 후기의 선지자 / 여성들의 이야기 is spent
    const keys = KEYS.map(k => (k === 'detail' ? detailKey(state) : k === 'files' ? filesKey(state) : state[k]));
    if (last && keys.every((v, i) => v === last[i])) return;
    const prev = last;
    last = keys;
    if (refreshBoxes(state, prev, keys)) return;
    // the tab the rail opens on what is there now: the journey or person open, else the list's own
    const tab = state.selectedJourneyId ? 'journeys' : state.selectedPersonId ? 'people' : state.view;
    for (const b of rail.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === tab));
    for (const b of chips) {
      const on = state.collections.has(b.dataset.id);
      b.setAttribute('aria-pressed', String(on));
      b.title = state.collections.size === order.length ? `${b.textContent}만 보기` : `${b.textContent} ${on ? '빼기' : '함께 보기'}`;
    }
    allBtn.hidden = state.collections.size === order.length;
    // the places by name, in Korean order: not a search's results, nor the plate's (by region)
    letters.hidden = state.view !== 'places' || state.intro || state.surface === 'schematic' || !!(state.query || '').trim();
    // `detail` (10): the 후기의 선지자 / 여성들의 이야기 text arrived after the first frame
    // `queryLive` (11): the results show over an open journey while the search is in use
    // `queryKind` (15): a tab pressed during the search
    // `selectedPersonId` (12): the list, hidden behind a person's card, is drawn again when it closes
    const listChanged = !prev || [0, 1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 14, 15].some(i => prev[i] !== keys[i]);
    // the index's detail: the open journey's, else the open person's (F3; the two are never open together)
    if (state.selectedJourneyId) { if (personView) personView.clear(); journeyView.render(state); }
    else if (state.selectedPersonId) { journeyView.clear({ keep: true }); personCard().render(state); }
    else { journeyView.clear(); if (personView) personView.clear(); }
    // the list is hidden behind an open journey on wide screens, except for results while the search is in
    // use (layout.js data-search); on phones it stays in the drawer
    if (listChanged && (!(state.selectedJourneyId || state.selectedPersonId) || inDrawer() || searchLive(state))) {
      const top = list.scrollTop;
      const searching = !!(state.query || '').trim();
      list.replaceChildren(...(searching ? results.renderResults(state) : state.intro ? renderStart(state)
        : state.view === 'people' ? renderPeople(state)
        : [rangeNote(state), ...(state.view === 'places' ? renderPlaces(state) : renderJourneys(state))].filter(Boolean)));
      if (searching) results.paintActive(); else results.clear();
      // a new query (or the other tab) starts at the top; anything else keeps the reader's place
      list.scrollTop = prev && prev[3] === keys[3] && prev[2] === keys[2] && prev[15] === keys[15] ? top : 0;
      // a pick in 후기의 선지자 scrolls to that row, not to the first list row on the same place
      const sel = list.querySelector('.prophets [aria-current="true"], .women [aria-current="true"]') || list.querySelector('[aria-current="true"]');
      if (sel && prev && prev[5] !== keys[5]) sel.scrollIntoView({ block: 'nearest' });
    }
  }
  store.subscribe(render);
  render(store.get());

  return {
    /** Keyboard from the search box: ↑↓ pick a result, Enter opens it. True when the key was used. */
    searchKey(e) {
      // the results show behind an open journey only in the phone drawer
      const s = store.get();
      if (!results.hasResults() || ((s.selectedJourneyId || s.selectedPersonId) && !inDrawer() && !searchLive(s))) return false;
      return results.key(e);
    },
    hasResults: () => results.hasResults(),
    /** Draws the list again now (it just moved into the drawer, where it shows behind an open journey). */
    refresh() { last = null; render(store.get()); },
  };
}
