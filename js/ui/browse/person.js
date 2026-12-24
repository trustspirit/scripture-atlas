// F3 the person card, in the index where a journey's detail shows (phones: the sheet): the person's name, who
// they were, how many events and journeys, a note that the filters are set aside, then the event shown with
// the journey player's ‹ 이전 · 다음 › controls (its text's names open other people), the numbered list of
// all their events in time order, their journeys and the sources. The marks on the map are js/ui/person.js.
import { whenText } from '../../core/chrono.js';
import { displayName, countsLabel, PERSON_FILTER_NOTE } from '../../core/people.js';
import { el, refEl, detailNote, focusKey, refocus } from '../dom.js';
import { shareButton, linkTo } from '../share.js';
import { icon } from '../icons.js';
import { lifeLabel } from '../../core/women.js';
import { sourceGroupsEl } from '../sources.js';
import { sectionNav } from '../sectionnav.js';
import { eventTextEl } from '../names.js';
import { schTag } from './common.js';
import { studyEl } from '../study.js';
import { relatedEl, relatedCount } from '../media.js';
import { notCited } from '../../core/related.js';
import { entriesFor } from '../../core/study.js';
import { timelineUrl } from '../../core/timeline.js';

const WHERE_NONE = { none: '장소 기록 없음', unknown: '위치 미상' };

