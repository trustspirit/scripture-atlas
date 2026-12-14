import { visibleJourneys, visiblePlaces } from '../core/query.js';
import { googleSatelliteUrl } from '../core/commons.js';
import { el } from './dom.js';

const SEARCH_ICON = () => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '18'); svg.setAttribute('height', '18'); svg.setAttribute('viewBox', '0 0 18 18');
  svg.setAttribute('aria-hidden', 'true');
  const c = document.createElementNS(ns, 'circle');
  for (const [k, v] of Object.entries({ cx: 7.5, cy: 7.5, r: 6, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8 })) c.setAttribute(k, v);
  const p = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({ d: 'M12 12l5 5', stroke: 'currentColor', 'stroke-width': 1.8 })) p.setAttribute(k, v);
  svg.append(c, p);
  return svg;
};

/** 여정 N / 장소 N view switch. Rendered once in the top bar and once in the mobile sheet. */
export function modesEl(ds, index, store, cls) {
  const btn = (view, label) => {
    const count = el('span', { class: 'modes__num num' });
    const b = el('button', { class: 'modes__btn', type: 'button', 'data-view': view }, [el('span', { text: label }), count]);
    b.addEventListener('click', () => store.set({ view, selectedJourneyId: null, player: false, step: 0 }));
    return { b, count };
  };
  const j = btn('journeys', '여정');
  const p = btn('places', '장소');
  const nav = el('nav', { class: `modes ${cls}`, 'aria-label': '보기' }, [j.b, p.b]);
  const render = (s) => {
    for (const x of [j, p]) x.b.setAttribute('aria-pressed', String(s.view === x.b.dataset.view));
    j.count.textContent = visibleJourneys(index, ds, s).length;
    const { mapped, unmapped } = visiblePlaces(index, ds, s);
    p.count.textContent = mapped.length + unmapped.length;
  };
  store.subscribe(render);
  render(store.get());
  return nav;
}

/** Top bar: title, view switch, search, terrain/satellite. Returns {basemap} (moved over the map on phones). */
export function renderTopbar(root, ds, index, store, map) {
  const search = el('input', {
    class: 'search__input', type: 'search', autocomplete: 'off',
    placeholder: '여정, 장소, 오늘날 지명, 성구 검색 (예: 행 17)', 'aria-label': '여정, 장소, 오늘날 지명, 성구, 「성도들」 장 제목, 찬송가 제목 검색',
  });
  search.addEventListener('input', () => store.set({ query: search.value }));

  const terrainBtn = el('button', { class: 'basemap__btn', type: 'button', 'data-sat': 'false', text: '지형' });
  const satBtn = el('button', { class: 'basemap__btn', type: 'button', 'data-sat': 'true', text: '위성' });
  for (const b of [terrainBtn, satBtn]) b.addEventListener('click', () => store.set({ satellite: b.dataset.sat === 'true' }));
  // Opens Google's satellite view at the current map centre. MapLibre zoom uses 512px tiles, Google 256px: +1.
  const googleBtn = el('a', { class: 'basemap__google', href: '#', target: '_blank', rel: 'noopener', hidden: true }, [
    el('span', { text: 'Google 위성 ↗' }),
  ]);
  const refreshGoogleHref = () => {
    const c = map.getCenter();
    googleBtn.href = googleSatelliteUrl([c.lng, c.lat], map.getZoom() + 1);
  };
  for (const ev of ['click', 'focus', 'pointerenter']) googleBtn.addEventListener(ev, refreshGoogleHref);
  const basemap = el('div', { class: 'basemap', role: 'group', 'aria-label': '지도 종류' }, [terrainBtn, satBtn, googleBtn]);

  // 지도 | 몰몬경 개략도 — always available; the selection rules close what the other view cannot show.
  const surfBtn = (surface, label, short) => {
    const b = el('button', { class: 'surface__btn', type: 'button', 'data-surface': surface }, [
      el('span', { class: 'surface__long', text: label }), el('span', { class: 'surface__short', text: short }),
    ]);
    b.addEventListener('click', () => { if (store.get().surface !== surface) store.set({ surface }); });
    return b;
  };
  const mapBtn = surfBtn('map', '지도', '지도');
  const schBtn = surfBtn('schematic', '몰몬경 개략도', '개략도');
  const surfaceEl = el('div', { class: 'surface', role: 'group', 'aria-label': '보기 전환' }, [mapBtn, schBtn]);

  root.append(
    el('div', { class: 'brand' }, [
      el('h1', { class: 'brand__title', text: '경전 지도' }),
      el('span', { class: 'brand__sub', text: 'Scripture Atlas' }),
    ]),
    modesEl(ds, index, store, 'modes--top'),
    el('label', { class: 'search' }, [SEARCH_ICON(), search]),
    basemap,
    surfaceEl,
  );

  const render = (s) => {
    terrainBtn.setAttribute('aria-pressed', String(!s.satellite));
    satBtn.setAttribute('aria-pressed', String(s.satellite));
    googleBtn.hidden = !s.satellite;
    basemap.hidden = s.surface === 'schematic';
    for (const x of [mapBtn, schBtn]) x.setAttribute('aria-pressed', String(s.surface === x.dataset.surface));
    if (search.value !== s.query) search.value = s.query;
  };
  store.subscribe(render);
  render(store.get());
  return { basemap };
}
