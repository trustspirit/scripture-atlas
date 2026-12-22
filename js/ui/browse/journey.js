// The open journey's detail in the index: its head, section nav, summary and 여정 재생, the ordered stop list,
// other proposed routes, the same journey in another book, videos, links and sources.
import { relatedJourneys } from '../../core/query.js';
import { whenText } from '../../core/chrono.js';
import { journeySegments, legHowKo, legVehicles, routeKey } from '../../core/journey.js';
import { VEHICLE_KO } from '../../core/vehicles.js';
import { headerTotals } from '../../core/totals.js';
import { isSchematicJourney, nodeOf } from '../../core/schematic.js';
import { notCited } from '../../core/related.js';
import { el, detailNote, focusKey, refocus, MODULE_FAILED } from '../dom.js';
import { routeKeyEl } from '../routekey.js';
import { sourceGroupsEl } from '../sources.js';
import { icon } from '../icons.js';
import { videoList, relatedEl, relatedCount } from '../media.js';
import { sectionNav } from '../sectionnav.js';
import { collapsibleList } from '../collapse.js';
import { schTag } from './common.js';
import { shareButton, linkTo } from '../share.js';

/**
 * "배로·육로로 · 네압볼리에 상륙 (행 16:11)": how the leg from this stop went, and its note. `how: false` leaves
 * the how out (the distance line names the vehicle instead).
 */
function legText(stop, isLast, { how = true } = {}) {
  if (isLast && !(stop.via && stop.via.length)) return '';
  const quote = stop.legQuote ? `“${stop.legQuote}” ${stop.legRef || ''}`.trim() : '';
  return [how ? legHowKo(stop, { open: isLast }) : '', stop.duration, quote, stop.legNote].filter(Boolean).join(' · ');
}

/** The recorded vehicles of the leg from this stop, in Korean ("열차", "우마차·증기선·역마차"); '' when none is. */
function vehicleText(stop, isLast) {
  if (isLast && !(stop.via && stop.via.length)) return '';
  const words = legVehicles(stop, { open: isLast }).map(v => VEHICLE_KO[v]).filter(Boolean);
  return words.filter((w, k) => w !== words[k - 1]).join('·');
}

