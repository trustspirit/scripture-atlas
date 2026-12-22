// F1 「그때의 왕과 선지자」: the strip in an event card, after the event's text and before its refs (d1: ink,
// paper, hairline). A red line marks the event through every row; who reigned / prophesied / kept the record
// then is filled with ink, the rest pale. Prophets' names sit above their bars (extra short ones fold into a
// "+n" chip); a reign of a year or less is a dot. A name opens a small popover anchored to it with that
// person's events (the Jaredite kings: the book of Ether's events, king by king); an event there is a
// #place link, as the card's 함께 보기 links are (Back returns to the card it came from). Nothing else
// changes: not the ruler, the collections or the query.
// The popover is one Back entry (js/ui/backstack.js setPop) and closes on Esc, Back or a tap outside, giving
// focus back to the name. The model comes from js/core/kings.js; data/kings.json is fetched on first use.
import { whenText } from '../core/chrono.js';
import { el } from './dom.js';
import { kingStrip, stripKind, personEvents, etherGroups, eventAction, yearLabel, KINGS_FILE } from '../core/kings.js';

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
const HINT = { ot: '이름을 누르면 그 왕·선지자 때의 사건이 보입니다.', bom: '이름을 누르면 그때의 사건이 보입니다.', jaredite: '이더서에는 연대가 없어 차례만 보입니다. 이름을 누르면 이더서의 사건이 보입니다.' };
const EMPTY = '이 시기의 사건이 아직 없습니다';

// ---------- the popover (one at a time) ----------

let open = null; // {el, anchor, root}
let onToggle = () => {};

function onKey(e) {
  if (e.key !== 'Escape' || !open) return;
  e.preventDefault();
  e.stopPropagation(); // the card under it stays open (main.js Esc closes the innermost layer)
  closePop({ restore: true });
}
function onDown(e) {
  if (!open || open.el.contains(e.target) || open.anchor.contains(e.target)) return;
  closePop({ restore: 'soft' });
}

/** Close the popover. `restore`: give focus back to its name (true), or only if focus would be lost ('soft'). */
function closePop({ restore = true, fromHistory = false } = {}) {
  if (!open) return;
  const { el: pop, anchor } = open;
  open = null;
  pop.remove();
  anchor.setAttribute('aria-expanded', 'false');
  document.removeEventListener('keydown', onKey, true);
  document.removeEventListener('pointerdown', onDown, true);
  if (restore === true && anchor.isConnected) anchor.focus({ preventScroll: true });
  else if (restore === 'soft') setTimeout(() => { if (anchor.isConnected && (document.activeElement === document.body || !document.activeElement)) anchor.focus({ preventScroll: true }); }, 0);
  if (!fromHistory) onToggle();
}

/**
 * The Back-stack layer for the popover, for main.js: `back.setPop(kingsLayer(back.sync))`. A popover whose
 * card was drawn again (its section left the page) counts as closed.
 */
export function kingsLayer(sync) {
  onToggle = sync;
  return {
    isOpen: () => !!(open && open.el.isConnected),
    close: ({ fromHistory = false } = {}) => closePop({ restore: true, fromHistory }),
  };
}

function eventRow(ev) {
  const act = eventAction(ev);
  const year = Array.isArray(ev.year) && Number.isFinite(ev.year[0]) ? `${ev.circa ? '약 ' : ''}${yearLabel(ev.year[0])}` : whenText(ev);
  const kids = [el('span', { class: 'kgp__y num', text: year }), el('span', { class: 'kgp__et', text: ev.title }), act && act.url ? el('span', { class: 'kgp__out', text: '복음 자료실 ↗' }) : null];
  if (!act) return el('li', { class: 'kgp__r' }, [el('span', { class: 'kgp__ev is-quiet' }, kids)]);
  if (act.url) return el('li', { class: 'kgp__r' }, [el('a', { class: 'kgp__ev', href: act.url, target: '_blank', rel: 'noopener' }, kids)]);
  const a = el('a', { class: 'kgp__ev', href: act.href }, kids);
  a.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return; // a new tab or window: the link's own way
    e.preventDefault();
    // the popover's entry is closed first (one step back, js/ui/backstack.js), then the link is followed from
    // the card's entry, so the place's entry is pushed right over the card and Back returns to it
    closePop({ restore: false });
    let done = false;
    const follow = () => {
      if (done) return;
      done = true;
      removeEventListener('popstate', onPop);
      location.hash = act.href.slice(1);
      setTimeout(land, 0);
    };
    const onPop = () => setTimeout(follow, 0);
    addEventListener('popstate', onPop);
    setTimeout(follow, 900); // no step back came (a slow device): follow all the same
    const NAME = '.drawer__card .pc-name, #drawer .pc-name';
    const old = document.querySelector(NAME);
    // the card drawn for that place (it may wait for its files) takes focus at its name, so keyboard and
    // screen-reader users land there and not at the top of the page; a card drawn again when its files
    // arrive is followed, until the reader moves focus elsewhere
    let tries = 0, at = null;
    const land = () => {
      const h = document.querySelector(NAME);
      const lost = !document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected;
      if (h && h !== old && h !== at && lost) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); at = h; }
      if (++tries < 40 && (lost || document.activeElement === at)) setTimeout(land, 50);
    };
  });
  return el('li', { class: 'kgp__r' }, [a]);
}

