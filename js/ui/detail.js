import { placeItems, placeCollection, relatedEventsAt, hymnNumber, hymnNumberLabel, hymnLinkAt, hymnLinkEra, saintsPasses } from '../core/query.js';
import { googleMapsUrl, formatYear } from '../core/commons.js';
import { whenText } from '../core/chrono.js';
import { placeFacts, modernLabel, formatCoord } from '../core/placefacts.js';
import { collectSources } from '../core/sources.js';
import { el, refEl, detailNote } from './dom.js';
import { relatedPlacesEl } from './related.js';
import { sourceGroupsEl } from './sources.js';
import { photoFigure, keptFigure } from './photo.js';
import { icon } from './icons.js';
import { isMobile } from '../env.js';
import { relationsOf, nodeOf, unplacedOf } from '../core/schematic.js';
import { videoList, relatedEl, relatedCount } from './media.js';
import { notCited } from '../core/related.js';
import { sectionNav } from './sectionnav.js';
import { revelationsAt, narrativeEvents } from '../core/revelations.js';
import { proposalGroups, CHURCH_GEOGRAPHY, PROPOSALS_FRAME } from '../core/proposals.js';
import { keyVerses } from '../core/verses.js';
import { isOldTemple, isScriptureTemple, templesOnSite, templeYearsLabel, SCRIPTURE_TEMPLE_NOTE } from '../core/temples.js';
import { kingsStrip } from './kings.js';
import { eventTextEl } from './names.js';
import { collapsibleList, OPEN_FIRST } from './collapse.js';
import { studyEl } from './study.js';
import { entriesFor } from '../core/study.js';

const HYMN_KIND_KO = { written: '지은 곳', setting: '노래의 배경', history: '역사의 현장', inspired: '영감을 받은 곳' };
const RELATION_KIND_KO = { elevation: '높낮이', direction: '방향', distance: '거리', adjacent: '인접', within: '안에 있음', boundary: '경계' };

/** "개략도에서의 위치 근거": the text relations that place this node on the schematic, numbered as drawn. */
function schematicSection(sch, place, store) {
  const node = nodeOf(sch, place.id);
  const left = !node && unplacedOf(sch, place.id);
  if (left) {
    return section('개략도에서의 위치 근거', [el('p', { class: 'pc-schnote' }, [
      el('span', { text: `개략도에 그리지 않음 · ${left.note} ` }),
      ...left.refs.flatMap((r, i) => [i ? el('span', { text: ' ' }) : null, refEl(r)]),
    ])], 0, '개략도');
  }
  if (!node) return null;
  const rels = relationsOf(sch, place.id);
  const kids = [];
  if (store.get().surface !== 'schematic') {
    const btn = el('button', { class: 'pc-schbtn', type: 'button', text: '개략도에서 보기 →' });
    btn.addEventListener('click', () => store.act.showSchematic());
    kids.push(btn);
  }
  kids.push(el('p', { class: 'pc-schnote' }, [
    el('span', { text: `개략도 자리: ${node.note} · ` }),
    ...node.refs.flatMap((r, i) => [i ? el('span', { text: ' ' }) : null, refEl(r)]),
    node.disputed ? el('span', { class: 'disp', text: '위치 추정' }) : null,
  ]));
  // the plate's legend steps aside while a place is chosen: the card keys its numbered boxes (owner 2026-12-20)
  if (rels.some(r => r.disputed)) {
    kids.push(el('p', { class: 'rels-key' }, [
      el('span', { class: 'rel__n', 'aria-hidden': 'true' }), el('span', { text: '본문이 밝힌 관계' }),
      el('span', { class: 'rel__n rel__n--d', 'aria-hidden': 'true' }), el('span', { text: '해석에 따라 다름' }),
    ]));
  }
  if (rels.length) {
    kids.push(el('ol', { class: 'rels' }, rels.map((r, i) => el('li', { class: 'rel' }, [
      el('span', { class: `rel__n${r.disputed ? ' rel__n--d' : ''}`, text: String(i + 1), 'aria-hidden': 'true' }),
      el('div', { class: 'rel__b' }, [
        el('p', { class: 'rel__t' }, [el('span', { class: 'rel__k', text: RELATION_KIND_KO[r.kind] || '' }), el('span', { text: r.text })]),
        r.quote ? el('p', { class: 'rel__q', text: r.quote }) : null,
        el('div', { class: 'rel__r' }, [...r.refs.map(r2 => refEl(r2)), r.disputed ? el('span', { class: 'disp', text: '해석에 따라 다름' }) : null]),
      ]),
    ]))));
  }
  return section('개략도에서의 위치 근거', kids, rels.length, '개략도');
}

