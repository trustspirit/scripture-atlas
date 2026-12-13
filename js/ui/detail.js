import { placeItems, placeCollection } from '../core/query.js';
import { googleMapsUrl, googleSatelliteUrl, formatYear } from '../core/commons.js';
import { collectSources } from '../core/sources.js';
import { el } from './dom.js';
import { sourceGroupsEl } from './sources.js';
import { photoFigure } from './photo.js';
import { icon } from './icons.js';
import { isMobile } from './sheet.js';
import { relationsOf, nodeOf, unplacedOf, refUrl } from '../core/schematic.js';

const RELATION_KIND_KO = { elevation: '높낮이', direction: '방향', distance: '거리', adjacent: '인접', within: '안에 있음', boundary: '경계' };

/** "개략도에서의 위치 근거": the text relations that place this node on the schematic, numbered as drawn. */
function schematicSection(sch, place, store) {
  const node = nodeOf(sch, place.id);
  const refLink0 = (r) => {
    const url = refUrl(r);
    return url ? el('a', { class: 'pc-ref pc-ref--link', href: url, target: '_blank', rel: 'noopener', text: r }) : el('span', { class: 'pc-ref', text: r });
  };
  const left = !node && unplacedOf(sch, place.id);
  if (left) {
    return section('개략도에서의 위치 근거', [el('p', { class: 'pc-schnote' }, [
      el('span', { text: `개략도에 그리지 않음 · ${left.note} ` }),
      ...left.refs.flatMap((r, i) => [i ? el('span', { text: ' ' }) : null, refLink0(r)]),
    ])]);
  }
  if (!node) return null;
  const rels = relationsOf(sch, place.id);
  const refLink = (r) => {
    const url = refUrl(r);
    return url ? el('a', { class: 'pc-ref pc-ref--link', href: url, target: '_blank', rel: 'noopener', text: r }) : el('span', { class: 'pc-ref', text: r });
  };
  const kids = [];
  if (store.get().surface !== 'schematic') {
    const btn = el('button', { class: 'pc-schbtn', type: 'button', text: '개략도에서 보기 →' });
    btn.addEventListener('click', () => store.set({ surface: 'schematic' }));
    kids.push(btn);
  }
  kids.push(el('p', { class: 'pc-schnote' }, [
    el('span', { text: `개략도 자리: ${node.note} · ` }),
    ...node.refs.flatMap((r, i) => [i ? el('span', { text: ' ' }) : null, refLink(r)]),
    node.disputed ? el('span', { class: 'disp', text: '위치 추정' }) : null,
  ]));
  if (rels.length) {
    kids.push(el('ol', { class: 'rels' }, rels.map((r, i) => el('li', { class: 'rel' }, [
      el('span', { class: `rel__n${r.disputed ? ' rel__n--d' : ''}`, text: String(i + 1), 'aria-hidden': 'true' }),
      el('div', { class: 'rel__b' }, [
        el('p', { class: 'rel__t' }, [el('span', { class: 'rel__k', text: RELATION_KIND_KO[r.kind] || '' }), el('span', { text: r.text })]),
        r.quote ? el('p', { class: 'rel__q', text: r.quote }) : null,
        el('div', { class: 'rel__r' }, [...r.refs.map(refLink), r.disputed ? el('span', { class: 'disp', text: '해석에 따라 다름' }) : null]),
      ]),
    ]))));
  }
  return section('개략도에서의 위치 근거', kids, rels.length);
}

const CERTAINTY_BADGE = { probable: '추정 위치', unknown: '위치 미상' };

const link = (label, url, cls = 'link') =>
  el('a', { class: cls, href: url, target: '_blank', rel: 'noopener', text: label });

function section(title, children, count) {
  return el('section', { class: 'pc-sec' }, [
    el('h3', { class: 'sec-label' }, [el('span', { text: title }), count ? el('span', { class: 'sec-label__num num', text: String(count) }) : null]),
    ...[].concat(children),
  ]);
}

/**
 * Renders the place drawer for `placeId` into `root` (a bar with the close button + a scrolling card).
 * Event/journey/hymn/saints lists respect the active filters in `store`.
 */
