// Layers button (d1): the basemap choice (지형 / 위성), the era overlay (시대 경계, Task 32) and the symbol
// legend behind one small button — in the top bar on wide screens, floating over the map (44px) on phones.
// A disclosure: the button toggles the panel; Escape or a click outside closes it.
import { googleSatelliteUrl, formatYear } from '../core/commons.js';
import { legendRows } from '../core/symbols.js';
import { saveLayerPref } from './prefs.js';
import { ERA_OVERLAY_URL, AUTO, activeEra } from '../core/overlays.js';
import { symbolParts, SYMBOL_BOX } from '../core/glyphs.js';
import { visibleTemples } from '../core/temples.js';
import { setEraOverlay } from '../map/facade.js';
import { el, svgEl } from './dom.js';

const LAYERS_ICON = () => svgEl('svg', { width: 18, height: 18, viewBox: '0 0 20 20', 'aria-hidden': 'true', class: 'layers__ic' }, [
  svgEl('path', { d: 'M10 3l7 4-7 4-7-4zM3 11l7 4 7-4', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }),
]);

/** Inline SVG of a map symbol (same parts as the map's images), in the scripture colour `color`. */
export function symbolSvg(key, color = '#1B1E23') {
  const size = SYMBOL_BOX.default;
  const col = (t) => (t === 'c' ? color : t);
  return svgEl('svg', { width: 26, height: 26, viewBox: `${-size / 2 + 2} ${-size / 2 + 2} ${size - 4} ${size - 4}`, 'aria-hidden': 'true', class: 'sym' },
    symbolParts(key).map(part => svgEl('path', {
      d: part.d,
      fill: part.fill ? col(part.fill) : 'none',
      'fill-rule': part.rule,
      ...(part.stroke ? {
        stroke: col(part.stroke), 'stroke-width': part.width || 1, 'stroke-linejoin': 'round',
        'stroke-dasharray': part.dash ? part.dash.join(' ') : null,
      } : {}),
    })));
}

// The legend swatch for era boundaries: a wash with the dash-dot engraved border (as js/map/eras.js draws it).
const ERA_SWATCH = () => svgEl('svg', { width: 26, height: 14, viewBox: '0 0 26 14', 'aria-hidden': 'true', class: 'era-sw' }, [
  svgEl('rect', { x: 1, y: 4, width: 24, height: 9, fill: '#B08A3E', 'fill-opacity': 0.22 }),
  svgEl('path', { d: 'M1 4H25', stroke: '#5B4A33', 'stroke-width': 1.2, 'stroke-dasharray': '6 2.4 0.6 2.4', fill: 'none' }),
]);

/**
 * The era overlay section: a switch, the era (follow the journey / ruler, or one picked), and a legend line
 * that names what is drawn and says the boundaries are approximate. The overlay's data is fetched the
 * first time it is switched on.
 */