/**
 * "학자들의 여러 제안" (Task 23): scholars' proposed real-world locations for a Book of Mormon place, text only.
 * Opens with the Church's statement of neutrality (verbatim, linked); rows are never ranked (가나다순) and never
 * drawn on the map. Each is a row (ui/collapse.js): model and by whom always shown; open, the location and its
 * sources. The rule counts the rows of every feature group together (the first 3 open, the rest folded).
 */
export function proposalsSection(place) {
  const groups = proposalGroups(place);
  if (!groups.length) return null;
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  const row = (x) => ({
    title: x.model, meta: x.by || null, color: 'var(--ink)', cls: 'pc-prop',
    body: [
      el('p', { class: 'pc-prop__loc' }, [el('span', { class: 'pc-prop__arrow', text: '→ ', 'aria-hidden': 'true' }), el('span', { text: x.locationKo })]),
      el('ul', { class: 'pc-prop__src' }, x.sources.map(s => el('li', {}, [link(s.label, s.url)]))),
    ],
  });
  const kids = [
    el('div', { class: 'pc-props__church' }, [
      el('p', { class: 'pc-props__q', text: `“${CHURCH_GEOGRAPHY.quote}”` }),
      link('— 주제 및 질문 「몰몬경의 지리」 ↗', CHURCH_GEOGRAPHY.url, 'link pc-props__cite'),
    ]),
    el('p', { class: 'pc-props__frame', text: PROPOSALS_FRAME }),
    place.proposalsNote ? el('p', { class: 'pc-props__frame', text: place.proposalsNote }) : null,
  ];
  let offset = 0;
  for (const g of groups) {
    if (g.feature) kids.push(el('h4', { class: 'pc-props__sub', text: g.feature }));
    kids.push(collapsibleList(g.rows, row, { offset, total }));
    offset += g.rows.length;
  }
  return section('학자들의 여러 제안', kids, total, '학자 제안');
}

const CERTAINTY_BADGE = { probable: '추정 위치', unknown: '위치 미상' };

const link = (label, url, cls = 'link') =>
  el('a', { class: cls, href: url, target: '_blank', rel: 'noopener', text: label });

/** A card section; `nav` is its chip label in the section nav (null = no chip). */
function section(title, children, count, nav = title) {
  return el('section', { class: 'pc-sec', ...(nav ? { 'data-nav': nav } : {}), ...(nav && count ? { 'data-count': String(count) } : {}) }, [
    el('h3', { class: 'sec-label' }, [el('span', { text: title }), count ? el('span', { class: 'sec-label__num num', text: String(count) }) : null]),
    ...[].concat(children),
  ]);
}

/**
 * A hymn as a card shows it (Task 54: attached to its event, or to the place), as a row (Task 62, ui/collapse.js):
 * number and title, the year of its link here and its era's colour; what this place is to it (and its English
 * title for one only in the English hymnbook) under them. Open: the link's note, words and music, the story,
 * its videos and its page in 복음 자료실. The row is the target a search pick or an old #hymn= link scrolls to.
 */
function hymnRow(h, at, seenVideos, color) {
  const no = hymnNumber(h);
  const kind = at && HYMN_KIND_KO[at.kind];
  const enOnly = !no && hymnNumberLabel(h);
  const credits = [h.author ? `글 ${h.author}` : null, h.composer ? `곡 ${h.composer}` : null].filter(Boolean).join(' · ');
  const year = at && Array.isArray(at.year) ? formatYear(at.year) : '';
  return {
    title: `${no ? no + ' ' : ''}「${h.titleKo}」`, date: year, color, swatch: true, focus: `hymn:${h.id}`,
    meta: [el('span', { text: kind ? `찬송가 · ${kind}` : '찬송가' }), enOnly ? el('span', { text: ` · ${h.titleEn} · ${enOnly}` }) : null],
    body: [
      at && at.note ? el('p', { class: 'pc-row__p', text: at.note }) : null,
      credits ? el('p', { class: 'pc-row__p pc-row__p--m', text: credits }) : null,
      h.story ? el('p', { class: 'pc-row__p', text: h.story }) : null,
      ...videoList(h.videos, seenVideos),
      h.url ? link('복음 자료실에서 보기 ↗', h.url, 'link pc-row__gl') : null,
    ],
  };
}

