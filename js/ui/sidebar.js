import { visiblePlaces } from '../core/query.js';
import { googleSatelliteUrl } from '../core/commons.js';
import { setSatellite } from '../map/map.js';
import { formatSingleYear } from '../core/commons.js';
import { el } from './dom.js';
import { SHEET_LEVELS, getSheet, setSheet } from './sheet.js';

function parseYear(text) {
  const t = text.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isInteger(n) && n !== 0 ? n : NaN;
}

function journeyVisible(j, state) {
  if (!state.collections.has(j.collection)) return false;
  const r = state.yearRange;
  return !r || (j.year[0] <= r[1] && j.year[1] >= r[0]);
}

const yearSpan = (j) => `${formatSingleYear(j.year[0])} – ${formatSingleYear(j.year[1])}`;

/**
 * Renders filters and lists into `root`. `colorFor(placeId, state)` gives a place's chip color;
 * `map` is used for the satellite toggle. Returns {mapToggle}, a node the caller mounts over the map.
 */
export function renderSidebar(root, ds, index, store, { map, colorFor }) {
  root.textContent = '';

  // --- bottom-sheet handle (mobile only; hidden by CSS on desktop)
  const sheetBtn = el('button', { class: 'sheet-toggle', type: 'button', 'aria-label': '목록 높이 바꾸기' }, [
    el('span', { class: 'sheet-toggle__bar' }),
    el('span', { class: 'sheet-toggle__label', text: '목록' }),
  ]);
  sheetBtn.addEventListener('click', () => {
    setSheet(SHEET_LEVELS[(SHEET_LEVELS.indexOf(getSheet()) + 1) % SHEET_LEVELS.length]);
  });
  setSheet('peek');

  // --- collection tabs
  const tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': '경전 선택' });
  for (const c of ds.collections) {
    const b = el('button', { class: 'tab', type: 'button', 'data-id': c.id, 'aria-pressed': 'true' }, [
      el('span', { class: 'chip', style: `--c:${c.color}` }),
      el('span', { class: 'tab__name', text: c.nameKo }),
    ]);
    b.addEventListener('click', () => {
      const next = new Set(store.get().collections);
      if (next.has(c.id)) next.delete(c.id); else next.add(c.id);
      store.set({ collections: next });
    });
    tabs.append(b);
  }

  // --- search
  const search = el('input', {
    class: 'field', type: 'search', placeholder: '장소·사건 검색', 'aria-label': '장소·사건 검색', autocomplete: 'off',
  });
  search.addEventListener('input', () => store.set({ query: search.value }));

  // --- era
  const eraInput = (label) => el('input', {
    class: 'field field--year', type: 'number', step: '1', inputmode: 'numeric', 'aria-label': label,
    placeholder: label === '시작 연도' ? '-2000' : '2026',
  });
  const from = eraInput('시작 연도');
  const to = eraInput('끝 연도');
  const fromLabel = el('span', { class: 'era__label' });
  const toLabel = el('span', { class: 'era__label' });
  const applyEra = () => {
    const a = parseYear(from.value);
    const b = parseYear(to.value);
    const lo = Number.isNaN(a) ? null : a;
    const hi = Number.isNaN(b) ? null : b;
    fromLabel.textContent = formatSingleYear(lo);
    toLabel.textContent = formatSingleYear(hi);
    const yearRange = lo == null && hi == null ? null : [lo ?? -Infinity, hi ?? Infinity];
    store.set({ yearRange });
  };
  from.addEventListener('change', applyEra);
  to.addEventListener('change', applyEra);
  const era = el('div', { class: 'era' }, [
    el('div', { class: 'era__col' }, [from, fromLabel]),
    el('span', { class: 'era__dash', text: '~' }),
    el('div', { class: 'era__col' }, [to, toLabel]),
  ]);

  // --- lists
  const journeyCount = el('span', { class: 'count' });
  const journeyList = el('ul', { class: 'list' });
  const placeCount = el('span', { class: 'count' });
  const placeList = el('ul', { class: 'list' });
  const unmappedCount = el('span', { class: 'count' });
  const unmappedList = el('ul', { class: 'list list--muted' });
  const unmappedBox = el('details', { class: 'unmapped' }, [
    el('summary', { class: 'section-label' }, [el('span', { text: '위치 미상' }), unmappedCount]),
    unmappedList,
  ]);

  const section = (label, count, list) => el('section', { class: 'section' }, [
    el('h2', { class: 'section-label' }, [el('span', { text: label }), count]),
    list,
  ]);

  const scroller = el('div', { class: 'scroll' }, [
    section('여정', journeyCount, journeyList),
    section('장소', placeCount, placeList),
    unmappedBox,
  ]);

  root.append(
    sheetBtn,
    el('header', { class: 'brand' }, [
      el('h1', { class: 'brand__title', text: '경전 지도' }),
      el('span', { class: 'brand__sub', text: 'SCRIPTURE ATLAS' }),
    ]),
    el('div', { class: 'filters' }, [tabs, search, el('div', { class: 'section-label section-label--plain', text: '연대' }), era]),
    scroller,
  );

  // --- satellite toggle (mounted over the map)
  const terrainBtn = el('button', { class: 'seg', type: 'button', 'data-sat': 'false', text: '지형' });
  const satBtn = el('button', { class: 'seg', type: 'button', 'data-sat': 'true', text: '위성' });
  for (const b of [terrainBtn, satBtn]) {
    b.addEventListener('click', () => store.set({ satellite: b.dataset.sat === 'true' }));
  }
  const seg = el('div', { class: 'map-toggle', role: 'group', 'aria-label': '지도 종류' }, [terrainBtn, satBtn]);
  // Opens Google's satellite view at the current map centre/zoom (our imagery is low-res).
  const googleBtn = el('a', { class: 'map-google', href: '#', target: '_blank', rel: 'noopener', text: 'Google에서 크게 보기 ↗', hidden: true });
  const refreshGoogleHref = () => {
    const c = map.getCenter();
    googleBtn.href = googleSatelliteUrl([c.lng, c.lat], map.getZoom());
  };
  googleBtn.addEventListener('click', refreshGoogleHref);
  googleBtn.addEventListener('focus', refreshGoogleHref);
  googleBtn.addEventListener('pointerenter', refreshGoogleHref);
  const mapToggle = el('div', { class: 'map-tools' }, [seg, googleBtn]);

  function listItem({ id, title, meta, color, selected, onClick }) {
    const btn = el('button', { class: 'item', type: 'button', 'data-id': id, 'aria-current': selected ? 'true' : 'false' }, [
      el('span', { class: 'chip', style: `--c:${color}` }),
      el('span', { class: 'item__main' }, [
        el('span', { class: 'item__title', text: title }),
        meta ? el('span', { class: 'item__meta', text: meta }) : null,
      ]),
    ]);
    btn.addEventListener('click', onClick);
    return el('li', {}, [btn]);
  }

  const colorOf = new Map(ds.collections.map(c => [c.id, c.color]));

  function render(state) {
    for (const b of tabs.children) {
      const on = state.collections.has(b.dataset.id);
      b.setAttribute('aria-pressed', String(on));
    }
    terrainBtn.setAttribute('aria-pressed', String(!state.satellite));
    satBtn.setAttribute('aria-pressed', String(state.satellite));
    googleBtn.hidden = !state.satellite;

    const journeys = ds.journeys.filter(j => journeyVisible(j, state));
    journeyCount.textContent = journeys.length;
    journeyList.replaceChildren(...journeys.map(j => listItem({
      id: j.id, title: j.title, meta: yearSpan(j), color: colorOf.get(j.collection) || '#111',
      selected: state.selectedJourneyId === j.id,
      onClick: () => store.set({ selectedJourneyId: j.id, step: 0 }),
    })));
    if (!journeys.length) journeyList.append(el('li', { class: 'empty', text: '표시할 여정이 없습니다' }));

    const { mapped, unmapped } = visiblePlaces(index, ds, state);
    const placeRow = (p) => {
      return listItem({
        id: p.id, title: p.nameKo, meta: p.modern ? `${p.nameEn} · 오늘날 ${p.modern.nameKo}` : p.nameEn, color: colorFor(p.id, state),
        selected: state.selectedPlaceId === p.id,
        onClick: () => {
          store.set({ selectedPlaceId: p.id });
          if (p.coord) map.easeTo({ center: p.coord, zoom: Math.max(map.getZoom(), 6), duration: 600 });
        },
      });
    };
    placeCount.textContent = mapped.length;
    placeList.replaceChildren(...mapped.map(placeRow));
    if (!mapped.length) placeList.append(el('li', { class: 'empty', text: '조건에 맞는 장소가 없습니다' }));

    unmappedCount.textContent = unmapped.length;
    unmappedBox.hidden = unmapped.length === 0;
    unmappedList.replaceChildren(...unmapped.map(placeRow));
  }

  let lastSat = false;
  const onState = (state) => {
    render(state);
    if (state.satellite !== lastSat) { lastSat = state.satellite; setSatellite(map, state.satellite); }
  };
  store.subscribe(onState);
  onState(store.get());
  return { mapToggle };
}