function eraSection({ store, map, index }) {
  const { act } = store;
  const box = el('input', { type: 'checkbox', class: 'layers__cb', id: 'era-toggle' });
  const toggle = el('label', { class: 'layers__chk', for: 'era-toggle' }, [box, el('span', { text: '옛 경계 겹쳐 보기' })]);
  const pick = el('select', { class: 'layers__sel', 'aria-label': '시대 경계의 시대' }, [el('option', { value: AUTO, text: '연대에 맞춤 (여정·눈금자)' })]);
  const key = el('p', { class: 'legend__r era-key' }, [ERA_SWATCH(), el('span', { class: 'era-key__t' })]);
  const note = el('p', { class: 'legend__note era-note' });
  // a failed load stays on screen (switch off, notice kept) until the reader toggles the overlay again
  box.addEventListener('change', () => { failed = false; act.setEras(box.checked); saveLayerPref('eras', box.checked); });
  pick.addEventListener('change', () => { act.setEraChoice(pick.value); saveLayerPref('eraChoice', pick.value); });

  let doc = null; // the loaded overlay file
  let loading = null;
  let failed = false;
  const load = () => {
    if (!loading) {
      loading = fetch(ERA_OVERLAY_URL)
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .then((d) => {
          doc = d;
          pick.append(...d.eras.map(e => el('option', { value: e.id, text: `${e.title} (${formatYear(e.year, e.circa)})` })));
          render(store.get());
        })
        .catch((err) => {
          console.error('era overlay failed to load', err);
          failed = true;
          loading = null;
          // switch off outside any store notification in progress; render keeps the notice while `failed`
          queueMicrotask(() => { if (store.get().eras) act.setEras(false); else render(store.get()); });
        });
    }
    return loading;
  };

  const keyText = key.querySelector('.era-key__t');
  let lastDrawn;
  function render(s) {
    box.checked = !!s.eras;
    pick.hidden = !s.eras || !doc;
    key.hidden = true;
    if (!s.eras && failed) {
      note.textContent = '시대 경계를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 켜 주세요.';
    } else if (!s.eras) {
      note.textContent = '고른 여정이나 눈금자의 연대에 맞는 옛 나라와 지파·속주의 경계를 지도에 엷게 겹쳐 봅니다. 경계는 모두 대략적입니다.';
    } else if (!doc) {
      note.textContent = '시대 경계를 불러오는 중…';
      if (!failed) load(); // after a failure, only the reader's next toggle tries again
    }
    let era = null;
    if (s.eras && doc) {
      pick.value = doc.eras.some(e => e.id === s.eraChoice) ? s.eraChoice : AUTO;
      era = activeEra(doc.eras, s.eraChoice, s, index.journeyById);
      const e = era && doc.eras.find(x => x.id === era);
      if (e) {
        key.hidden = false;
        keyText.textContent = `${e.title} · ${formatYear(e.year, e.circa)} · 대략적 경계`;
        note.textContent = `근거: ${e.sources.filter(x => x.label.startsWith('교회')).map(x => x.label.replace(/^교회 · /, '')).join(', ')}. 경계선은 옛 지도책을 따라 단순하게 그린 대략적인 것입니다.`;
      } else {
        // the copy fits the state: with a journey open, it is that journey's years that no era covers (finding 14)
        note.textContent = s.selectedJourneyId && index.journeyById.has(s.selectedJourneyId)
          ? '이 여정의 연대에 맞는 경계가 아직 없습니다. 위에서 시대를 고르면 그 시대의 경계를 겹쳐 봅니다.'
          : '지금 연대에는 맞는 경계가 없습니다. 여정을 고르거나 눈금자에서 시대를 좁히거나, 위에서 시대를 고르세요.';
      }
    }
    const drawn = `${era}|${s.satellite}`;
    if (drawn !== lastDrawn && (doc || !era)) {
      lastDrawn = drawn;
      setEraOverlay(map, { data: doc, era, satellite: !!s.satellite });
    }
  }
  store.subscribe(render);
  render(store.get());
  return [el('p', { class: 'layers__h', text: '시대 경계' }), toggle, pick, key, note];
}

/**
 * F4 the 「성전」 switch: today's dedicated temples on the map, those dedicated by the ruler's last year.
 * `templesDoc()` is data/temples.json's {status, data} (main.js loads it when the switch goes on).
 */
function templeSection({ store, templesDoc }) {
  const { act } = store;
  const box = el('input', { type: 'checkbox', class: 'layers__cb', id: 'temple-toggle' });
  const toggle = el('label', { class: 'layers__chk', for: 'temple-toggle' }, [box, symbolSvg('mtemple'), el('span', { text: '성전' })]);
  const note = el('p', { class: 'legend__note temple-note' });
  box.addEventListener('change', () => { act.setTemples(box.checked); saveLayerPref('temples', box.checked); });
  let last = '';
  function render(s) {
    box.checked = !!s.temples;
    const doc = templesDoc();
    let text;
    if (!s.temples) text = '오늘날 헌납된 성전과 경전·교회 역사의 옛 성전을 지도에 표시합니다. 눈금자의 연대 끝 해까지 헌납된 성전과, 그 연대에 서 있던 옛 성전만 보입니다.';
    else if (s.selectedJourneyId) text = '여정을 보는 동안에는 그 여정의 정거장 가까이에, 여정이 끝난 해까지 헌납된 성전과 여정의 연대에 서 있던 옛 성전만 표시합니다.';
    else if (doc.status === 'failed') text = '성전 목록을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 켜 주세요.';
    else if (doc.status !== 'ready') text = '성전 목록을 불러오는 중…';
    else {
      const all = doc.data.temples.length;
      const shown = visibleTemples(doc.data, s.yearRange).length;
      text = s.yearRange
        ? `헌납된 성전 ${all}곳 가운데 ${s.yearRange[1]}년까지 헌납된 ${shown}곳을 표시합니다.`
        : `헌납된 성전 ${all}곳 (개보수 중 포함, ${doc.data.asOf} 기준). 연대를 좁히면 그 끝 해까지 헌납된 성전만 보입니다.`;
    }
    if (text !== last) { last = text; note.textContent = text; }
  }
  store.subscribe(render);
  render(store.get());
  return [el('p', { class: 'layers__h', text: '성전' }), toggle, note];
}

