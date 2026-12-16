// Left index panel: collection chips + journey/place lists, or the selected journey's detail with
// its ordered stop list. While the player is open (desktop) it collapses to a narrow rail.
import { visibleJourneys, visiblePlaces, unplacedEvents, groupByCollection, placeCollection, relatedJourneys, placeCount } from '../core/query.js';
import { formatYear, formatSingleYear, rangeLabel } from '../core/commons.js';
import { journeySegments, legHowKo, routeKey } from '../core/journey.js';
import { journeyTotals } from '../core/totals.js';
import { el, refEl, detailNote } from './dom.js';
import { routeKeyEl } from './routekey.js';
import { sourceGroupsEl } from './sources.js';
import { icon } from './icons.js';
import { mapPadding } from './layout.js';
import { freeCamera } from '../core/padding.js';
import { placeCamera } from '../core/hash.js';
import { isSchematicJourney, nodeOf } from '../core/schematic.js';
import { videoList, relatedEl, relatedCount } from './media.js';
import { notCited } from '../core/related.js';
import { sectionNav } from './sectionnav.js';
import { searchResults, stepActive, TYPE_KO } from '../core/search.js';
import { prophetRows, spanLabel, prophetKey, isProphetCurrent } from '../core/prophets.js';
import { womenRows, lifeLabel } from '../core/women.js';

const schTag = () => el('span', { class: 'dtag', text: '개략도' });

/** "배로·걸어서 · 네압볼리에 상륙 (행 16:11)": how the leg from this stop went, and its note. */
function legText(stop, isLast) {
  if (isLast && !(stop.via && stop.via.length)) return '';
  const quote = stop.legQuote ? `“${stop.legQuote}” ${stop.legRef || ''}`.trim() : '';
  return [legHowKo(stop, { open: isLast }), stop.duration, quote, stop.legNote].filter(Boolean).join(' · ');
}

