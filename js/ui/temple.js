// F4 the temple card, in the right drawer (phones: the sheet) where a place card shows: the temple's name,
// a quiet 「개보수 중」 mark for one closed for renovation, the building's photo framed and credited as a place
// card's hero (Wikimedia Commons, free licences only; where Commons has no photo verified to show it, the
// Church's own from the temple's page, hotlinked: js/ui/photo.js churchFigure), its dedication (date, by whom), where it is, and the Church's own page for it. The model
// is js/core/temples.js; the card is drawn by js/main.js whenever `selectedTempleId` is set.
import { dedicatorId, dedicationLabel, isRenovating, RENOVATION_LABEL, TEMPLE_PAGE_LABEL, layerTemples, coordCheckLabel, templeOf, templesNeeded } from '../core/temples.js';
import { setTemples, setSelectedTemple } from '../map/facade.js';
import { googleMapsUrl } from '../core/commons.js';
import { formatCoord } from '../core/placefacts.js';
import { drawerBar } from './detail.js';
import { photoFigure, keptFigure } from './photo.js';
import { isMobile } from '../env.js';
import { sourceGroupsEl } from './sources.js';
import { el, detailNote } from './dom.js';

const link = (label, url, cls = 'link') => el('a', { class: cls, href: url, target: '_blank', rel: 'noopener', text: label });
const row = (k, v) => [el('dt', { text: k }), el('dd', {}, v)];
/** The dedicator's Korean name: a button opening the person view when `personId` is known (as names in event text). */
function byName(by, personId, act) {
  if (!personId) return el('span', { text: by.nameKo || '' });
  const b = el('button', { class: 'pname', type: 'button', 'data-person': personId, title: `인물 보기: ${by.nameKo}`, text: by.nameKo });
  b.addEventListener('click', () => act.personFromCard(personId));
  return b;
}

/**
 * Renders the temple card into `root`. `doc`: {status, data} of data/temples.json; `temple`: the entry (null
 * while the file loads, or when the id is unknown); `retry()` fetches the file again after a failure. `people`:
 * core/people.js peopleIndex — a dedicator who is in it is a button opening the person view (null: plain text).
 */
