// F1 「그때의 왕과 선지자」: the strip in an event card, after the event's text and before its refs (d1: ink,
// paper, hairline). A red line marks the event through every row; who reigned / prophesied / kept the record
// then is filled with ink, the rest pale. Prophets' names sit above their bars; a reign of a year or less is a
// dot whose name shows on tap. A name shows that person's events: the era ruler is set to his years and the
// scriptures filter to the strip's own (the Book of Mormon on its schematic); the Jaredite kings (no years)
// search for the book of Ether's events instead. The model comes from js/core/kings.js; data/kings.json is
// fetched on first use.
import { el } from './dom.js';
import { kingStrip, stripKind, KINGS_FILE } from '../core/kings.js';

let data = null;
let loading = null;
function load() {
  if (!loading) {
    loading = fetch(KINGS_FILE)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(d => { data = d; return d; })
      .catch((err) => { loading = null; throw err; });
  }
  return loading;
}

const pct = (f) => `${(f * 100).toFixed(3)}%`;
const LINK_HINT = { ot: '이름을 누르면 그 왕·선지자 때의 사건이 지도에 표시됩니다.', bom: '이름을 누르면 그때의 사건이 몰몬경 개략도에 표시됩니다.', jaredite: '이더서에는 연대가 없어 차례만 보입니다. 밑줄 친 이름을 누르면 이더서의 사건을 찾습니다.' };

/** What a name does: show that reign's events (era ruler + scripture filter), or search for the name. */
function follow(store, link) {
  if (!link) return;
  const base = { selectedPlaceId: null, selectedJourneyId: null, step: 0, player: false, view: 'places', intro: false };
  const surface = link.collection === 'bom' ? { surface: 'schematic' } : { surface: 'map' };
  if (link.type === 'range') {
    store.set({ ...base, ...surface, collections: new Set([link.collection]), yearRange: link.yearRange, query: '', queryLive: false });
  } else if (link.type === 'query') {
    store.set({ ...base, ...surface, collections: new Set([link.collection]), yearRange: null, query: link.query, queryLive: true });
  }
}

function render(root, m, { store, eventId }) {
  const tip = el('p', { class: 'kg__tip', role: 'status', 'aria-live': 'polite' });
  const say = (s) => {
    // a dot (or a bar too narrow for its name): the name, its years, and the same way to its events
    tip.replaceChildren(
      el('span', { class: 'kg__tipname', text: s.nameKo }),
      el('span', { class: 'kg__tipmeta', text: ` · ${[s.noteKo, s.label].filter(Boolean).join(' · ')} ` }),
      s.link ? el('button', { class: 'kg__tiplink', type: 'button', text: '이때의 사건 보기', onclick: () => follow(store, s.link) }) : null,
    );
  };
  const nameOf = (s) => `${s.nameKo}${s.noteKo ? ` (${s.noteKo})` : ''}, ${s.label}${s.current ? ', 이 사건 때' : ''}`;
  const segEl = (row, s) => {
    const cls = ['kg__seg', `kg__seg--${row.kind}`];
    if (s.current) cls.push('is-cur');
    if (s.fuzzy) cls.push('is-fuzzy');
    if (s.clipStart) cls.push('is-clip-s');
    if (s.clipEnd) cls.push('is-clip-e');
    const narrow = !s.dot && row.kind !== 'prophet' && m.mode === 'time' && (s.x1 - s.x0) < Math.max(0.06, s.nameKo.length * 0.03);
    const style = s.dot
      ? `left:${pct(s.x)};--lane:${s.lane}`
      : `left:${pct(s.x0)};width:${pct(Math.max(0, s.x1 - s.x0))};--lane:${s.lane}`;
    if (s.dot) cls.push('kg__seg--dot');
    if (m.mode === 'sequence' && s.link) cls.push('is-linked');
    if (narrow) cls.push('is-narrow');
    const quiet = !s.link && !s.dot && !narrow; // a Jaredite king with no event of his own: plain text
    const attrs = { class: cls.join(' '), style, title: nameOf(s), 'data-id': s.id };
    const label = el('span', { class: 'kg__name', text: s.nameKo });
    if (quiet) return el('span', { ...attrs, class: `${attrs.class} is-quiet` }, [label]);
    const b = el('button', { ...attrs, type: 'button', 'aria-label': nameOf(s) }, [label]);
    b.addEventListener('click', () => {
      if (s.dot || narrow) { say(s); return; }
      follow(store, s.link);
    });
    return b;
  };
  const rows = m.rows.map(row => el('div', { class: `kg__row kg__row--${row.kind}${m.mode === 'sequence' ? ' kg__row--seq' : ''}`, style: `--lanes:${row.lanes}` }, [
    el('span', { class: 'kg__lbl', text: row.labelKo }),
    el('div', { class: 'kg__track' }, row.segments.map(s => segEl(row, s))),
  ]));
  const axis = m.mode === 'time'
    ? el('div', { class: 'kg__row kg__row--axis', 'aria-hidden': 'true' }, [
      el('span', { class: 'kg__lbl' }),
      el('div', { class: 'kg__track' }, m.ticks.map((t, i) => el('span', { class: `kg__tick${i === 0 ? ' is-first' : i === m.ticks.length - 1 ? ' is-last' : ''}`, style: `left:${pct(t.x)}`, text: t.label }))),
    ])
    : el('div', { class: 'kg__row kg__row--axis', 'aria-hidden': 'true' }, [
      el('span', { class: 'kg__lbl' }),
      el('div', { class: 'kg__track kg__seqaxis' }, [
        el('span', { text: m.moreBefore ? `← 앞선 왕 ${m.moreBefore}명` : '처음' }),
        el('span', { text: m.moreAfter ? `뒤의 왕 ${m.moreAfter}명 →` : '마지막' }),
      ]),
    ]);
  const fuzzy = m.rows.some(r => r.segments.some(s => s.fuzzy));
  const title = `kg-${eventId}`;
  const now = m.mode === 'time' ? `이 사건 · ${m.nowLabel}` : '이 사건';
  root.replaceChildren(
    el('div', { class: 'kg__head' }, [
      el('h5', { class: 'kg__t', id: title, text: m.titleKo }),
      el('span', { class: 'kg__basis', text: m.basisKo }),
    ]),
    el('div', { class: 'kg__plot', style: `--now:${m.nowX}` }, [...rows, axis]),
    el('p', { class: 'kg__cap' }, [
      el('span', { class: 'kg__mark', 'aria-hidden': 'true' }),
      el('span', { class: 'kg__now', text: now }),
      el('span', { text: ` — ${LINK_HINT[m.setId] || ''}${fuzzy ? ' 점선은 어림한 연대입니다.' : ''}` }),
    ]),
    tip,
  );
  root.setAttribute('aria-labelledby', title);
  root.removeAttribute('aria-busy');
}

/**
 * The strip for `event` in a card, or null when none applies. Before data/kings.json has arrived it is an
 * empty labelled slot, filled in place when the file lands (and removed if it fails or no row applies).
 */
export function kingsStrip(event, { store }) {
  if (!stripKind(event)) return null;
  const root = el('section', { class: 'kg', 'aria-label': '그때의 왕과 선지자' });
  const fill = (d) => {
    const m = kingStrip(event, d);
    if (!m) { root.remove(); return false; }
    render(root, m, { store, eventId: event.id });
    return true;
  };
  if (data) return fill(data) ? root : null;
  root.setAttribute('aria-busy', 'true');
  root.classList.add('kg--pending');
  load().then((d) => { root.classList.remove('kg--pending'); fill(d); }, () => root.remove());
  return root;
}