/** A 「성도들」 chapter as a row: volume and chapter with its title, its years; open: the summary and its page. */
function saintsRow(c, color) {
  return {
    title: `「성도들」 ${c.volume}권 ${c.chapter}장 「${c.titleKo}」`, date: c.year ? formatYear(c.year) : '', color, swatch: true,
    meta: '교회 역사 · 「성도들」', focus: `saints:${c.id}`,
    body: [
      c.summary ? el('p', { class: 'pc-row__p', text: c.summary }) : null,
      c.url ? link('복음 자료실에서 읽기 ↗', c.url, 'link pc-row__gl') : null,
    ],
  };
}

/** The hymns and chapters attached to one event, inside its row (empty: null), under the same rule. */
function attachedEl(title, items) {
  if (!items.length) return null;
  return el('div', { class: 'pc-ev__att' }, [
    el('h5', { class: 'pc-ev__attk', text: title }),
    collapsibleList(items, x => x),
  ]);
}

/** A row's meta for scripture refs: the first two as text, 「외 n」 for the rest (the links are in the body). */
const refsText = (refs) => (refs && refs.length ? `${refs.slice(0, 2).join(', ')}${refs.length > 2 ? ` 외 ${refs.length - 2}` : ''}` : '');

/**
 * The other names scripture gives the place, one line under the title (d1, in the title's grey):
 * 「경전의 다른 이름: 가다라 (마 8:28) · …」, each verse a link; a note follows its verses. Neighbours the
 * passage names with it (kind "nearby") get a line of their own, their verses and notes once for the group:
 * 「함께 나오는 근처 지명: 엘라 골짜기 · 소고 (삼상 17:1–2; 다윗과 골리앗 이야기의 무대)」.
 */
function altNamesEl(alts) {
  if (!Array.isArray(alts) || !alts.length) return null;
  const refsOf = (refs) => refs.flatMap((r, j) => (j ? [', ', refEl(r, 'pc-alt__r')] : [refEl(r, 'pc-alt__r')]));
  const name = (a) => el('span', { class: 'pc-alt__n', text: a.name });
  const own = alts.filter(a => a.kind !== 'nearby');
  const near = alts.filter(a => a.kind === 'nearby');
  const lines = [];
  if (own.length) {
    const parts = [el('span', { class: 'pc-alt__k', text: '경전의 다른 이름: ' })];
    own.forEach((a, i) => {
      if (i) parts.push(' · ');
      parts.push(name(a), ' (', ...refsOf(a.refs), a.note ? `; ${a.note}` : '', ')');
    });
    lines.push(el('p', { class: 'pc-alt' }, parts));
  }
  if (near.length) {
    const refs = [...new Set(near.flatMap(a => a.refs))];
    const notes = [...new Set(near.map(a => a.note).filter(Boolean))];
    const parts = [el('span', { class: 'pc-alt__k', text: '함께 나오는 근처 지명: ' })];
    near.forEach((a, i) => { if (i) parts.push(' · '); parts.push(name(a)); });
    parts.push(' (', ...refsOf(refs), notes.length ? `; ${notes.join('; ')}` : '', ')');
    lines.push(el('p', { class: 'pc-alt pc-alt--near' }, parts));
  }
  return lines;
}