export function renderTempleCard(root, { temple, doc, store, retry, people = null }) {
  const { act } = store;
  // the same photo already shown with the same caption (the file arrived again, a retry): kept, no second
  // fade; a place card's figure of the same file (a temple-place) has its own caption, so it is built anew
  const hero = temple && temple.photos && temple.photos[0];
  const kept = keptFigure(root, hero);
  root.textContent = '';
  const bar = drawerBar('성전', null, () => act.closeTemple(), '성전 카드 닫기');
  bar.classList.add('tc-bar');
  if (!temple) {
    const note = detailNote(doc.status === 'failed' ? { status: 'failed', retry } : { status: 'pending' });
    root.append(bar, el('div', { class: 'drawer__card' }, [note]));
    return;
  }
  const head = el('header', { class: 'pc-head sheet-drag peek-end tc-head' }, [
    el('span', { class: 'tc-glyph', 'aria-hidden': 'true' }),
    el('h2', { class: 'pc-name', text: temple.nameKo }),
    el('span', { class: 'pc-en', lang: 'en', text: temple.nameEn }),
  ]);
  const reno = isRenovating(temple) ? el('p', { class: 'tc-reno-row' }, [el('span', { class: 'tc-reno', text: RENOVATION_LABEL })]) : null;
  const by = temple.dedicatedBy || {};
  const rows = [
    ...row('헌납', [el('span', { class: 'num', text: dedicationLabel(temple.dedicated.date) })]),
    ...row('헌납자', [byName(by, dedicatorId(temple, people), act), by.nameEn ? el('span', { class: 'tc-en', lang: 'en', text: ` ${by.nameEn}` }) : null]),
  ];
  if ((temple.rededicated || []).length) {
    rows.push(...row('재헌납', [el('span', { class: 'num', text: temple.rededicated.map(dedicationLabel).join(', ') })]));
  }
  rows.push(...row('위치', [
    el('b', { text: temple.locationKo }),
    el('span', { class: 'num tc-coord', text: ` ${formatCoord(temple.coord)} ` }),
    link('Google 지도 ↗', googleMapsUrl(temple.coord), 'link pc-facts__g'),
  ]));
  const facts = el('dl', { class: 'pc-facts tc-facts' }, rows);
  // the hero, as on a place card: under the name (phones: after the table, so the half snap shows it)
  const mobile = isMobile();
  const frameWidth = root.clientWidth || (mobile ? window.innerWidth : 440);
  const photo = kept || photoFigure(hero, { frameWidth, cls: 'pc-photo', priority: true });
  const note = temple.note ? el('p', { class: 'tc-note', text: temple.note }) : null;
  const page = link(`${TEMPLE_PAGE_LABEL} ↗`, temple.url, 'tc-page');
  const sources = [
    { label: `${TEMPLE_PAGE_LABEL}: ${temple.nameKo}`, url: temple.url },
    ...(temple.sources && /^https:\/\//.test(temple.sources.dedicatedBy || '') ? [{ label: '기타 · Church News 성전 연감 (헌납자)', url: temple.sources.dedicatedBy }] : []),
    ...(temple.sources && /^https:\/\//.test(temple.sources.dedicatedByNameKo || '') ? [{ label: '교회 · 헌납자 한국어 표기', url: temple.sources.dedicatedByNameKo }] : []),
    ...(temple.sources && /^https:\/\//.test(temple.sources.coord || '') ? [{ label: coordCheckLabel(temple), url: temple.sources.coord }] : []),
  ];
  const src = sourceGroupsEl(sources);
  const card = el('div', { class: 'drawer__card tc' }, [
    head, reno, mobile ? null : photo, facts, mobile ? photo : null, note, page,
    src ? el('section', { class: 'pc-sec tc-src' }, [el('h3', { class: 'sec-label', text: '출처' }), src]) : null,
  ]);
  root.append(bar, card);
}

/**
 * The 「성전」 layer on the map: data/temples.json is fetched the first time it is needed (the layer on, a temple
 * card open, the search in use), then the temples the ruler's range reaches are drawn while the layer is on,
 * the open one ringed. It starts on, as the reader last set it (js/ui/prefs.js). A temple picked from the search or a link
 * brings it into view (`show(temple)`), one tapped on the map does not; an unknown id closes its card once the file is in.
 * `docs`: js/core/load.js createDocLoader; `file`: the temples file's path; `standIns(state)`: the temples a
 * temple-place drawn on the map now already marks (core/temples.js templeStandIns), left off the layer.
 */
export function mountTempleLayer({ store, map, docs, file, show, standIns = () => null, journeyOf = () => null, personOf = () => null, onUnknown = () => {} }) {
  const { act } = store;
  let drawn = null;
  let ringed;
  let shownFor = null;
  let tapped = null; // the temple last opened from its marker: already in view, the map stays put
  function sync(s) {
    const doc = templesNeeded(s) ? docs.need(file) : docs.get(file);
    const data = doc.status === 'ready' ? doc.data : null;
    // a journey open: only its own temples (core/temples.js journeyTemples); a person open, likewise theirs
    // (core/people.js personTempleScope, null until the people's file is in); else the ruler's range
    const journey = s.selectedJourneyId ? journeyOf(s.selectedJourneyId) : s.selectedPersonId ? personOf(s.selectedPersonId) : null;
    const scope = s.selectedJourneyId ? `j:${s.selectedJourneyId}` : journey ? `p:${s.selectedPersonId}` : '';
    const skip = s.temples && data ? standIns(s) : null;
    const key = `${!!s.temples}|${data ? 1 : 0}|${s.yearRange ? s.yearRange.join(',') : ''}|${scope}|${s.selectedTempleId || ''}|${skip ? [...skip].sort().join(',') : ''}`;
    if (key !== drawn) {
      drawn = key;
      setTemples(map, layerTemples(data, s, { journey, skip }), (id) => { tapped = id; act.templeFromMap(id); });
    }
    if (s.selectedTempleId !== ringed) { ringed = s.selectedTempleId; setSelectedTemple(map, ringed); }
    // A ruler range that no longer reaches the open temple drops it from the layer (its crosshair goes with
    // it, being on the same source) but leaves its card open: as a place the filters hide keeps its card
    // (main.js renderDrawer closes nothing on a filter change).
    if (!s.selectedTempleId) { shownFor = null; return; }
    if (!data) return;
    const t = templeOf(data, s.selectedTempleId);
    if (!t) { act.closeTemple(); onUnknown(); return; }
    // a card opened from somewhere other than its marker (a link, a search pick, Back) brings the temple to the
    // middle of the free map (`show` returns false while the map is not the view shown: tried again later)
    if (shownFor !== t.id && (tapped === t.id || show(t) !== false)) shownFor = t.id;
  }
  store.subscribe(sync);
  sync(store.get());
}