export function renderBrowse(root, ds, index, store, { map, sch = null, journeyDetail = null, listDetail = () => ({ status: 'ready', key: 'ready' }), listRetry = () => {}, openList = null }) {
  const regionName = new Map(((sch && sch.regions) || []).map(r => [r.id, r.nameKo]));
  const regionOrder = ((sch && sch.regions) || []).map(r => r.id);
  const colById = new Map(ds.collections.map(c => [c.id, c]));
  const order = ds.collections.map(c => c.id);

  // ---------- rail (player open) ----------
  const railBtn = (label, ic, onClick) => {
    const b = el('button', { class: 'rail__btn', type: 'button' }, [icon(ic), el('span', { text: label })]);
    b.addEventListener('click', onClick);
    return b;
  };
  const rail = el('nav', { class: 'rail', 'aria-label': '패널 열기' }, [
    railBtn('여정', 'route', () => store.set({ player: false })),
    railBtn('장소', 'pin', () => store.set({ player: false, selectedJourneyId: null, view: 'places', step: 0 })),
    railBtn('연대', 'ruler', () => store.set({ player: false })),
  ]);

  // ---------- collection chips ----------
  const chips = ds.collections.map(c => {
    const b = el('button', { class: 'chip', type: 'button', 'data-id': c.id, style: `--c:${c.color}` }, [
      el('span', { class: 'chip__sw', 'aria-hidden': 'true' }),
      el('span', { text: c.nameKo }),
    ]);
    b.addEventListener('click', () => {
      const next = new Set(store.get().collections);
      if (next.has(c.id)) next.delete(c.id); else next.add(c.id);
      store.set({ collections: next });
    });
    return b;
  });
  const allBtn = el('button', { class: 'chip-all', type: 'button' });
  allBtn.addEventListener('click', () => {
    const allOn = store.get().collections.size === order.length;
    store.set({ collections: new Set(allOn ? [] : order) });
  });
  const filters = el('div', { class: 'filters', role: 'group', 'aria-label': '경전과 교회 역사 선택' }, [...chips, allBtn]);

  // ---------- lists ----------
  const list = el('div', { class: 'list' });
  const browse = el('div', { class: 'browse' }, [filters, list]);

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
      class: 'item', type: 'button', 'data-journey': j.id,
      'aria-current': state.selectedJourneyId === j.id ? 'true' : 'false',
    }, [
      el('span', { class: 'item__t' }, [el('span', { text: j.title }), isSchematicJourney(j) ? schTag() : null]),
      el('span', { class: 'item__m num', text: formatYear(j.year, j.circa) }),
      el('span', { class: 'item__c num', text: `${j.stops.length}곳` }),
    ]);
    b.addEventListener('click', () => store.set({ selectedJourneyId: j.id, step: 0, player: false }));
    return b;
  }

  function placeItem(p, state) {
    const node = nodeOf(sch, p.id);
    const meta = node ? `${node.note} · ${node.refs.join('; ')}` : p.modern ? `${p.nameEn} · 오늘날 ${p.modern.nameKo}` : p.nameEn;
    const b = el('button', {
      class: 'item', type: 'button', 'data-place': p.id,
      'aria-current': state.selectedPlaceId === p.id ? 'true' : 'false',
    }, [
      el('span', { class: 'item__t' }, [el('span', { text: p.nameKo }), node && state.surface !== 'schematic' ? schTag() : null]),
      el('span', { class: 'item__m', text: meta }),
    ]);
    b.addEventListener('click', () => {
      store.set({ selectedPlaceId: p.id });
      // Centre in the area the panels leave free (the drawer has just opened).
      if (p.coord) map.easeTo(freeCamera({ ...placeCamera(p, map.getZoom()), duration: 600 }, mapPadding()));
    });
    return b;
  }

  function renderJourneys(state) {
    const groups = groupByCollection(visibleJourneys(index, ds, state), order, j => j.collection);
    const prophets = prophetsBox(state);
    if (!groups.length) return [el('p', { class: 'empty', text: '조건에 맞는 여정이 없습니다' }), prophets, womenBox(state)].filter(Boolean);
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

  // ---------- 후기의 선지자 (Task 34): the Presidents of the Church in order, from data/prophets.json ----------
  let lastProphetsOpen = false;
  // The row or chip last clicked here. Seven presidents share 솔트레이크밸리, so "is the selected place" alone
  // would mark (and scroll to) every row on that place; only the clicked one is current.
  let prophetPick = null;
  const openPlace = (p, key) => {
    prophetPick = key ? { key, placeId: p.id } : null;
    store.set({ selectedPlaceId: p.id });
    if (p.coord && store.get().surface === 'map') map.easeTo(freeCamera({ center: p.coord, zoom: Math.max(map.getZoom(), 6), duration: 600 }, mapPadding()));
  };
  function prophetsBox(state) {
    const rows = prophetRows(ds, index, state);
    if (!rows.length) return null;
    const col = colById.get('history');
    const items = rows.map(({ prophet: p, birthPlace, stops }) => {
      const head = el('button', {
        class: 'item prophet__head', type: 'button', 'data-prophet': p.id,
        'aria-current': birthPlace && isProphetCurrent(prophetPick, prophetKey(p.id), birthPlace.id, state.selectedPlaceId) ? 'true' : 'false',
      }, [
        el('span', { class: 'item__t' }, [el('span', { class: 'prophet__n num', text: String(p.n) }), el('span', { text: p.nameKo })]),
        el('span', { class: 'item__m num', text: [`${spanLabel(p.life)}`, `회장 ${spanLabel(p.presidency)}`, birthPlace ? `${p.birthLabel || birthPlace.nameKo} 출생` : ''].filter(Boolean).join(' · ') }),
      ]);
      if (birthPlace) head.addEventListener('click', () => openPlace(birthPlace, prophetKey(p.id)));
      const chips = stops.map(({ event: e, place }) => {
        const b = el('button', {
          class: 'prophet__chip', type: 'button', title: e.title, 'data-place': place.id,
          'aria-current': isProphetCurrent(prophetPick, prophetKey(p.id, e.id), place.id, state.selectedPlaceId) ? 'true' : 'false',
        }, [el('span', { class: 'num', text: e.year ? String(e.year[0]) : '' }), el('span', { text: e.title })]);
        b.addEventListener('click', () => openPlace(place, prophetKey(p.id, e.id)));
        return el('li', {}, [b]);
      });
      const journeys = (p.journeyIds || []).map(id => index.journeyById.get(id)).filter(Boolean).map(j => {
        const b = el('button', { class: 'prophet__chip prophet__chip--journey', type: 'button', 'data-journey': j.id }, [
          el('span', { text: '여정' }), el('span', { text: j.title }),
        ]);
        b.addEventListener('click', () => store.set({ selectedJourneyId: j.id, step: 0, player: false }));
        return el('li', {}, [b]);
      });
      return el('div', { class: 'prophet' }, [
        head,
        p.summary ? el('p', { class: 'prophet__sum', text: p.summary }) : null,
        el('ul', { class: 'prophet__stops', 'aria-label': `${p.nameKo}의 장소` }, [...chips, ...journeys]),
      ]);
    });
    const box = el('details', { class: 'grp-sec unmapped prophets' }, [
      el('summary', { class: 'grp grp--toggle' }, [
        el('span', { class: 'grp__bar', style: `--c:${col ? col.color : '#111'}`, 'aria-hidden': 'true' }),
        el('span', { text: '후기의 선지자' }),
        el('span', { class: 'grp__num num', text: String(rows.length) }),
      ]),
      el('p', { class: 'unmapped__note', text: '조셉 스미스부터 오늘날까지 교회 회장의 순서입니다. 이름을 누르면 태어난 곳, 아래 항목을 누르면 그 장소가 열립니다.' }),
      listNote(),
      ...items,
    ]);
    if (lastProphetsOpen) box.open = true;
    box.addEventListener('toggle', () => { lastProphetsOpen = box.open; });
    return box;
  }

  // the boxes' text still on its way, or failed (with 다시 시도), said under their note (fix-wave m2)
  const listNote = () => {
    const d = listDetail();
    if (d.status === 'ready') return null;
    const n = detailNote({ status: d.status, retry: listRetry });
    if (n) n.classList.add('pend--list');
    return n;
  };

  // ---------- 여성들의 이야기 (Task 35): women of scripture and Church history, from data/women.json ----------
  let lastWomenOpen = false;
  function womenBox(state) {
    const rows = womenRows(ds, index, state);
    if (!rows.length) return null;
    const items = rows.map(({ woman: w, stops }) => {
      const col = colById.get(w.collection);
      const first = stops[0] ? stops[0].place : null;
      // same pick as 후기의 선지자: only the row or chip clicked is current, not every one on that place
      const wKey = prophetKey(`woman:${w.id}`);
      const head = el('button', {
        class: 'item prophet__head woman__head', type: 'button', 'data-woman': w.id,
        'aria-current': first && isProphetCurrent(prophetPick, wKey, first.id, state.selectedPlaceId) ? 'true' : 'false',
      }, [
        el('span', { class: 'item__t' }, [
          el('span', { class: 'woman__bar', style: `--c:${col ? col.color : '#111'}`, 'aria-hidden': 'true' }),
          el('span', { text: w.nameKo }),
        ]),
        el('span', { class: 'item__m num', text: [col ? col.nameKo : '', lifeLabel(w)].filter(Boolean).join(' · ') }),
      ]);
      if (first) head.addEventListener('click', () => openPlace(first, wKey));
      const chips = stops.map(({ event: e, place }) => {
        const b = el('button', {
          class: 'prophet__chip', type: 'button', title: e.title, 'data-place': place.id,
          'aria-current': isProphetCurrent(prophetPick, prophetKey(`woman:${w.id}`, e.id), place.id, state.selectedPlaceId) ? 'true' : 'false',
        }, [el('span', { class: 'num', text: e.year ? `${e.circa ? '약 ' : ''}${formatSingleYear(e.year[0])}` : '' }), el('span', { text: `${e.title} · ${place.nameKo}` })]);
        b.addEventListener('click', () => openPlace(place, prophetKey(`woman:${w.id}`, e.id)));
        return el('li', {}, [b]);
      });
      const journeys = (w.journeyIds || []).map(id => index.journeyById.get(id)).filter(Boolean).map(j => {
        const b = el('button', { class: 'prophet__chip prophet__chip--journey', type: 'button', 'data-journey': j.id }, [
          el('span', { text: '여정' }), el('span', { text: j.title }),
        ]);
        b.addEventListener('click', () => store.set({ selectedJourneyId: j.id, step: 0, player: false }));
        return el('li', {}, [b]);
      });
      return el('div', { class: 'prophet woman' }, [
        head,
        w.summary ? el('p', { class: 'prophet__sum woman__sum', text: w.summary }) : null,
        el('ul', { class: 'prophet__stops woman__stops', 'aria-label': `${w.nameKo}의 장소` }, [...chips, ...journeys]),
      ]);
    });
    const box = el('details', { class: 'grp-sec unmapped women' }, [
      el('summary', { class: 'grp grp--toggle' }, [
        el('span', { class: 'grp__bar', style: '--c:#111', 'aria-hidden': 'true' }),
        el('span', { text: '여성들의 이야기' }),
        el('span', { class: 'grp__num num', text: String(rows.length) }),
      ]),
      el('p', { class: 'unmapped__note', text: '경전과 교회 역사 속 여성들입니다. 이름을 누르면 첫 장소, 아래 항목을 누르면 그 장소나 여정이 열립니다.' }),
      listNote(),
      ...items,
    ]);
    if (lastWomenOpen) box.open = true;
    box.addEventListener('toggle', () => { lastWomenOpen = box.open; });
    return box;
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
      if (showBtn) showBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        store.set({ surface: 'schematic' });
      });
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
          showBtn,
          el('span', { class: 'grp__num num', text: String(onSch.length) }),
        ]),
        el('p', { class: 'unmapped__note', text: '본문의 방향·거리 묘사로 그린 개략도에 있는 곳입니다. 실제 위치는 알려져 있지 않습니다.' }),
        ...items,
      ]);
      if (state.surface === 'schematic' || onSch.some(p => p.id === state.selectedPlaceId) || lastSchOpen || (state.query || '').trim()) box.open = true;
      box.addEventListener('toggle', () => { lastSchOpen = box.open; });
      if (state.surface === 'schematic') out.unshift(box); else out.push(box);
    }
    // events the text records without naming a place (e.g. 아브 3): shown whole here, under the places
    const uevs = unplacedEvents(ds, state);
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
    if (!out.length) out.push(el('p', { class: 'empty', text: '조건에 맞는 장소가 없습니다' }));
    return out;
  }
  /** An event with no recorded place, shown whole (there is no place card to open). */
  function unplacedEventEl(e) {
    const col = colById.get(e.collection);
    return el('article', { class: 'pc-ev uev', 'data-event': e.id, style: `--c:${col ? col.color : '#1B1E23'}` }, [
      el('div', { class: 'pc-ev__meta' }, [
        el('span', { class: 'sw', style: `--c:${col ? col.color : '#111'}`, 'aria-hidden': 'true' }),
        el('span', { text: col ? col.nameKo : e.collection }),
        el('span', { class: 'pc-ev__year num', text: formatYear(e.year, e.circa) }),
      ]),
      el('h4', { class: 'pc-ev__title', text: e.title }),
      e.text ? el('p', { class: 'pc-text', text: e.text }) : null,
      e.refs && e.refs.length ? el('div', { class: 'pc-refs' }, e.refs.map(r => refEl(r))) : null,
    ]);
  }
  let lastUnmappedOpen = false;
  let lastSchOpen = false;

  // ---------- first-visit start panel (d1): what you can do here ----------
  const FEATURED = ['paul-journey-2', 'ot-exodus', 'dc-pioneer-trek', 'bom-lehi-arabia'];
  /** A search example (행 17, 나부, 시내 산): a link that runs it. */
  const example = (q) => {
    const b = el('button', { class: 'start__ex', type: 'button', text: q });
    b.addEventListener('click', () => {
      const s = store.get();
      store.set({ query: q, queryLive: true, intro: false, ...(s.selectedJourneyId && !s.player ? { selectedJourneyId: null, step: 0 } : {}) });
      const i = document.querySelector('.search__input'); if (i) i.focus();
    });
    return b;
  };
  function renderStart(state) {
    // the same count as the 장소 tab (M4): places some list shows, not every place in the data
    const nPlaces = placeCount(index, ds, state);
    const feat = FEATURED.map(id => index.journeyById.get(id)).filter(j => j && state.collections.has(j.collection));
    const all = el('button', { class: 'start__all', type: 'button', text: `여정 ${ds.journeys.length}개 모두 보기 →` });
    all.addEventListener('click', () => store.set({ intro: false, view: 'journeys' }));
    return [el('div', { class: 'start' }, [
      el('h2', { class: 'start__t', text: '경전의 장소와 여정을 지도에서 따라가 보세요' }),
      el('p', { class: 'start__p', text: `구약부터 「성도들」까지, 장소 ${nPlaces}곳과 여정 ${ds.journeys.length}개를 담았습니다.` }),
      el('ol', { class: 'ways' }, [
        el('li', { class: 'way' }, [
          el('h3', { class: 'way__t', text: '여정 따라가기' }),
          el('p', { class: 'way__p', text: '정거장을 하나씩 지나며 재생합니다.' }),
          el('ul', { class: 'feat' }, feat.map(j => {
            const col = colById.get(j.collection);
            const b = el('button', { class: 'feat__b', type: 'button' }, [
              el('span', { class: 'sw', style: `--c:${col ? col.color : '#1B1E23'}`, 'aria-hidden': 'true' }),
              el('span', { class: 'feat__t', text: j.title }),
              el('span', { class: 'feat__y num', text: formatYear(j.year, j.circa) }),
            ]);
            b.addEventListener('click', () => store.set({ intro: false, selectedJourneyId: j.id, step: 0, player: false, view: 'journeys' }));
            return el('li', {}, [b]);
          })),
          all,
        ]),
        el('li', { class: 'way' }, [
          el('h3', { class: 'way__t', text: '장소 찾기' }),
          el('p', { class: 'way__p' }, ['장소 이름, 오늘날 지명, 성구로 찾습니다. 예: ', example('행 17'), ' ', example('나부'), ' ', example('시내 산')]),
        ]),
        el('li', { class: 'way' }, [
          el('h3', { class: 'way__t', text: '시대 고르기' }),
          el('p', { class: 'way__p', text: '아래 연대 눈금자의 양끝을 끌어 시대를 좁힙니다.' }),
        ]),
        el('li', { class: 'way' }, [
          el('h3', { class: 'way__t', text: '몰몬경 미 대륙' }),
          el('p', { class: 'way__p', text: '지도 왼쪽 끝의 「미 대륙 · 몰몬경 개략도」로 들어가, 본문의 묘사로 그린 개략도를 봅니다.' }),
        ]),
      ]),
    ])];
  }

  // ---------- search results (combobox list driven from the search box) ----------
  let results = [];
  let active = -1;
  function openResult(r) {
    if (!r) return;
    // a pick ends the search's use (the text stays, filtering the list only) and the player (UI audit, UX 4–5)
    if (r.type === 'journey') {
      // an open card the picked journey does not pass through is closed with it (review 43b note)
      const j = index.journeyById.get(r.journeyId);
      const pid = store.get().selectedPlaceId;
      const offRoute = pid && !(j && j.stops.some(st => st.placeId === pid));
      store.set({ selectedJourneyId: r.journeyId, step: 0, player: false, view: 'journeys', queryLive: false, ...(offRoute ? { selectedPlaceId: null } : {}) });
      return;
    }
    // a chapter or hymn tied to no place opens where it is published (복음 자료실)
    if (!r.placeId) { if (r.url) window.open(r.url, '_blank', 'noopener'); return; }
    store.set({ selectedPlaceId: r.placeId, queryLive: false, ...(store.get().player ? { player: false } : {}) });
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
    results = searchResults(index, ds, state);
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

  // ---------- journey detail ----------
  function stopRow(j, i, state, color) {
    const stop = j.stops[i];
    const place = index.placeById.get(stop.placeId);
    const last = j.stops.length - 1;
    const tag = i === 0 && last > 0 && j.stops[last].placeId === stop.placeId ? '출발·도착' : i === 0 ? '출발' : i === last ? '도착' : '';
    const unsure = stop.certainty === 'probable' || (place && place.certainty !== 'known');
    const cur = state.step === i && (state.player || state.step > 0);
    const b = el('button', {
      class: `stop${i === 0 ? ' stop--start' : ''}${i === last ? ' stop--end' : ''}${cur ? ' stop--cur' : ''}`,
      type: 'button', style: `--c:${color}`, 'aria-current': cur ? 'step' : 'false',
    }, [
      el('span', { class: 'stop__rail', 'aria-hidden': 'true' }, [el('span', { class: 'stop__n num', text: String(i + 1) })]),
      el('span', { class: 'stop__b' }, [
        el('span', { class: 'stop__nm' }, [
          el('span', { text: place ? place.nameKo : stop.placeId }),
          tag ? el('small', { class: 'stop__tag', text: tag }) : null,
          isSchematicJourney(j) ? (nodeOf(sch, stop.placeId) && nodeOf(sch, stop.placeId).disputed ? el('small', { class: 'stop__flag', text: '위치 추정' }) : null)
            : !place || !place.coord ? el('small', { class: 'stop__flag', text: '위치 미상' }) : unsure ? el('small', { class: 'stop__flag', text: '추정' }) : null,
        ]),
        stop.note ? el('span', { class: 'stop__nt', text: stop.note }) : null,
        legText(stop, i === last) ? el('span', { class: 'stop__leg', text: legText(stop, i === last) }) : null,
      ]),
    ]);
    b.addEventListener('click', () => {
      store.set({ step: i, selectedPlaceId: place ? place.id : null });
    });
    return el('li', {}, [b]);
  }

  let jdFor = null;
  let jdNav = null; // section nav of the open journey; re-created (and the old one released) on every render
  function renderJourneyDetail(state) {
    const j = index.journeyById.get(state.selectedJourneyId);
    if (!j) { if (jdNav) { jdNav.destroy(); jdNav = null; } jd.replaceChildren(); jdFor = null; return; }
    const col = colById.get(j.collection);
    const color = col ? col.color : '#111';
    const keepScroll = jdFor === j.id ? jd.scrollTop : 0;
    const back = el('button', { class: 'jd__back', type: 'button' }, [icon('back'), el('span', { text: '여정 목록' })]);
    back.addEventListener('click', () => {
      store.set({ selectedJourneyId: null, player: false, step: 0, view: 'journeys' });
      if (inDrawer() && openList) openList(); // phones: the list is in the drawer, where it was left
    });
    const play = el('button', { class: 'jd__play', type: 'button' }, [icon('play'), el('span', { text: '여정 재생' })]);
    play.addEventListener('click', () => store.set({ player: true }));
    const segs = journeySegments(j, index.placeById);
    // route legend + note: in the header (seen without scrolling; on phones at peek), not over the map
    const key = routeKeyEl(routeKey(j, segs), color);
    const srcEl = sourceGroupsEl(j.sources, 'd-sources');
    const vids = videoList(j.videos);
    const further = notCited(j.links, j.sources); // a page cited under 출처 is not listed twice
    const related = relatedEl(further);
    // the same journey told by another book (아브라함서 ↔ 창세기), either way round
    const alsoTold = relatedJourneys(j, ds.journeys).map(o => {
      const oc = colById.get(o.collection);
      const b = el('button', { class: 'pc-journey', type: 'button', 'data-journey': o.id }, [
        el('span', { class: 'sw', style: `--c:${oc ? oc.color : '#111'}`, 'aria-hidden': 'true' }),
        el('span', { class: 'pc-journey__t', text: `${o.title} · ${oc ? oc.nameKo : o.collection}` }),
        el('span', { class: 'pc-journey__y num', text: formatYear(o.year, o.circa) }),
      ]);
      b.addEventListener('click', () => store.set({ selectedJourneyId: o.id, step: 0, player: false }));
      return b;
    });
    const jsec = (title, nav, count, kids) => el('section', { class: 'jd__sec', 'data-nav': nav, ...(count ? { 'data-count': String(count) } : {}) }, [
      el('h3', { class: 'sec-label' }, [el('span', { text: title }), count ? el('span', { class: 'sec-label__num num', text: String(count) }) : null]),
      ...kids,
    ]);
    // other routes scholars propose (drawn faint on the map, never played), each with its note and sources
    const alts = (j.alternates || []).map(a => el('div', { class: 'jd-alt', style: `--c:${color}` }, [
      el('p', { class: 'jd-alt__h' }, [el('span', { class: 'ln ln--alt', 'aria-hidden': 'true' }), el('span', { text: a.nameKo })]),
      a.note ? el('p', { class: 'jd-alt__nt', text: a.note }) : null,
      sourceGroupsEl(a.sources, 'd-sources'),
    ]));
    const body = [
      el('ol', { class: 'stops', 'aria-label': '정거장 순서', 'data-nav': '정거장', 'data-count': String(j.stops.length) }, j.stops.map((_, i) => stopRow(j, i, state, color))),
      alts.length ? jsec('다른 학설 경로', '다른 학설', alts.length, alts) : null,
      alsoTold.length ? jsec('함께 보기', '함께 보기', alsoTold.length, alsoTold) : null,
      vids.length ? jsec('관련 영상', '영상', vids.length, vids) : null,
      related ? jsec('관련 자료', '관련 자료', relatedCount(further), [related]) : null,
      srcEl ? el('section', { class: 'jd__src', 'data-nav': '출처' }, [el('h3', { class: 'sec-label', text: '여정 출처' }), srcEl]) : null,
    ].filter(Boolean);
    const head = el('header', { class: 'jd__head sheet-drag peek-end' }, [
      el('div', { class: 'kicker' }, [
        el('span', { class: 'sw', style: `--c:${color}`, 'aria-hidden': 'true' }),
        el('span', { text: col ? col.nameKo : j.collection }),
        el('span', { class: 'kicker__m num', text: formatYear(j.year, j.circa) }),
        isSchematicJourney(j) ? schTag() : null,
      ]),
      el('h2', { class: 'jd__title', text: j.title }),
      key,
    ]);
    // the section nav sits right under the title; the summary and 여정 재생 are its first section
    const intro = el('div', { class: 'jd__intro', 'data-nav': '요약' }, [
      j.summary ? el('p', { class: 'jd__sum', text: j.summary }) : null,
      j.orderApproximate ? el('p', { class: 'jd__order', text: '복음서마다 사건의 순서가 달라, 정거장의 순서는 대략적입니다.' }) : null,
      // stop count, then the approximate length of the drawn route and the documented duration
      el('div', { class: 'jd__meta' }, [
        el('span', { text: `${j.stops.length}곳` }),
        ...journeyTotals(j, segs).map(t => el('span', { class: 'num', text: t })),
      ]),
      play,
      // sources, videos and links arrive with the journey's own file (js/core/lazy.js)
      detailNote(journeyDetail && journeyDetail(j)),
    ]);
    if (jdNav) jdNav.destroy();
    const nav = jdNav = sectionNav(jd, [intro, ...body], { label: '여정 구역' });
    jd.replaceChildren(back, head, ...(nav ? [nav.nav] : []), intro, ...body);
    jd.scrollTop = keepScroll;
    jdFor = j.id;
  }

  // a narrowed ruler range, said at the top of the list so a shorter list explains itself (UI audit, UX 3)
  function rangeNote(state) {
    if (!state.yearRange) return null;
    const reset = el('button', { class: 'yr-note__reset', type: 'button', text: '전체 기간' });
    reset.addEventListener('click', () => store.set({ yearRange: null }));
    return el('p', { class: 'yr-note' }, [el('span', { class: 'yr-note__k', text: '연대' }), el('span', { class: 'num', text: rangeLabel(state.yearRange) }), reset]);
  }
  const inDrawer = () => !!browse.closest('#listdrawer');
  const searchLive = (s) => !!(s.queryLive && (s.query || '').trim());

  // ---------- render ----------
  const KEYS = ['collections', 'yearRange', 'query', 'view', 'selectedJourneyId', 'selectedPlaceId', 'surface', 'step', 'player', 'intro', 'detail', 'queryLive'];
  // 'detail' is what this panel shows of it: the open journey's files, else the list boxes' text — detail
  // arriving for a place card leaves the list and the journey (and its video frames) alone
  const detailKey = (state) => {
    const j = state.selectedJourneyId && index.journeyById.get(state.selectedJourneyId);
    return j && journeyDetail ? journeyDetail(j).key : listDetail().key;
  };
  let last = null;
  function render(state) {
    if (prophetPick && prophetPick.placeId !== state.selectedPlaceId) prophetPick = null; // moved elsewhere: the pick is spent
    const keys = KEYS.map(k => (k === 'detail' ? detailKey(state) : state[k]));
    if (last && keys.every((v, i) => v === last[i])) return;
    const prev = last;
    last = keys;
    for (const b of chips) {
      const on = state.collections.has(b.dataset.id);
      b.setAttribute('aria-pressed', String(on));
    }
    allBtn.textContent = state.collections.size === order.length ? '전체 해제' : '전체 선택';
    // `detail` (10): the 후기의 선지자 / 여성들의 이야기 text arrived after the first frame
    // `queryLive` (11): the results show over an open journey while the search is in use
    const listChanged = !prev || [0, 1, 2, 3, 4, 5, 6, 9, 10, 11].some(i => prev[i] !== keys[i]);
    if (state.selectedJourneyId) renderJourneyDetail(state);
    else {
      if (jdNav) { jdNav.destroy(); jdNav = null; }
      jd.replaceChildren(); jdFor = null;
    }
    // the list is hidden behind an open journey on wide screens, except for results while the search is in
    // use (layout.js data-search); on phones it stays in the drawer
    if (listChanged && (!state.selectedJourneyId || inDrawer() || searchLive(state))) {
      const top = list.scrollTop;
      const searching = !!(state.query || '').trim();
      list.replaceChildren(...(searching ? renderResults(state) : state.intro ? renderStart(state)
        : [rangeNote(state), ...(state.view === 'places' ? renderPlaces(state) : renderJourneys(state))].filter(Boolean)));
      if (searching) paintActive(); else { results = []; active = -1; paintActive(); }
      // a new query (or the other tab) starts at the top; anything else keeps the reader's place
      list.scrollTop = prev && prev[3] === keys[3] && prev[2] === keys[2] ? top : 0;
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
      if (!results.length || (s.selectedJourneyId && !inDrawer() && !searchLive(s))) return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { active = stepActive(active, e.key === 'ArrowDown' ? 1 : -1, results.length); paintActive(); return true; }
      if (e.key === 'Enter' && active >= 0) { openResult(results[active]); return true; }
      return false;
    },
    hasResults: () => results.length > 0,
    /** Draws the list again now (it just moved into the drawer, where it shows behind an open journey). */
    refresh() { last = null; render(store.get()); },
  };
}
