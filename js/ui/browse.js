// Left index panel: collection chips + journey/place lists, or the selected journey's detail with
// its ordered stop list. While the player is open (desktop) it collapses to a narrow rail.
import { visibleJourneys, visiblePlaces, groupByCollection, placeCollection } from '../core/query.js';
import { formatYear } from '../core/commons.js';
import { journeySegments, legHowKo } from '../core/journey.js';
import { el } from './dom.js';
import { sourceGroupsEl } from './sources.js';
import { icon } from './icons.js';
import { mapPadding } from './layout.js';
import { isSchematicJourney, nodeOf } from '../core/schematic.js';
import { videoList, relatedEl, relatedCount } from './media.js';
import { sectionNav } from './sectionnav.js';

const schTag = () => el('span', { class: 'dtag', text: '개략도' });

/** "배로·걸어서 · 네압볼리에 상륙 (행 16:11)": how the leg from this stop went, and its note. */
function legText(stop, isLast) {
  if (isLast && !(stop.via && stop.via.length)) return '';
  const quote = stop.legQuote ? `“${stop.legQuote}” ${stop.legRef || ''}`.trim() : '';
  return [legHowKo(stop, { open: isLast }), stop.duration, quote, stop.legNote].filter(Boolean).join(' · ');
}

export function renderBrowse(root, ds, index, store, { map, sch = null }) {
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
  const filters = el('div', { class: 'filters', role: 'group', 'aria-label': '경전 선택' }, [...chips, allBtn]);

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
      if (p.coord) map.easeTo({ center: p.coord, zoom: Math.max(map.getZoom(), 6), duration: 600, padding: mapPadding() });
    });
    return b;
  }

  function renderJourneys(state) {
    const groups = groupByCollection(visibleJourneys(index, ds, state), order, j => j.collection);
    if (!groups.length) return [el('p', { class: 'empty', text: '조건에 맞는 여정이 없습니다' })];
    return groups.map(g => el('section', { class: 'grp-sec' }, [
      groupHead(g.id, colById.get(g.id).nameKo, g.items.length),
      ...g.items.map(j => journeyItem(j, state)),
    ]));
  }

  function renderPlaces(state) {
    const { mapped, unmapped } = visiblePlaces(index, ds, state);
    const byName = (a, b) => a.nameKo.localeCompare(b.nameKo, 'ko');
    const groups = groupByCollection(mapped.slice().sort(byName), order, p => placeCollection(index, ds, p.id, state));
    const out = groups.map(g => el('section', { class: 'grp-sec' }, [
      groupHead(g.id, g.id ? colById.get(g.id).nameKo : '기타', g.items.length),
      ...g.items.map(p => placeItem(p, state)),
    ]));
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
    if (rest.length) {
      const box = el('details', { class: 'grp-sec unmapped' }, [
        el('summary', { class: 'grp grp--toggle' }, [
          el('span', { class: 'grp__bar grp__bar--hollow', 'aria-hidden': 'true' }),
          el('span', { text: '위치 미상' }),
          el('span', { class: 'grp__num num', text: String(rest.length) }),
        ]),
        el('p', { class: 'unmapped__note', text: '지도에 점을 찍지 않은 곳입니다.' }),
        ...rest.slice().sort(byName).map(p => placeItem(p, state)),
      ]);
      if (rest.some(p => p.id === state.selectedPlaceId) || lastUnmappedOpen) box.open = true;
      box.addEventListener('toggle', () => { lastUnmappedOpen = box.open; });
      out.push(box);
    }
    if (!out.length) out.push(el('p', { class: 'empty', text: '조건에 맞는 장소가 없습니다' }));
    return out;
  }
  let lastUnmappedOpen = false;
  let lastSchOpen = false;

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
    back.addEventListener('click', () => store.set({ selectedJourneyId: null, player: false, step: 0, view: 'journeys' }));
    const play = el('button', { class: 'jd__play', type: 'button' }, [icon('play'), el('span', { text: '여정 재생' })]);
    play.addEventListener('click', () => store.set({ player: true }));
    const segs = journeySegments(j, index.placeById);
    const kinds = isSchematicJourney(j) ? [
      [true, 'trail', '여정 경로 (개략도)'],
      [j.stops.some(x => x.legDisputed), 'dashed', '방향은 해석에 따라 다름'],
    ].filter(k => k[0]) : [
      [segs.some(s => s.mode === 'land' && !s.dashed), 'land', '육로'],
      [segs.some(s => s.mode !== 'land'), 'sea', '뱃길'],
      [segs.some(s => s.mode === 'land' && s.dashed), 'dashed', '불확실'],
    ].filter(k => k[0]);
    const srcEl = sourceGroupsEl(j.sources, 'd-sources');
    const vids = videoList(j.videos);
    const related = relatedEl(j.links);
    const jsec = (title, nav, count, kids) => el('section', { class: 'jd__sec', 'data-nav': nav, ...(count ? { 'data-count': String(count) } : {}) }, [
      el('h3', { class: 'sec-label' }, [el('span', { text: title }), count ? el('span', { class: 'sec-label__num num', text: String(count) }) : null]),
      ...kids,
    ]);
    const body = [
      el('ol', { class: 'stops', 'aria-label': '정거장 순서', 'data-nav': '정거장', 'data-count': String(j.stops.length) }, j.stops.map((_, i) => stopRow(j, i, state, color))),
      vids.length ? jsec('관련 영상', '영상', vids.length, vids) : null,
      related ? jsec('관련 자료', '관련 자료', relatedCount(j.links), [related]) : null,
      srcEl ? el('section', { class: 'jd__src', 'data-nav': '출처' }, [el('h3', { class: 'sec-label', text: '여정 출처' }), srcEl]) : null,
    ].filter(Boolean);
    const head = el('header', { class: 'jd__head' }, [
      el('div', { class: 'kicker' }, [
        el('span', { class: 'sw', style: `--c:${color}`, 'aria-hidden': 'true' }),
        el('span', { text: col ? col.nameKo : j.collection }),
        el('span', { class: 'kicker__m num', text: formatYear(j.year, j.circa) }),
        isSchematicJourney(j) ? schTag() : null,
      ]),
      el('h2', { class: 'jd__title', text: j.title }),
    ]);
    // the section nav sits right under the title; the summary and 여정 재생 are its first section
    const intro = el('div', { class: 'jd__intro', 'data-nav': '요약' }, [
      j.summary ? el('p', { class: 'jd__sum', text: j.summary }) : null,
      el('div', { class: 'jd__meta' }, [
        el('span', { text: `${j.stops.length}곳` }),
        ...kinds.map(([, k, label]) => el('span', { class: 'jd__legend' }, [el('span', { class: `ln ln--${k}`, style: `--c:${color}`, 'aria-hidden': 'true' }), el('span', { text: label })])),
      ]),
      play,
    ]);
    if (jdNav) jdNav.destroy();
    const nav = jdNav = sectionNav(jd, [intro, ...body], { label: '여정 구역' });
    jd.replaceChildren(back, head, ...(nav ? [nav.nav] : []), intro, ...body, ...(nav ? [nav.cue] : []));
    jd.scrollTop = keepScroll;
    jdFor = j.id;
  }

  // ---------- render ----------
  const KEYS = ['collections', 'yearRange', 'query', 'view', 'selectedJourneyId', 'selectedPlaceId', 'surface', 'step', 'player'];
  let last = null;
  function render(state) {
    const keys = KEYS.map(k => state[k]);
    if (last && keys.every((v, i) => v === last[i])) return;
    const prev = last;
    last = keys;
    for (const b of chips) {
      const on = state.collections.has(b.dataset.id);
      b.setAttribute('aria-pressed', String(on));
    }
    allBtn.textContent = state.collections.size === order.length ? '전체 해제' : '전체 선택';
    const listChanged = !prev || [0, 1, 2, 3, 4, 5, 6].some(i => prev[i] !== keys[i]);
    if (state.selectedJourneyId) {
      renderJourneyDetail(state);
    } else {
      if (jdNav) { jdNav.destroy(); jdNav = null; }
      jd.replaceChildren(); jdFor = null;
      if (listChanged) {
        const top = list.scrollTop;
        list.replaceChildren(...(state.view === 'places' ? renderPlaces(state) : renderJourneys(state)));
        list.scrollTop = prev && prev[3] === keys[3] ? top : 0;
        const sel = list.querySelector('[aria-current="true"]');
        if (sel && prev && prev[5] !== keys[5]) sel.scrollIntoView({ block: 'nearest' });
      }
    }
  }
  store.subscribe(render);
  render(store.get());
}
