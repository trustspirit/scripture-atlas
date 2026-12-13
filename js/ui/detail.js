import { placeItems } from '../core/query.js';
import { commonsThumbUrl, commonsPageUrl, googleMapsUrl, googleSatelliteUrl, formatYear } from '../core/commons.js';
import { collectSources } from '../core/sources.js';
import { el } from './dom.js';
import { sourceGroupsEl } from './sources.js';

const CERTAINTY_BADGE = { probable: '추정 위치', unknown: '위치 미상' };

const link = (label, url, cls = 'link') =>
  el('a', { class: cls, href: url, target: '_blank', rel: 'noopener', text: label });

function section(title, children) {
  return el('section', { class: 'd-section' }, [el('h3', { class: 'd-label', text: title }), ...[].concat(children)]);
}

function photoFigure(photo) {
  if (!photo || !photo.file) return null;
  const img = el('img', {
    class: 'd-photo__img', src: commonsThumbUrl(photo.file, 640), alt: photo.caption || '',
    loading: 'lazy', referrerpolicy: 'no-referrer',
  });
  const fig = el('figure', { class: 'd-photo' }, [
    img,
    el('figcaption', { class: 'd-photo__cap' }, [
      el('span', { text: `사진: ${photo.author} · ${photo.license} · ` }),
      link('Wikimedia Commons', commonsPageUrl(photo.file)),
    ]),
  ]);
  // A failed Commons load hides the whole figure; the rest of the card is unaffected.
  img.addEventListener('error', () => { fig.hidden = true; });
  return fig;
}

/**
 * Renders the detail card for `placeId` into `root`. Event/journey/hymn/saints lists respect the
 * active filters in `store`.
 */
export function renderDetail(root, placeId, ds, index, store) {
  const place = index.placeById.get(placeId);
  root.textContent = '';
  if (!place) return;
  const state = store.get();
  const items = placeItems(index, placeId, state);
  const colorOf = new Map(ds.collections.map(c => [c.id, c]));

  const close = el('button', { class: 'd-close', type: 'button', 'aria-label': '상세 닫기' }, [
    el('span', { class: 'd-close__desk', text: '닫기 ×' }),
    el('span', { class: 'd-close__mob', text: '← 목록' }),
  ]);
  close.addEventListener('click', () => store.set({ selectedPlaceId: null }));

  const head = el('header', { class: 'd-head' }, [
    el('h2', { class: 'd-title', text: place.nameKo }),
    el('div', { class: 'd-en', text: place.nameEn }),
  ]);

  const modern = place.modern
    ? el('div', { class: 'd-modern' }, [
      el('div', { class: 'd-modern__line' }, [
        el('span', { class: 'd-modern__label', text: '오늘날' }),
        el('span', { class: 'd-modern__name', text: `${place.modern.nameKo}${place.modern.nameEn ? ` (${place.modern.nameEn})` : ''} · ${place.modern.country}` }),
      ]),
      place.modern.note ? el('div', { class: 'd-modern__note', text: place.modern.note }) : null,
    ])
    : null;

  const badge = CERTAINTY_BADGE[place.certainty]
    ? el('div', { class: 'd-certainty' }, [
      el('span', { class: 'd-badge', text: CERTAINTY_BADGE[place.certainty] }),
      place.certaintyNote ? el('p', { class: 'd-note', text: place.certaintyNote }) : null,
    ])
    : null;

  const parts = [close, photoFigure(place.photos && place.photos[0]), head, modern, badge];
  if (place.summary) parts.push(el('p', { class: 'd-summary', text: place.summary }));
  if (place.background) parts.push(section('역사적 배경', el('p', { class: 'd-text', text: place.background })));

  if (items.events.length) {
    parts.push(section('경전 사건', el('ul', { class: 'd-list' }, items.events.map(e => {
      const col = colorOf.get(e.collection);
      return el('li', { class: 'd-event' }, [
        el('div', { class: 'd-event__top' }, [
          el('span', { class: 'd-colname' }, [
            el('span', { class: 'chip', style: `--c:${col ? col.color : '#111'}` }),
            el('span', { text: col ? col.nameKo : e.collection }),
          ]),
          el('span', { class: 'd-year', text: formatYear(e.year, e.circa) }),
        ]),
        el('div', { class: 'd-event__title', text: e.title }),
        e.text ? el('p', { class: 'd-text', text: e.text }) : null,
        e.refs && e.refs.length ? el('div', { class: 'd-refs', text: e.refs.join(' · ') }) : null,
      ]);
    }))));
  }

  if (items.journeys.length) {
    parts.push(section('지나는 여정', el('ul', { class: 'd-list' }, items.journeys.map(j => {
      const col = colorOf.get(j.collection);
      const btn = el('button', { class: 'd-jbtn', type: 'button' }, [
        el('span', { class: 'chip', style: `--c:${col ? col.color : '#111'}` }),
        el('span', { class: 'd-jbtn__title', text: j.title }),
        el('span', { class: 'd-year', text: formatYear(j.year, j.circa) }),
      ]);
      btn.addEventListener('click', () => store.set({ selectedJourneyId: j.id, step: 0 }));
      return el('li', {}, [btn]);
    }))));
  }

  if (items.saints.length) {
    parts.push(section('「성도들」', el('ul', { class: 'd-list' }, items.saints.map(s => el('li', { class: 'd-row' }, [
      link(`${s.volume}권 ${s.chapter}장 ${s.titleKo}`, s.url),
    ])))));
  }

  if (items.hymns.length) {
    parts.push(section('찬송가', el('ul', { class: 'd-list' }, items.hymns.map(h => {
      const no = h.numbers && (h.numbers.ko ? `${h.numbers.ko}장` : h.numbers.hfhc ? `Hymn ${h.numbers.hfhc}` : '');
      const kind = h.places.find(p => p.placeId === placeId);
      return el('li', { class: 'd-row' }, [
        el('span', { class: 'd-row__title', text: `${no ? no + ' ' : ''}${h.titleKo}` }),
        kind && kind.note ? el('span', { class: 'd-row__meta', text: kind.note }) : null,
      ]);
    }))));
  }

  if (place.links && place.links.length) {
    parts.push(section('자료', el('ul', { class: 'd-list' }, place.links.map(l =>
      el('li', { class: 'd-row' }, [link(l.label, l.url)])))));
  }
  if (place.coord) {
    const zoom = place.certainty === 'known' ? 16 : 12;
    parts.push(el('div', { class: 'd-section d-maplinks' }, [
      link('Google 지도에서 보기 ↗', googleMapsUrl(place.coord), 'link d-maplink'),
      link('Google 위성 지도로 자세히 보기 ↗', googleSatelliteUrl(place.coord, zoom), 'link d-maplink'),
    ]));
  }
  // Place sources + sources of the events shown above + the selected journey (when it passes here).
  const journey = state.selectedJourneyId ? index.journeyById.get(state.selectedJourneyId) : null;
  const shownJourney = journey && items.journeys.includes(journey) ? journey : null;
  const sourcesEl = sourceGroupsEl(collectSources(place, items.events, shownJourney));
  if (sourcesEl) parts.push(section('출처', sourcesEl));

  root.append(...parts.filter(Boolean));
}

/** Empty-state card for the desktop column when nothing is selected. */
export function renderDetailEmpty(root) {
  root.textContent = '';
  root.append(el('p', { class: 'd-empty', text: '지도의 점이나 목록의 장소를 선택하면 자세한 내용이 여기에 표시됩니다.' }));
}