/** groups: [{nameKo, meta, events, here}] — one per person (several for "+n" and the Jaredite list); `named`: head each group. */
function showPop(anchor, root, { title, meta, groups, named = false }) {
  if (open && open.anchor === anchor) { closePop({ restore: true }); return; } // the same name again: a toggle
  if (open) closePop({ restore: false, fromHistory: true }); // another name: the entry stays, its popover changes
  const id = `kgp-${Math.random().toString(36).slice(2, 8)}`;
  const one = groups.length === 1 && !named;
  const total = groups.reduce((n, g) => n + g.events.length, 0);
  const body = [];
  for (const g of groups) {
    if (!one) body.push(el('p', { class: `kgp__g${g.here ? ' is-here' : ''}` }, [el('span', { class: 'kgp__gn', text: g.nameKo }), g.meta ? el('span', { class: 'kgp__gm', text: ` · ${g.meta}` }) : null]));
    if (g.events.length) body.push(el('ul', { class: 'kgp__l' }, g.events.map(ev => eventRow(ev))));
    else if (!one) body.push(el('p', { class: 'kgp__empty', text: EMPTY }));
  }
  if (!total && one) body.push(el('p', { class: 'kgp__empty', text: EMPTY }));
  const close = el('button', { class: 'kgp__x', type: 'button', 'aria-label': '닫기', text: '×' });
  close.addEventListener('click', () => closePop({ restore: true }));
  const pop = el('div', { class: 'kgp', id, role: 'dialog', 'aria-labelledby': `${id}-t` }, [
    el('div', { class: 'kgp__head' }, [
      el('p', { class: 'kgp__t', id: `${id}-t` }, [el('span', { text: title }), meta ? el('span', { class: 'kgp__m', text: meta }) : null]),
      close,
    ]),
    el('div', { class: 'kgp__body' }, body),
  ]);
  root.append(pop);
  // anchored under the name, kept inside the strip's width
  const r = root.getBoundingClientRect(), a = anchor.getBoundingClientRect();
  const w = Math.min(pop.offsetWidth, r.width);
  pop.style.left = `${Math.max(0, Math.min(a.left - r.left, r.width - w))}px`;
  pop.style.top = `${a.bottom - r.top + 4}px`;
  anchor.setAttribute('aria-expanded', 'true');
  anchor.setAttribute('aria-controls', id);
  open = { el: pop, anchor, root };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onDown, true);
  (pop.querySelector('.kgp__ev') || close).focus({ preventScroll: true });
  pop.scrollIntoView({ block: 'nearest' });
  onToggle();
}

// ---------- the strip ----------

