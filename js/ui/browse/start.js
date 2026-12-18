// The first-visit start panel (d1): what you can do here — featured journeys, search examples, the ruler,
// the Book of Mormon schematic.
import { placeCount } from '../../core/query.js';
import { formatYear } from '../../core/commons.js';
import { el } from '../dom.js';

/** Returns {renderStart, example}; `example(q)` is a link that runs the search `q` (also under no results). */
export function createStart({ ds, index, act, colById, howto = null }) {
  // ---------- first-visit start panel (d1): what you can do here ----------
  const FEATURED = ['paul-journey-2', 'ot-exodus', 'dc-pioneer-trek', 'bom-lehi-arabia'];
  /** A search example (행 17, 나부, 시내 산): a link that runs it. */
  const example = (q) => {
    const b = el('button', { class: 'start__ex', type: 'button', text: q });
    b.addEventListener('click', () => {
      act.runExample(q);
      const i = document.querySelector('.search__input'); if (i) i.focus();
    });
    return b;
  };
  function renderStart(state) {
    // the same count as the 장소 tab (M4): places some list shows, not every place in the data
    const nPlaces = placeCount(index, ds, state);
    const feat = FEATURED.map(id => index.journeyById.get(id)).filter(j => j && state.collections.has(j.collection));
    const all = el('button', { class: 'start__all', type: 'button', text: `여정 ${ds.journeys.length}개 모두 보기 →` });
    all.addEventListener('click', () => act.showAllJourneys());
    return [el('div', { class: 'start' }, [
      el('h2', { class: 'start__t', text: '경전의 장소와 여정을 지도에서 따라가 보세요' }),
      el('p', { class: 'start__p', text: `구약부터 교회 역사까지, 장소 ${nPlaces}곳과 여정 ${ds.journeys.length}개를 담았습니다.` }),
      // F5 the first-visit guide again (wide screens; phones have it as a row in the menu list)
      howto ? howto.link('start__howto') : null,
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
            b.addEventListener('click', () => act.journeyFromStart(j.id));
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
  return { renderStart, example };
}