/** Copies the page's deep link (the hash names the open place) and says so on the button for 2 s. */
function copyLinkButton() {
  const text = el('span', { class: 'pc-copy__t', text: '링크 복사' });
  const live = el('span', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  const b = el('button', { class: 'pc-copy', type: 'button', title: '이 장소로 바로 오는 링크를 복사합니다' }, [icon('link'), text, live]);
  let timer = 0;
  const done = (msg) => {
    text.textContent = msg; live.textContent = msg;
    clearTimeout(timer);
    timer = setTimeout(() => { text.textContent = '링크 복사'; live.textContent = ''; }, 2000);
  };
  b.addEventListener('click', async () => {
    const url = location.href;
    try {
      await navigator.clipboard.writeText(url);
      done('복사했습니다');
    } catch {
      // no clipboard permission (e.g. an insecure origin): select the link in a prompt-free fallback
      const ta = el('textarea', { class: 'sr-only', 'aria-hidden': 'true' });
      ta.value = url;
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      done(ok ? '복사했습니다' : '복사하지 못했습니다');
    }
  });
  return b;
}

/**
 * Drawer header (d1): kicker (colour square + "장소 · 신약"), 링크 복사 and a borderless × on one line.
 * On phones it is the sheet's drag handle area too.
 */
export function drawerBar(kind, col, onClose, closeLabel, { copy = true } = {}) {
  const close = el('button', { class: 'drawer__close', type: 'button', 'aria-label': closeLabel }, [icon('close')]);
  close.addEventListener('click', onClose);
  return el('div', { class: 'drawer__bar sheet-drag' }, [
    el('span', { class: 'drawer__kicker' }, [
      col ? el('span', { class: 'sw', style: `--c:${col.color}`, 'aria-hidden': 'true' }) : null,
      el('b', { text: kind }),
      col ? el('span', { class: 'drawer__col', text: col.nameKo }) : null,
    ]),
    el('span', { class: 'drawer__sp' }),
    copy ? copyLinkButton() : null,
    close,
  ]);
}

/**
 * Renders the place drawer for `placeId` into `root` (a bar with the close button + a scrolling card).
 * Event/journey/hymn/saints lists respect the active filters in `store`.
 * Phones put the title first (the photo follows the section chips) so the half-height sheet shows
 * what the card is and how much is below.
 */
export function renderDetail(root, placeId, ds, index, store, { sch = null, detail = null, people = null, study = null, showPlace = () => {} } = {}) {
  const place = index.placeById.get(placeId);
  // the same photo already shown (the card is filled in as its detail arrives): keep it, no second fade
  const hero = place && place.photos && place.photos[0];
  const kept = keptFigure(root, hero);
  root.textContent = '';
  if (!place) return;
  const state = store.get();
  const items = placeItems(index, placeId, state);
  const colorOf = new Map(ds.collections.map(c => [c.id, c]));
  const mainCol = colorOf.get(placeCollection(index, placeId, state));
  const mobile = isMobile();
  const { act } = store;

  const bar = drawerBar('장소', mainCol, () => act.closeCard(), '장소 카드 닫기');
  const pickPerson = (id) => act.personFromCard(id);

  const frameWidth = root.clientWidth || (mobile ? window.innerWidth : 440);
  // the hero is what a #place link shows largest: fetched at once and first (final review I2)
  const photo = kept || photoFigure(hero, { frameWidth, cls: 'pc-photo', priority: true });
  // d1: the name first, then the framed photo (phones: the photo follows the section strip)
  const top = [el('header', { class: 'pc-head sheet-drag peek-end' }, [
    el('h2', { class: 'pc-name', text: place.nameKo }),
    el('span', { class: 'pc-en', text: place.nameEn }),
    ...(altNamesEl(place.altNames) || []),
  ])];
  if (!mobile) top.push(photo);

  const intro = [];
  // phones: the pending / failed note (with 다시 시도) leads the card, so the half snap shows it (fix-wave m3)
  const pending = detailNote(detail);
  // an event row opened before its text is in (or when it failed): the note in the row, not an empty row
  const textPending = () => (detail && detail.status !== 'ready' ? detailNote(detail, '설명을 불러오지 못했습니다') : null);
  if (mobile && pending) intro.push(pending);
  // Info table (d3 「박물관 도록」): 경전 · 사건 연대 · 오늘날 · 위치 — over every scripture, whatever is filtered.
  const every = { collections: new Set(ds.collections.map(c => c.id)), yearRange: null };
  const all = placeItems(index, placeId, every);
  const facts = placeFacts(all, ds.collections.map(c => c.id), h => hymnLinkEra(index, hymnLinkAt(index, h, placeId, every)));
  const row = (k, v) => [el('dt', { text: k }), el('dd', {}, v)];
  const rows = [];
  if (facts.collections.length) {
    rows.push(...row('경전', facts.collections.map(id => {
      const c = colorOf.get(id);
      return el('span', { class: 'pc-facts__col' }, [el('span', { class: 'sw', style: `--c:${c ? c.color : '#1B1E23'}`, 'aria-hidden': 'true' }), c ? c.nameKo : id]);
    })));
  }
  // Task 66 a temple of old: the years it stood (with how they are known), and every temple on its site in order
  if (isOldTemple(place)) {
    rows.push(...row('성전 연대', [
      el('span', { class: 'num', text: templeYearsLabel(place) }),
      place.yearsNote ? el('span', { class: 'pc-note', text: place.yearsNote }) : null,
    ]));
  }
  if (facts.year) rows.push(...row('사건 연대', [el('span', { class: 'num', text: formatYear(facts.year, facts.circa) })]));
  const site = templesOnSite(ds.places, place);
  if (site.length > 1) {
    rows.push(...row('같은 자리의 성전', [el('span', { class: 'pc-seq' }, site.flatMap((p, i) => [
      i ? el('span', { class: 'pc-seq__to', text: ' → ', 'aria-hidden': 'true' }) : null,
      p.id === place.id ? el('b', { text: p.nameKo, 'aria-current': 'true' })
        : el('a', { class: 'link', href: `#place=${encodeURIComponent(p.id)}`, text: p.nameKo, title: i < site.findIndex(q => q.id === place.id) ? '이전 성전' : '다음 성전' }),
    ]))]));
  }
  if (place.modern) {
    const m = place.modern;
    rows.push(...row('오늘날', [
      el('b', { text: modernLabel(m) }),
      m.country ? el('span', { text: ` · ${m.country}` }) : null,
      m.note ? el('span', { class: 'pc-note', text: m.note }) : null,
    ]));
  }
  rows.push(...row('위치', [
    CERTAINTY_BADGE[place.certainty] ? el('span', { class: 'pc-badge', text: CERTAINTY_BADGE[place.certainty] }) : null,
    place.coord ? el('span', { class: 'num', text: `${CERTAINTY_BADGE[place.certainty] ? ' ' : ''}${formatCoord(place.coord)} ` }) : (CERTAINTY_BADGE[place.certainty] ? null : el('span', { text: '지도에 표시하지 않음' })),
    place.coord ? link('Google 지도 ↗', googleMapsUrl(place.coord), 'link pc-facts__g') : null,
    // the note (e.g. "학자들의 제안 위치이며 교회 공식 위치가 아닙니다.") stays visible, never collapsed
    place.certaintyNote ? el('span', { class: 'pc-note', text: place.certaintyNote }) : null,
  ]));
  // 함께 보기: other candidate sites of the same event (골고다 ↔ 동산 묘지), or a place drawn at the very same
  // point (시내 산 ↔ 시내 광야, final review M8), opened like a #place link
  const also = (place.seeAlso || []).map(id => index.placeById.get(id)).filter(Boolean);
  if (also.length) {
    rows.push(...row('함께 보기', also.flatMap((p, i) => [
      i ? el('span', { text: ' · ' }) : null,
      el('a', { class: 'link', href: `#place=${encodeURIComponent(p.id)}`, text: p.nameKo }),
    ])));
  }
  intro.push(el('dl', { class: 'pc-facts' }, rows));
  // a temple of scripture times is not a temple of the Church today (owner 12-18)
  if (isScriptureTemple(place)) intro.push(el('p', { class: 'pc-oldtemple', text: SCRIPTURE_TEMPLE_NOTE }));
  // a temple-place (kind "temple") is a temple of today too: its temple card (dedication, the Church's page),
  // which the 「성전」 layer would otherwise open from a second marker at the same spot (core/temples.js templeStandIns)
  if (place.kind === 'temple' && place.templeId) {
    intro.push(el('button', { type: 'button', class: 'pc-temple', text: '성전 정보 보기', onclick: () => act.templeFromPlace(place.templeId) }));
  }
  // 핵심 구절 (Task 36): the place's key verse(s), word for word from the Korean scriptures, as a pull-quote
  // under the table; the reference links to the verse in 복음 자료실. An excerpt (whole sentences of a longer
  // verse) says so after the reference.
  const verses = keyVerses(place);
  if (verses.length) {
    intro.push(el('figure', { class: 'pc-verse' }, [
      el('figcaption', { class: 'pc-verse__k', text: '핵심 구절' }),
      ...verses.map(v => el('blockquote', { class: 'pc-verse__q', cite: v.url }, [
        el('p', { class: 'pc-verse__t', text: `“${v.text}”` }),
        el('p', { class: 'pc-verse__r' }, [el('span', { text: '— ', 'aria-hidden': 'true' }), refEl(v.ref), v.excerpt ? el('span', { class: 'pc-verse__x', text: ' (절의 일부)' }) : null]),
      ])),
    ]));
  }
  if (mobile && photo) intro.push(photo); // phones: the table first, so it shows at the half snap

  if (place.summary) intro.push(el('p', { class: 'pc-summary', text: place.summary }));

  if (!mobile && pending) intro.push(pending);

  const parts = [el('div', { class: 'pc-intro', 'data-nav': '요약' }, intro)];
  if (place.background) parts.push(section('역사적 배경', el('p', { class: 'pc-text', text: place.background }), 0, '배경'));
  parts.push(schematicSection(sch, place, store));
  parts.push(proposalsSection(place)); // text only; the map never shows these

  // "이곳에서 받은 계시": the D&C sections whose headings name this place (history filter respected), as rows
  // (ui/collapse.js: the first 3 open, the rest folded) opening to the section's own event — summary, refs,
  // videos. Per-section events are listed only here, not again under 경전 사건; sections that are not
  // revelations as such (회의록, 편지, 순교 기록 …) and the Official Declarations (date = the conference's
  // acceptance) are listed apart under a neutral label, their rows counted on from the first list's.
  // one video once per card, where it first appears (render order below)
  const seenVideos = new Set();
  const revs = revelationsAt(items.events, placeId);
  if (revs.length) {
    const hist = colorOf.get('history');
    const histColor = hist ? hist.color : '#7B2D8E';
    const row = (r) => {
      const e = r.event;
      const vids = r.own ? videoList(e.videos, seenVideos) : [];
      return {
        title: r.label, date: r.date, meta: r.note || null, color: histColor, focus: `event:${e.id}`,
        body: r.own ? [
          el('p', { class: 'pc-rev__h', text: e.title.replace(/^교리와 성약 [^—]+— /, '') }),
          eventTextEl(e, people, pickPerson) || textPending(),
          e.refs && e.refs.length > 1 ? el('div', { class: 'pc-refs' }, e.refs.map(x => refEl(x))) : null,
          vids.length ? el('div', { class: 'pc-ev__vids' }, vids) : null,
          relatedPlacesEl(index, e),
          r.url ? link('복음 자료실에서 읽기 ↗', r.url, 'link pc-row__gl') : null,
          studyEl(study, e.refs),
        ] : [
          el('p', { class: 'pc-rev__h', text: `경전 사건 「${e.title}」에 함께 실려 있습니다.` }),
          r.url ? link('복음 자료실에서 읽기 ↗', r.url, 'link pc-row__gl') : null,
        ],
      };
    };
    const main = revs.filter(r => !r.note), other = revs.filter(r => r.note);
    const folded = revs.length > OPEN_FIRST ? ' 접힌 편은 누르면 요약이 열립니다.' : '';
    const kids = [el('p', { class: 'pc-revs__note', text: `교리와 성약 각 편의 머리말이 받은 곳 또는 기록된 곳으로 이곳을 적은 편입니다. 날짜는 머리말 그대로입니다${other.some(r => r.ref.startsWith('공식')) ? '. 공식 선언은 머리말이 없어, 본문 끝에 적힌 대회 날짜(대회에서 받아들인 날)입니다' : ''}.${folded}` })];
    if (main.length) kids.push(collapsibleList(main, row, { total: revs.length }));
    if (other.length) {
      if (main.length) kids.push(el('h4', { class: 'pc-revs__sub', text: '그 밖에 이곳을 적은 편' }));
      kids.push(collapsibleList(other, row, { offset: main.length, total: revs.length }));
    }
    // only non-revelation pieces here (e.g. 카테지: 135편 순교 기록): a neutral title
    parts.push(main.length ? section('이곳에서 받은 계시', kids, revs.length, '계시') : section('이곳을 적은 교리와 성약', kids, revs.length, '교리와 성약'));
  }

  // Hymns and 「성도들」 chapters (Task 54) show once per card: inside the event they belong to when it is
  // listed here, else in the place's own section below.
  const colorCode = (id) => { const c = colorOf.get(id); return c ? c.color : '#1B1E23'; };
  const hymnColor = (link) => colorCode(hymnLinkEra(index, link));
  const attachedShown = new Set();
  const hymnsOf = (e) => (index.hymnsByEvent.get(e.id) || []).filter(h => !attachedShown.has(`hymn:${h.id}`))
    .map((h) => { attachedShown.add(`hymn:${h.id}`); return hymnRow(h, h.places.find(l => l.eventId === e.id), seenVideos, colorCode(e.collection)); });
  const saintsOf = (e) => (index.saintsByEvent.get(e.id) || []).filter(c => saintsPasses(c, state) && !attachedShown.has(`saints:${c.id}`))
    .map((c) => { attachedShown.add(`saints:${c.id}`); return saintsRow(c, colorCode('history')); });
  // 경전 사건 as rows (ui/collapse.js): collection colour, title, year and refs always shown; open, the text,
  // 그때의 왕과 선지자, the refs as links, videos, the chapters and hymns of the event and its related places
  const events = narrativeEvents(items.events);
  if (events.length) {
    parts.push(section('경전 사건', collapsibleList(events, (e) => {
      const col = colorOf.get(e.collection);
      const vids = videoList(e.videos, seenVideos);
      const refs = refsText(e.refs);
      return {
        title: e.title, heading: 4, date: whenText(e), color: colorCode(e.collection), swatch: true, focus: `event:${e.id}`,
        meta: [el('span', { text: col ? col.nameKo : e.collection }), refs ? el('span', { class: 'pc-row__ref', text: ` · ${refs}` }) : null],
        body: [
          // F3: the people's names open the person view; the text not in yet: said in the row itself
          eventTextEl(e, people, pickPerson) || textPending(),
          kingsStrip(e, { store, events: ds.events }), // F1: who reigned and prophesied then
          e.refs && e.refs.length ? el('div', { class: 'pc-refs' }, e.refs.map(r => refEl(r))) : null,
          vids.length ? el('div', { class: 'pc-ev__vids' }, vids) : null,
          attachedEl('이 일을 담은 「성도들」', saintsOf(e)),
          attachedEl('이 일과 함께하는 찬송가', hymnsOf(e)),
          relatedPlacesEl(index, e),
          studyEl(study, e.refs),
        ],
      };
    }), events.length, '사건'));
  }

  // events pinned where they happened that are about this place too (relatedPlaceIds), as rows: title, year,
  // where it is pinned and its refs; open, the refs as links and a link to the place that holds the full event
  // an event with no recorded place (placeId null, e.g. 교성 87) is listed too, without a link
  // the link opens the card it is pinned at, scrolled to the event (cardFocus); the href stays for a new tab
  const eventLink = (e, at) => {
    const a = el('a', { class: 'link pc-row__gl', href: `#place=${encodeURIComponent(at.id)}`, text: `${at.nameKo}에서 보기 →`, 'aria-label': `${e.title} — ${at.nameKo}에서 보기` });
    a.addEventListener('click', (ev) => {
      if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      ev.preventDefault();
      act.eventOnCard(at.id, e.id);
      showPlace(at.id); // as a #place= link would: the map goes there too
    });
    return a;
  };
  const elsewhere = relatedEventsAt(index, placeId, state).filter(e => e.placeId === null || index.placeById.has(e.placeId));
  if (elsewhere.length) {
    parts.push(section('다른 곳에 표시된 관련 사건', collapsibleList(elsewhere, (e) => {
      const at = e.placeId === null ? null : index.placeById.get(e.placeId);
      const col = colorOf.get(e.collection);
      const refs = refsText(e.refs);
      return {
        title: e.title, date: whenText(e), color: colorCode(e.collection), swatch: true, focus: `related:${e.id}`,
        meta: [el('span', { text: [col ? col.nameKo : e.collection, at ? `${at.nameKo}에 표시` : '기록된 장소 없음'].join(' · ') }), refs ? el('span', { class: 'pc-row__ref', text: ` · ${refs}` }) : null],
        body: [
          e.refs && e.refs.length ? el('div', { class: 'pc-refs' }, e.refs.map(r => refEl(r))) : null,
          at ? eventLink(e, at) : el('p', { class: 'pc-row__p pc-row__p--m', text: '이 사건은 기록된 장소가 없어 지도에 표시하지 않습니다.' }),
        ],
      };
    }), elsewhere.length, '관련 사건'));
  }

  // 이곳을 지나는 여정: one-line rows that open the journey (nothing to fold: every journey shown, no toggle)
  if (items.journeys.length) {
    parts.push(section('이곳을 지나는 여정', items.journeys.map(j => {
      const col = colorOf.get(j.collection);
      const btn = el('button', { class: 'pc-journey', type: 'button' }, [
        el('span', { class: 'sw', style: `--c:${col ? col.color : '#111'}`, 'aria-hidden': 'true' }),
        el('span', { class: 'pc-journey__t', text: j.title }),
        el('span', { class: 'pc-journey__y num', text: whenText(j) }),
      ]);
      // Opening a journey closes the place card (also when it is the journey already open).
      btn.addEventListener('click', () => act.journeyFromCard(j.id));
      return btn;
    }), items.journeys.length, '여정'));
  }

  const vids = videoList(place.videos, seenVideos);
  if (vids.length) parts.push(section('관련 영상', vids, vids.length, '영상'));

  // the place's own: chapters set here, and those of a listed event that has no article here (a 교리와 성약
  // section's row); hymns whose link here names no event shown above
  const placeSaints = [...items.saints, ...items.events.flatMap(e => index.saintsByEvent.get(e.id) || [])]
    .filter((c, i, xs) => xs.indexOf(c) === i && saintsPasses(c, state) && !attachedShown.has(`saints:${c.id}`));
  if (placeSaints.length) {
    parts.push(section('「성도들」', collapsibleList(placeSaints, c => saintsRow(c, colorCode('history'))), placeSaints.length));
  }
  const placeHymns = items.hymns.filter(h => !attachedShown.has(`hymn:${h.id}`));
  if (placeHymns.length) {
    parts.push(section('찬송가', collapsibleList(placeHymns, (h) => { const at = hymnLinkAt(index, h, placeId, state); return hymnRow(h, at, seenVideos, hymnColor(at)); }), placeHymns.length));
  }

  // Place sources + sources of the events and hymns shown above + the selected journey (when it passes here).
  const journey = state.selectedJourneyId ? index.journeyById.get(state.selectedJourneyId) : null;
  const shownJourney = journey && items.journeys.includes(journey) ? journey : null;
  const sources = collectSources(place, [...items.events, ...items.hymns], shownJourney);

  // Further study (not sources): 교회 / BYU / 독립 연구 단체, then the map links. A page the card already
  // cites under 출처 is not offered again here: the citation stays, the repeat goes.
  const furtherLinks = notCited([...(place.links || []), ...entriesFor(study, 'places', placeId)], sources);
  const related = relatedEl(furtherLinks);
  // the one Google 지도 link lives in the 위치 row (owner 12-18: no second map link at the bottom of the card)
  if (related) parts.push(section('관련 자료', [related], relatedCount(furtherLinks)));

  const sourcesEl = sourceGroupsEl(sources);
  if (sourcesEl) parts.push(section('출처', sourcesEl));

  const card = el('div', { class: 'drawer__card' }, [...top.filter(Boolean)]);
  const body = parts.filter(Boolean);
  const nav = sectionNav(card, body.filter(n => n.dataset.nav), { label: '장소 카드 구역' });
  if (nav) card.append(nav.nav);
  card.append(...body);
  root.append(bar, card);
}