function render(root, m, { store, eventId, events, set }) {
  const time = m.mode === 'time';
  const describe = (s) => [s.nameKo, s.noteKo, time ? s.label : `${s.label}부터`, s.current ? '이 사건 때' : ''].filter(Boolean).join(', ');
  const timeGroup = (s) => ({ nameKo: s.nameKo, meta: [s.label, s.noteKo].filter(Boolean).join(' · '), events: personEvents(set, s.id, events) });
  const popFor = (s) => {
    if (time) {
      const g = timeGroup(s);
      return { title: s.nameKo, meta: g.meta, groups: [g] };
    }
    // Jaredites: every event told in Ether, king by king in the book's order
    const groups = etherGroups(set, events).map(({ entry, events: evs }) => ({ nameKo: entry.nameKo, meta: entry.at, events: evs, here: entry.id === s.id }));
    if (!groups.some(g => g.here)) groups.unshift({ nameKo: s.nameKo, meta: s.label, events: [], here: true });
    return { title: '이더서의 사건', meta: '왕의 차례대로', groups };
  };
  const segEl = (row, s) => {
    const cls = ['kg__seg', `kg__seg--${row.kind}`];
    if (s.current) cls.push('is-cur');
    if (s.fuzzy) cls.push('is-fuzzy');
    if (s.clipStart) cls.push('is-clip-s');
    if (s.clipEnd) cls.push('is-clip-e');
    if (s.nameEnd) cls.push('is-name-end');
    if (s.dot) cls.push('kg__seg--dot');
    // a bar too narrow for its name shows none (its name is in the popover and the label)
    // (the room left between the dots over its ends; a name cut to one or two letters reads as noise)
    if (!s.dot && row.kind !== 'prophet' && time && (s.x1 - s.x0 - s.padStart - s.padEnd) < Math.min(2, s.nameKo.length) * 0.045 + 0.03) cls.push('is-narrow');
    // a dot over a bar's end: the name keeps clear of it (padding in % of the track, the bar's containing block)
    const pad = (f) => (f > 0 ? `calc(${pct(f)} + 2px)` : null);
    const style = s.dot ? `left:${pct(s.x)};--lane:${s.lane}`
      : [`left:${pct(s.x0)};width:${pct(Math.max(0, s.x1 - s.x0))};--lane:${s.lane}`, pad(s.padStart) && `padding-left:${pad(s.padStart)}`, pad(s.padEnd) && `padding-right:${pad(s.padEnd)}`].filter(Boolean).join(';');
    const attrs = { type: 'button', title: describe(s), 'aria-label': describe(s), 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'data-id': s.id };
    const name = el('span', { class: 'kg__name', text: s.nameKo });
    // a short bar: drawn where it is, tapped through its own 24px target (kept clear of its neighbours')
    if (!s.dot && s.hit !== null && s.hit !== undefined) {
      const hit = el('button', { ...attrs, class: `kg__hit${s.current ? ' is-cur' : ''}`, style: `left:${pct(s.hit)}` });
      hit.addEventListener('click', () => showPop(hit, root, popFor(s)));
      return [el('span', { class: `${cls.join(' ')} is-drawn`, style, 'aria-hidden': 'true' }, [name]), hit];
    }
    const b = el('button', { ...attrs, class: cls.join(' '), style }, [name]);
    b.addEventListener('click', () => showPop(b, root, popFor(s)));
    return b;
  };
  const moreEl = (row) => {
    if (!row.more.length) return null;
    const b = el('button', { class: 'kg__more', type: 'button', text: `+${row.more.length}`, 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
      'aria-label': `다른 ${row.labelKo} ${row.more.length}명: ${row.more.map(s => s.nameKo).join(', ')}` });
    b.addEventListener('click', () => showPop(b, root, { title: `다른 ${row.labelKo}`, meta: null, named: true, groups: row.more.map(s => ({ ...timeGroup(s), here: s.current })) }));
    return b;
  };
  const rows = m.rows.map(row => el('div', { class: `kg__row kg__row--${row.kind}${time ? '' : ' kg__row--seq'}`, style: `--lanes:${row.lanes}` }, [
    el('span', { class: 'kg__lbl' }, [el('span', { text: row.labelKo }), moreEl(row)]),
    el('div', { class: 'kg__track' }, row.segments.flatMap(s => segEl(row, s))),
  ]));
  const axis = time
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
  const fuzzy = m.rows.some(r => [...r.segments, ...r.more].some(s => s.fuzzy));
  const title = `kg-${eventId}`;
  root.replaceChildren(
    el('div', { class: 'kg__head' }, [
      el('h5', { class: 'kg__t', id: title, text: m.titleKo }),
      el('span', { class: 'kg__basis', text: m.basisKo }),
    ]),
    el('div', { class: 'kg__plot', style: `--now:${m.nowX}` }, [...rows, axis]),
    el('p', { class: 'kg__cap' }, [
      el('span', { class: 'kg__mark', 'aria-hidden': 'true' }),
      el('span', { class: 'kg__now', text: time ? `이 사건 · ${m.nowLabel}` : '이 사건' }),
      m.nowNote ? el('span', { text: ` — ${m.nowNote}.` }) : null,
      el('span', { text: ` ${HINT[m.setId] || ''}${fuzzy ? ' 점선은 어림한 연대입니다.' : ''}` }),
    ]),
  );
  root.setAttribute('aria-labelledby', title);
  root.removeAttribute('aria-label');
  root.removeAttribute('aria-busy');
}

/**
 * The strip for `event` in a card, or null when none applies. Before data/kings.json has arrived it is an
 * empty labelled slot, filled in place when the file lands (and removed if it fails or no row applies).
 * `events`: all events (ds.events), for the popover's lists.
 */
export function kingsStrip(event, { store, events = [] }) {
  if (!stripKind(event)) return null;
  const root = el('section', { class: 'kg', 'aria-label': '그때의 왕과 선지자' });
  const fill = (d) => {
    const m = kingStrip(event, d);
    if (!m) { root.remove(); return false; }
    render(root, m, { store, eventId: event.id, events, set: d.sets.find(s => s.id === m.setId) });
    return true;
  };
  if (data) return fill(data) ? root : null;
  root.setAttribute('aria-busy', 'true');
  root.classList.add('kg--pending');
  load().then((d) => { root.classList.remove('kg--pending'); fill(d); }, () => root.remove());
  return root;
}