/** 「여정 재생」: whether playing stays on a stop for as long as its text takes to read (js/ui/player.js). */
function playSection({ store }) {
  const { act } = store;
  const box = el('input', { type: 'checkbox', class: 'layers__cb', id: 'dwell-toggle' });
  const toggle = el('label', { class: 'layers__chk', for: 'dwell-toggle' }, [box, el('span', { text: '글이 길수록 오래 머무르기' })]);
  const note = el('p', { class: 'legend__note play-note' });
  box.addEventListener('change', () => { act.setDwellByText(box.checked); saveLayerPref('dwellByText', box.checked); });
  function render(s) {
    box.checked = !!s.dwellByText;
    const text = s.dwellByText ? '정거장마다 글의 첫 문장까지 읽을 만큼 머무릅니다.' : '정거장마다 똑같이 잠깐 머무르며 여정 전체를 이어 봅니다.';
    if (note.textContent !== text) note.textContent = text;
  }
  store.subscribe(render);
  render(store.get());
  return [el('p', { class: 'layers__h', text: '여정 재생' }), toggle, note];
}

/** What is behind the button: the basemap, the overlays and what the signs on the map mean. */
const NAME = '지도 설정·기호';

export function createLayers({ store, map, places, index, templesDoc = () => ({ status: 'idle', data: null }), colors = new Map() }) {
  const { act } = store;
  const label = el('span', { class: 'layers__t', text: NAME });
  const btn = el('button', { class: 'layers__btn', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'layers-panel' }, [LAYERS_ICON(), label]);
  const terrainBtn = el('button', { class: 'layers__opt', type: 'button', 'data-sat': 'false', text: '지형' });
  const satBtn = el('button', { class: 'layers__opt', type: 'button', 'data-sat': 'true', text: '위성' });
  for (const b of [terrainBtn, satBtn]) b.addEventListener('click', () => { const on = b.dataset.sat === 'true'; act.setSatellite(on); saveLayerPref('satellite', on); });
  // Opens Google's satellite view at the current map centre. MapLibre zoom uses 512px tiles, Google 256px: +1.
  const google = el('a', { class: 'layers__google', href: '#', target: '_blank', rel: 'noopener', text: '현재 위치를 Google 위성에서 열기 ↗' });
  const refresh = () => { const c = map.getCenter(); google.href = googleSatelliteUrl([c.lng, c.lat], map.getZoom() + 1); };
  for (const ev of ['click', 'focus', 'pointerenter']) google.addEventListener(ev, refresh);

  const legend = el('ul', { class: 'legend', 'aria-label': '기호' }, legendRows(places).map(r => el('li', { class: 'legend__r' }, [symbolSvg(r.key, r.collection ? colors.get(r.collection) : undefined), el('span', { text: r.label })])));
  const panel = el('div', { class: 'layers__pop', id: 'layers-panel', role: 'group', 'aria-label': '바탕 지도, 시대 경계, 성전, 여정 재생과 기호', hidden: true }, [
    el('p', { class: 'layers__h', text: '바탕 지도' }),
    el('div', { class: 'layers__seg', role: 'group', 'aria-label': '바탕 지도' }, [terrainBtn, satBtn]),
    ...eraSection({ store, map, index }),
    ...templeSection({ store, templesDoc }),
    ...playSection({ store }),
    el('p', { class: 'layers__h', text: '기호' }),
    legend,
    el('p', { class: 'legend__note', text: '기호 크기는 사건과 정거장 수에 따릅니다. 선 색은 경전·교회 역사 구분이며, 교리와 성약은 교회 역사에 들어 있습니다.' }),
    google,
  ]);
  const root = el('div', { class: 'layers' }, [btn, panel]);

  const open = (on) => {
    panel.hidden = !on;
    btn.setAttribute('aria-expanded', String(on));
    if (on) refresh();
  };
  btn.addEventListener('click', () => open(panel.hidden));
  document.addEventListener('pointerdown', (e) => { if (!panel.hidden && !root.contains(e.target)) open(false); });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); e.stopPropagation(); open(false); btn.focus(); }
  });

  const render = (s) => {
    terrainBtn.setAttribute('aria-pressed', String(!s.satellite));
    satBtn.setAttribute('aria-pressed', String(s.satellite));
    document.documentElement.toggleAttribute('data-sat', !!s.satellite); // map chrome reads on imagery
    const name = `${NAME} (지금 ${s.satellite ? '위성' : '지형'})`;
    btn.setAttribute('aria-label', name);
    btn.title = name; // tablets and phones show the sign alone
    root.hidden = s.surface === 'schematic';
    if (root.hidden) open(false);
  };
  store.subscribe(render);
  render(store.get());
  return root;
}