/** `jd` is the index's detail element (shared with the journey detail). Returns {render, clear}. */
export function createPersonDetail({ index, act, sch, colById, people, personStops, openList, stepBack = () => false, listDetail = () => ({ status: 'ready' }), listRetry = () => {}, study = () => null, eventsDetail = null }, { jd, inDrawer }) {
  /** data/people.json's text (summary, story, sources): its status, with 다시 시도. */
  const textDetail = () => ({ status: listDetail().status, retry: listRetry });
  let shownFor = null;
  let shownStep = -1;
  let nav = null;
  // the one live region that says the event shown, 「n / N · 제목」, as the reader steps (review I1): made once,
  // beside the detail (not in it, which is drawn again on every step), so it is never a new node
  const live = el('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  let said = null; // {id, at}: the person and event last said
  /** Says the event shown, with the person's name the first time for that person; nothing when it is the same. */
  const say = (p, at) => {
    if (!live.isConnected && jd.parentNode) jd.after(live);
    const id = p ? p.id : null;
    if (said && said.id === id && said.at === at) return;
    live.textContent = !p ? '' : said && said.id === id ? at : [displayName(p), at].filter(Boolean).join(' · ');
    said = { id, at };
  };

  /** Where the event happened, as its row and the event block say it. */
  function whereEl(s) {
    if (!s.place) return el('span', { class: 'pd-where pd-where--none', text: WHERE_NONE.none });
    return el('span', { class: 'pd-where' }, [
      el('span', { text: s.place.nameKo }),
      s.view === 'schematic' ? schTag() : s.view === 'none' ? el('small', { class: 'stop__flag', text: WHERE_NONE.unknown }) : null,
    ]);
  }

  /** The event shown: its place, title, text (names tappable), refs and the place card. */
  function nowEl(s, idx, color, self) {
    const e = s.event;
    const col = colById.get(e.collection);
    const card = s.place ? el('button', { class: 'now__card pd-now__card', type: 'button', text: s.view === 'schematic' ? '개략도의 장소 카드 보기' : '장소 카드 보기' }) : null;
    if (card) card.addEventListener('click', () => act.placeFromList(s.place.id));
    return el('article', { class: 'pd-now', style: `--c:${color}` }, [
      el('div', { class: 'pc-ev__meta' }, [
        el('span', { class: 'sw', style: `--c:${col ? col.color : '#111'}`, 'aria-hidden': 'true' }),
        el('span', { text: col ? col.nameKo : e.collection }),
        el('span', { class: 'pc-ev__year num', text: whenText(e) }),
      ]),
      el('h3', { class: 'pd-now__t', text: e.title }),
      el('p', { class: 'pd-now__w' }, [whereEl(s)]),
      // the person's own name stays text: it would open the card it is in
      eventTextEl(e, idx, (id) => act.personFromCard(id), 'pc-text', { exclude: self })
        || (eventsDetail ? detailNote(eventsDetail(self), '설명을 불러오지 못했습니다') : null),
      e.refs && e.refs.length ? el('div', { class: 'pc-refs' }, e.refs.map(r => refEl(r))) : null,
      card,
      studyEl(study(), e.refs),
    ]);
  }

  function render(state) {
    const idx = people();
    const p = idx && idx.byId.get(state.selectedPersonId);
    if (nav) { nav.destroy(); nav = null; }
    const back = el('button', { class: 'jd__back', type: 'button' }, [icon('back'), el('span', { text: '인물 보기 닫기' })]);
    back.addEventListener('click', () => {
      // stacked (opened from a name in a card): one step Back, as Back and Esc do — to the previous person at
      // its step, or the card the name was in
      if (state.stacked && stepBack()) return;
      act.closePerson();
      if (inDrawer() && openList) openList(); // phones: the list is in the drawer, where it was left
    });
    if (!p) {
      // an unknown id: ui/person.js closes the view
      jd.replaceChildren(back);
      shownFor = null;
      return;
    }
    // the same person and event drawn again (text arriving): the reader's place kept; another event: from the
    // top, where the event shown is
    const keep = shownFor === p.id && shownStep === (state.personStep || 0) ? jd.scrollTop : 0;
    const stops = personStops(p.id);
    const last = Math.max(0, stops.length - 1);
    const step = Math.min(state.personStep || 0, last);
    const main = colById.get(p.collections[0]);
    const color = main ? main.color : '#111';
    const journeys = (p.journeyIds || []).map(id => index.journeyById.get(id)).filter(Boolean);
    const go = (n) => { const s = stops[Math.max(0, Math.min(last, n))]; act.personStepTo(n, last, s && s.place ? s.place.id : null); };

    // ‹ 이전 · n / N · 다음 ›: the journey player's controls (css/player.css .pl-btn), at the head so a phone's
    // sheet shows them at peek
    const prev = el('button', { class: 'pl-btn', type: 'button', 'aria-label': '이전 사건', 'data-refocus': 'prev' }, [icon('prev'), el('span', { class: 'pl-btn__t', text: '이전' })]);
    const next = el('button', { class: 'pl-btn', type: 'button', 'aria-label': '다음 사건', 'data-refocus': 'next' }, [el('span', { class: 'pl-btn__t', text: '다음' }), icon('next')]);
    prev.disabled = step <= 0;
    next.disabled = step >= last;
    prev.addEventListener('click', () => go(step - 1));
    next.addEventListener('click', () => go(step + 1));
    const stepper = el('div', { class: 'pd-step peek-end' }, [
      prev,
      el('p', { class: 'pd-step__at' }, [el('b', { class: 'num', text: `${step + 1} / ${stops.length}` }), el('span', { text: stops[step] ? stops[step].event.title : '' })]),
      next,
    ]);

    const head = el('header', { class: 'jd__head pd__head sheet-drag' }, [
      el('div', { class: 'kicker' }, [
        el('span', { class: 'sw', style: `--c:${color}`, 'aria-hidden': 'true' }),
        el('span', { text: '인물' }),
        el('span', { class: 'kicker__m', text: p.collections.map(c => (colById.get(c) || {}).nameKo || c).join(' · ') }),
        shareButton(() => linkTo({ surface: state.surface, selectedPersonId: p.id, personStep: step }), 'detail'),
      ]),
      el('h2', { class: 'jd__title pd__name' }, [
        el('span', { text: p.nameKo }),
        p.qualifierKo ? el('small', { class: 'pd__q', text: p.qualifierKo }) : null,
      ]),
      // the English name, then the years of a life when known (the Church-history people)
      el('p', { class: 'pd__en' }, [el('span', { lang: 'en', text: p.nameEn }), p.life ? el('span', { class: 'num', text: ` · ${lifeLabel(p)}` }) : null]),
      stepper,
    ]);

    const timeline = timelineUrl(p.id);
    const intro = el('div', { class: 'jd__intro', 'data-nav': '요약' }, [
      stops[step] ? nowEl(stops[step], idx, color, p.id) : null,
      // the text lands with data/people.json (the names and events are there from the first frame)
      p.summary || p.story ? null : detailNote(textDetail()),
      p.summary ? el('p', { class: 'jd__sum', text: p.summary }) : null,
      // a woman of 여성들의 이야기: her longer story, under the one-line summary
      p.story ? el('p', { class: 'jd__sum', text: p.story }) : null,
      // when they lived, and the world then: the owner's timeline (core/timeline.js)
      timeline ? el('p', { class: 'pd__tl' }, [
        el('a', { class: 'link', href: timeline, target: '_blank', rel: 'noopener', text: '연대표에서 시대와 세계사 보기 ↗' }),
      ]) : null,
      el('div', { class: 'jd__meta' }, [el('span', { class: 'num', text: countsLabel(stops, journeys) })]),
      el('p', { class: 'pd__note', text: PERSON_FILTER_NOTE }),
    ]);

    const rows = stops.map((s, i) => {
      const cur = i === step;
      const b = el('button', { class: `stop pd-ev${cur ? ' stop--cur' : ''}`, type: 'button', style: `--c:${color}`, 'aria-current': cur ? 'step' : 'false', 'data-refocus': `row:${i}` }, [
        el('span', { class: 'stop__rail', 'aria-hidden': 'true' }, [el('span', { class: 'stop__n num', text: String(i + 1) })]),
        el('span', { class: 'stop__b' }, [
          el('span', { class: 'stop__nm' }, [el('span', { text: s.event.title })]),
          el('span', { class: 'stop__nt pd-ev__m' }, [el('span', { class: 'num', text: whenText(s.event) }), el('span', { text: ' · ' }), whereEl(s)]),
        ]),
      ]);
      b.addEventListener('click', () => go(i));
      return el('li', {}, [b]);
    });
    const list = el('ol', { class: 'stops pd-evs', 'aria-label': `${displayName(p)}의 사건, 시간 순서`, 'data-nav': '사건', 'data-count': String(stops.length) }, rows);

    const sec = (title, navLabel, count, kids) => el('section', { class: 'jd__sec', 'data-nav': navLabel, ...(count ? { 'data-count': String(count) } : {}) }, [
      el('h3', { class: 'sec-label' }, [el('span', { text: title }), count ? el('span', { class: 'sec-label__num num', text: String(count) }) : null]),
      ...kids,
    ]);
    const journeyBtns = journeys.map((j) => {
      const jc = colById.get(j.collection);
      const b = el('button', { class: 'pc-journey', type: 'button', 'data-journey': j.id }, [
        el('span', { class: 'sw', style: `--c:${jc ? jc.color : '#111'}`, 'aria-hidden': 'true' }),
        el('span', { class: 'pc-journey__t', text: j.title }),
        el('span', { class: 'pc-journey__y num', text: whenText(j) }),
      ]);
      // the journey replaces the person in a Back entry of its own: Back returns to the person, at this step
      b.addEventListener('click', () => act.journeyFromPerson(j.id));
      return b;
    });
    const srcEl = sourceGroupsEl(p.sources, 'd-sources');
    const further = notCited(entriesFor(study(), 'people', p.id), p.sources);
    const furtherEl = relatedEl(further);
    const body = [
      list,
      journeyBtns.length ? sec('이 인물의 여정', '여정', journeyBtns.length, journeyBtns) : null,
      furtherEl ? sec('관련 자료', '관련 자료', relatedCount(further), [furtherEl]) : null,
      srcEl ? el('section', { class: 'jd__src', 'data-nav': '출처' }, [el('h3', { class: 'sec-label', text: '인물 출처' }), srcEl]) : null,
    ].filter(Boolean);
    nav = sectionNav(jd, [intro, ...body], { label: '인물 구역' });
    // the control the reader pressed keeps the focus: 다음 (or 이전 once 다음 is spent at the end), the row
    const had = focusKey(jd);
    jd.replaceChildren(back, head, ...(nav ? [nav.nav] : []), intro, ...body);
    jd.scrollTop = keep;
    if (had) refocus(jd, had === 'next' ? ['next', 'prev'] : had === 'prev' ? ['prev', 'next'] : [had], { preventScroll: !had.startsWith('row:') });
    const at = stops[step] ? `${step + 1} / ${stops.length} · ${stops[step].event.title}` : '';
    say(p, at);
    shownFor = p.id;
    shownStep = state.personStep || 0;
  }

  return {
    render,
    clear() {
      if (nav) { nav.destroy(); nav = null; }
      shownFor = null;
      shownStep = -1;
      say(null, '');
    },
  };
}
