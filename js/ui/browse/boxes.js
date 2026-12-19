// The index's two boxes of people: 후기의 선지자 (Task 34, data/prophets.json) and 여성들의 이야기 (Task 35,
// data/women.json). A row opens its first place, a chip that place or journey; only the row or chip
// clicked is marked current (several share a place).
import { formatSingleYear } from '../../core/commons.js';
import { mapPadding } from '../layout.js';
import { freeCamera } from '../../core/padding.js';
import { prophetRows, spanLabel, prophetKey, isProphetCurrent } from '../../core/prophets.js';
import { womenRows, lifeLabel } from '../../core/women.js';
import { displayName } from '../../core/people.js';
import { el, detailNote } from '../dom.js';

/** `ctx` = the index panel's context (browse.js). Returns {prophetsBox, womenBox, spend}. */
export function createBoxes({ ds, index, store, act, map, colById, listDetail, listRetry }) {
  // ---------- 후기의 선지자 (Task 34): the Presidents of the Church in order, from data/prophets.json ----------
  let lastProphetsOpen = false;
  // The row or chip last clicked here. Seven presidents share 솔트레이크밸리, so "is the selected place" alone
  // would mark (and scroll to) every row on that place; only the clicked one is current.
  let prophetPick = null;
  const openPlace = (p, key) => {
    prophetPick = key ? { key, placeId: p.id } : null;
    act.placeFromList(p.id);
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
        b.addEventListener('click', () => act.openJourney(j.id));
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
          el('span', { text: displayName(w) }), // 마리아 (막달라): two Marys told apart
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
        b.addEventListener('click', () => act.openJourney(j.id));
        return el('li', {}, [b]);
      });
      return el('div', { class: 'prophet woman' }, [
        head,
        w.story || w.summary ? el('p', { class: 'prophet__sum woman__sum', text: w.story || w.summary }) : null,
        el('ul', { class: 'prophet__stops woman__stops', 'aria-label': `${displayName(w)}의 장소` }, [...chips, ...journeys]),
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

  return {
    prophetsBox,
    womenBox,
    /** The selection moved elsewhere: the pick is spent. */
    spend(state) { if (prophetPick && prophetPick.placeId !== state.selectedPlaceId) prophetPick = null; },
  };
}