export function renderDetail(root, placeId, ds, index, store, { sch = null } = {}) {
  const place = index.placeById.get(placeId);
  root.textContent = '';
  if (!place) return;
  const state = store.get();
  const items = placeItems(index, placeId, state);
  const colorOf = new Map(ds.collections.map(c => [c.id, c]));
  const mainCol = colorOf.get(placeCollection(index, ds, placeId, state));

  const close = el('button', { class: 'drawer__close', type: 'button', 'aria-label': '장소 카드 닫기' }, [icon('close')]);
  close.addEventListener('click', () => store.set({ selectedPlaceId: null }));
  const bar = el('div', { class: 'drawer__bar' }, [
    el('span', { class: 'drawer__kicker' }, [el('b', { text: '장소' }), mainCol ? el('span', { text: ` · ${mainCol.nameKo}` }) : null]),
    close,
  ]);

  const frameWidth = root.clientWidth || (window.innerWidth < 900 ? window.innerWidth : 440);
  const parts = [photoFigure(place.photos && place.photos[0], { frameWidth, cls: 'pc-photo' })];

  parts.push(el('header', { class: 'pc-head' }, [
    el('h2', { class: 'pc-name', text: place.nameKo }),
    el('span', { class: 'pc-en', text: place.nameEn }),
  ]));

  if (place.modern) {
    const m = place.modern;
    parts.push(el('dl', { class: 'pc-modern' }, [
      el('dt', { text: '오늘날' }),
      el('dd', {}, [
        el('b', { text: `${m.nameKo}${m.nameEn ? ` (${m.nameEn})` : ''}` }),
        el('span', { text: ` · ${m.country}` }),
        m.note ? el('span', { class: 'pc-note', text: m.note }) : null,
      ]),
    ]));
  }

  if (CERTAINTY_BADGE[place.certainty]) {
    // The note (e.g. "학자들의 제안 위치이며 교회 공식 위치가 아닙니다.") stays visible, never collapsed.
    parts.push(el('div', { class: 'pc-cert' }, [
      el('span', { class: 'pc-badge', text: CERTAINTY_BADGE[place.certainty] }),
      place.certaintyNote ? el('p', { class: 'pc-cert__note', text: place.certaintyNote }) : null,
    ]));
  }

  if (place.summary) parts.push(el('p', { class: 'pc-summary', text: place.summary }));
  if (place.background) parts.push(section('역사적 배경', el('p', { class: 'pc-text', text: place.background })));
  parts.push(schematicSection(sch, place, store));

  if (items.events.length) {
    parts.push(section('경전 사건', items.events.map(e => {
      const col = colorOf.get(e.collection);
      return el('article', { class: 'pc-ev' }, [
        el('div', { class: 'pc-ev__meta' }, [
          el('span', { class: 'sw', style: `--c:${col ? col.color : '#111'}`, 'aria-hidden': 'true' }),
          el('span', { text: col ? col.nameKo : e.collection }),
          el('span', { class: 'pc-ev__year num', text: formatYear(e.year, e.circa) }),
        ]),
        el('h4', { class: 'pc-ev__title', text: e.title }),
        e.text ? el('p', { class: 'pc-text', text: e.text }) : null,
        e.refs && e.refs.length ? el('div', { class: 'pc-refs' }, e.refs.map(r => el('span', { class: 'pc-ref', text: r }))) : null,
      ]);
    }), items.events.length));
  }

  if (items.journeys.length) {
    parts.push(section('이곳을 지나는 여정', items.journeys.map(j => {
      const col = colorOf.get(j.collection);
      const btn = el('button', { class: 'pc-journey', type: 'button' }, [
        el('span', { class: 'sw', style: `--c:${col ? col.color : '#111'}`, 'aria-hidden': 'true' }),
        el('span', { class: 'pc-journey__t', text: j.title }),
        el('span', { class: 'pc-journey__y num', text: formatYear(j.year, j.circa) }),
      ]);
      // On phones the card and the journey share one sheet: close the card so the journey shows.
      btn.addEventListener('click', () => store.set({ selectedJourneyId: j.id, step: 0, player: false, view: 'journeys', ...(isMobile() ? { selectedPlaceId: null } : {}) }));
      return btn;
    })));
  }

  if (items.saints.length) {
    parts.push(section('「성도들」', el('ul', { class: 'pc-list' }, items.saints.map(s => el('li', {}, [
      link(`${s.volume}권 ${s.chapter}장 ${s.titleKo}`, s.url),
    ])))));
  }

  if (items.hymns.length) {
    parts.push(section('찬송가', el('ul', { class: 'pc-list' }, items.hymns.map(h => {
      const no = h.numbers && (h.numbers.ko ? `${h.numbers.ko}장` : h.numbers.hfhc ? `Hymn ${h.numbers.hfhc}` : '');
      const kind = h.places.find(p => p.placeId === placeId);
      return el('li', {}, [
        el('span', { class: 'pc-list__t', text: `${no ? no + ' ' : ''}${h.titleKo}` }),
        kind && kind.note ? el('span', { class: 'pc-list__m', text: kind.note }) : null,
      ]);
    }))));
  }

  if (place.links && place.links.length) {
    parts.push(section('자료', el('ul', { class: 'pc-list' }, place.links.map(l => el('li', {}, [link(l.label, l.url)])))));
  }
  if (place.coord) {
    const zoom = place.certainty === 'known' ? 16 : 12;
    parts.push(el('div', { class: 'pc-sec pc-maplinks' }, [
      link('Google 지도에서 보기 ↗', googleMapsUrl(place.coord), 'pc-maplink'),
      link('Google 위성 지도로 자세히 보기 ↗', googleSatelliteUrl(place.coord, zoom), 'pc-maplink'),
    ]));
  }
  // Place sources + sources of the events shown above + the selected journey (when it passes here).
  const journey = state.selectedJourneyId ? index.journeyById.get(state.selectedJourneyId) : null;
  const shownJourney = journey && items.journeys.includes(journey) ? journey : null;
  const sourcesEl = sourceGroupsEl(collectSources(place, items.events, shownJourney));
  if (sourcesEl) parts.push(section('출처', sourcesEl));

  const card = el('div', { class: 'drawer__card' }, parts.filter(Boolean));
  root.append(bar, card);
}
