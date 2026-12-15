// Layers button (d1): the basemap choice (지형 / 위성) and the symbol legend behind one small button —
// in the top bar on wide screens, floating over the map (44px) on phones. A disclosure: the button
// toggles the panel; Escape or a click outside closes it.
import { googleSatelliteUrl } from '../core/commons.js';
import { legendRows } from '../core/symbols.js';
import { symbolParts, SYMBOL_BOX } from '../map/glyphs.js';
import { el } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const LAYERS_ICON = () => {
  const s = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ width: 18, height: 18, viewBox: '0 0 20 20', 'aria-hidden': 'true', class: 'layers__ic' })) s.setAttribute(k, v);
  const p = document.createElementNS(NS, 'path');
  for (const [k, v] of Object.entries({ d: 'M10 3l7 4-7 4-7-4zM3 11l7 4 7-4', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linejoin': 'round' })) p.setAttribute(k, v);
  s.append(p);
  return s;
};

/** Inline SVG of a map symbol (same parts as the map's images), in the scripture colour `color`. */
export function symbolSvg(key, color = '#1B1E23') {
  const size = SYMBOL_BOX.default;
  const s = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ width: 26, height: 26, viewBox: `${-size / 2 + 2} ${-size / 2 + 2} ${size - 4} ${size - 4}`, 'aria-hidden': 'true', class: 'sym' })) s.setAttribute(k, v);
  for (const part of symbolParts(key)) {
    const p = document.createElementNS(NS, 'path');
    const col = (t) => (t === 'c' ? color : t);
    p.setAttribute('d', part.d);
    p.setAttribute('fill', part.fill ? col(part.fill) : 'none');
    if (part.rule) p.setAttribute('fill-rule', part.rule);
    if (part.stroke) {
      p.setAttribute('stroke', col(part.stroke));
      p.setAttribute('stroke-width', String(part.width || 1));
      p.setAttribute('stroke-linejoin', 'round');
      if (part.dash) p.setAttribute('stroke-dasharray', part.dash.join(' '));
    }
    s.append(p);
  }
  return s;
}

export function createLayers({ store, map, places }) {
  const label = el('span', { class: 'layers__t' });
  const btn = el('button', { class: 'layers__btn', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'layers-panel' }, [LAYERS_ICON(), label]);
  const terrainBtn = el('button', { class: 'layers__opt', type: 'button', 'data-sat': 'false', text: '지형' });
  const satBtn = el('button', { class: 'layers__opt', type: 'button', 'data-sat': 'true', text: '위성' });
  for (const b of [terrainBtn, satBtn]) b.addEventListener('click', () => store.set({ satellite: b.dataset.sat === 'true' }));
  // Opens Google's satellite view at the current map centre. MapLibre zoom uses 512px tiles, Google 256px: +1.
  const google = el('a', { class: 'layers__google', href: '#', target: '_blank', rel: 'noopener', text: '현재 위치를 Google 위성에서 열기 ↗' });
  const refresh = () => { const c = map.getCenter(); google.href = googleSatelliteUrl([c.lng, c.lat], map.getZoom() + 1); };
  for (const ev of ['click', 'focus', 'pointerenter']) google.addEventListener(ev, refresh);

  const legend = el('ul', { class: 'legend', 'aria-label': '기호' }, legendRows(places).map(r => el('li', { class: 'legend__r' }, [symbolSvg(r.key), el('span', { text: r.label })])));
  const panel = el('div', { class: 'layers__pop', id: 'layers-panel', role: 'group', 'aria-label': '바탕 지도와 기호', hidden: true }, [
    el('p', { class: 'layers__h', text: '바탕 지도' }),
    el('div', { class: 'layers__seg', role: 'group', 'aria-label': '바탕 지도' }, [terrainBtn, satBtn]),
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
    label.textContent = s.satellite ? '위성' : '지형';
    document.documentElement.toggleAttribute('data-sat', !!s.satellite); // map chrome reads on imagery
    btn.setAttribute('aria-label', `바탕 지도와 기호 (지금 ${s.satellite ? '위성' : '지형'})`);
    root.hidden = s.surface === 'schematic';
    if (root.hidden) open(false);
  };
  store.subscribe(render);
  render(store.get());
  return root;
}