/** `jd` is the detail's element; `inDrawer()` says the list lives in the phone drawer. Returns {render, clear}. */
export function createJourneyDetail({ ds, index, act, sch, colById, journeyDetail, openList, journeyMetrics = () => null }, { jd, inDrawer }) {
  // ---------- journey detail ----------
  /**
   * F2 distance and elevation under the summary: 「총 약 n km」, the climb, a note when some legs are measured
   * in a straight line, and the elevation profile (the current stop marked, stop 0 before any step). Nothing
   * for a journey with no metrics (the Book of Mormon schematic).
   */
  function metricsEl(j, entry, state, lib, metrics = null) {
    // the measuring modules did not load (a dynamic import): said, with 다시 시도
    if (metrics && metrics.status === 'failed' && metrics.retry) return detailNote(metrics, MODULE_FAILED);
    if (!entry || !lib) return null;
    const { markedStop, totalLabel, climbLabel, STRAIGHT_LINE_NOTE, profileEl } = lib;
    const current = markedStop(state.step, j.stops.length);
    return el('div', { class: 'jd-km' }, [
      el('p', { class: 'jd-km__t' }, [
        el('b', { class: 'num', text: totalLabel(entry) }),
        climbLabel(entry.ascent, entry.descent) ? el('span', { class: 'num', text: climbLabel(entry.ascent, entry.descent) }) : null,
        entry.straightLineLegs ? el('span', { class: 'jd-km__note', text: `${entry.straightLineLegs}개 구간은 ${STRAIGHT_LINE_NOTE}` }) : null,
      ]),
      profileEl(entry, j.stops.length, current),
    ]);
  }

  function stopRow(j, i, state, color, entry = null, lib = null) {
    const stop = j.stops[i];
    const last0 = j.stops.length - 1;
    // 「다음 정거장까지 약 n km · 열차」: the measured leg with its recorded vehicle (Task 61)
    const vehicle = vehicleText(stop, i === last0);
    const measured = entry && lib ? lib.legLabel(entry, i) : '';
    const km = measured ? [measured, vehicle].filter(Boolean).join(' · ') : '';
    const leg = legText(stop, i === last0, { how: !(measured && vehicle) });
    const place = index.placeById.get(stop.placeId);
    const last = j.stops.length - 1;
    const tag = i === 0 && last > 0 && j.stops[last].placeId === stop.placeId ? '출발·도착' : i === 0 ? '출발' : i === last ? '도착' : '';
    const unsure = stop.certainty === 'probable' || (place && place.certainty !== 'known');
    const cur = state.step === i && (state.player || state.step > 0);
    const b = el('button', {
      class: `stop${i === 0 ? ' stop--start' : ''}${i === last ? ' stop--end' : ''}${cur ? ' stop--cur' : ''}`,
      type: 'button', style: `--c:${color}`, 'aria-current': cur ? 'step' : 'false', 'data-refocus': `stop:${i}`,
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
        leg ? el('span', { class: 'stop__leg', text: leg }) : null,
        km ? el('span', { class: 'stop__km num', text: km }) : null,
      ]),
    ]);
    b.addEventListener('click', () => {
      act.stopFromList(i, place ? place.id : null);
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
      act.closeJourney();
      if (inDrawer() && openList) openList(); // phones: the list is in the drawer, where it was left
    });
    const play = el('button', { class: 'jd__play', type: 'button' }, [icon('play'), el('span', { text: '여정 재생' })]);
    play.addEventListener('click', () => act.openPlayer());
    const segs = journeySegments(j, index.placeById);
    const metrics = journeyMetrics(j);
    const entry = metrics && metrics.entry;
    const lib = metrics && metrics.lib; // core/metrics.js and ui/profile.js, loaded with the metrics file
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
        el('span', { class: 'pc-journey__y num', text: whenText(o) }),
      ]);
      b.addEventListener('click', () => act.openJourney(o.id));
      return b;
    });
    const jsec = (title, nav, count, kids) => el('section', { class: 'jd__sec', 'data-nav': nav, ...(count ? { 'data-count': String(count) } : {}) }, [
      el('h3', { class: 'sec-label' }, [el('span', { text: title }), count ? el('span', { class: 'sec-label__num num', text: String(count) }) : null]),
      ...kids,
    ]);
    // other routes scholars propose (drawn faint on the map, never played), each with its note and sources: rows
    // under the card rule (Task 62, ui/collapse.js) — 3 or fewer all open, else the first 3 open, the rest folded
    const altList = j.alternates || [];
    const alts = altList.length ? [collapsibleList(altList, a => ({
      title: a.nameKo, color, cls: 'jd-alt',
      meta: [el('span', { class: 'ln ln--alt', 'aria-hidden': 'true' }), el('span', { text: '지도에 흐린 선' })],
      body: [a.note ? el('p', { class: 'jd-alt__nt', text: a.note }) : null, sourceGroupsEl(a.sources, 'd-sources')],
    }))] : [];
    const body = [
      el('ol', { class: 'stops', 'aria-label': '정거장 순서', 'data-nav': '정거장', 'data-count': String(j.stops.length) }, j.stops.map((_, i) => stopRow(j, i, state, color, entry, lib))),
      altList.length ? jsec('다른 학설 경로', '다른 학설', altList.length, alts) : null,
      alsoTold.length ? jsec('함께 보기', '함께 보기', alsoTold.length, alsoTold) : null,
      vids.length ? jsec('관련 영상', '영상', vids.length, vids) : null,
      related ? jsec('관련 자료', '관련 자료', relatedCount(further), [related]) : null,
      srcEl ? el('section', { class: 'jd__src', 'data-nav': '출처' }, [el('h3', { class: 'sec-label', text: '여정 출처' }), srcEl]) : null,
    ].filter(Boolean);
    const head = el('header', { class: 'jd__head sheet-drag peek-end' }, [
      el('div', { class: 'kicker' }, [
        el('span', { class: 'sw', style: `--c:${color}`, 'aria-hidden': 'true' }),
        el('span', { text: col ? col.nameKo : j.collection }),
        el('span', { class: 'kicker__m num', text: whenText(j) }),
        isSchematicJourney(j) ? schTag() : null,
        shareButton(() => linkTo({ surface: state.surface, selectedJourneyId: j.id }), 'detail'),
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
        // with F2 metrics the measured total below stands for the drawn line's length
        ...headerTotals(j, segs, { measured: !!entry }).map(t => el('span', { class: 'num', text: t })),
      ]),
      metricsEl(j, entry, state, lib, metrics),
      play,
      // sources, videos and links arrive with the journey's own file (js/core/lazy.js)
      detailNote(journeyDetail && journeyDetail(j)),
    ]);
    if (jdNav) jdNav.destroy();
    const nav = jdNav = sectionNav(jd, [intro, ...body], { label: '여정 구역' });
    const had = focusKey(jd); // a stop row pressed keeps the focus (review I1)
    jd.replaceChildren(back, head, ...(nav ? [nav.nav] : []), intro, ...body);
    jd.scrollTop = keepScroll;
    if (had) refocus(jd, [had], { preventScroll: true });
    jdFor = j.id;
  }

  return {
    render: renderJourneyDetail,
    /** `keep`: the person card is drawn into the detail next — left as it is, so the control with the focus keeps it (review I1). */
    clear({ keep = false } = {}) {
      if (jdNav) { jdNav.destroy(); jdNav = null; }
      if (!keep || jdFor) jd.replaceChildren();
      jdFor = null;
    },
  };
}
