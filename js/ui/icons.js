// Small monochrome inline SVG icons (currentColor). Built with DOM APIs, no innerHTML.
const NS = 'http://www.w3.org/2000/svg';

const SHAPES = {
  route: [20, 18, [['circle', { cx: 4, cy: 14, r: 2.6, fill: 'currentColor' }], ['circle', { cx: 16, cy: 4, r: 2.6, fill: 'currentColor' }], ['path', { d: 'M4 14C9 14 9 4 16 4', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }]]],
  pin: [18, 18, [['circle', { cx: 9, cy: 7, r: 4.6, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }], ['path', { d: 'M9 11.6v6', stroke: 'currentColor', 'stroke-width': 1.6 }]]],
  ruler: [20, 18, [['path', { d: 'M1 13h18M3 9v8M10 9v8M17 9v8', stroke: 'currentColor', 'stroke-width': 1.6, fill: 'none' }]]],
  back: [16, 16, [['path', { d: 'M10 2L4 8l6 6', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8 }]]],
  play: [14, 16, [['path', { d: 'M1 1l12 7-12 7z', fill: 'currentColor' }]]],
  pause: [14, 14, [['rect', { x: 2, y: 1, width: 3.5, height: 12, fill: 'currentColor' }], ['rect', { x: 8.5, y: 1, width: 3.5, height: 12, fill: 'currentColor' }]]],
  prev: [14, 14, [['path', { d: 'M2 1v12M13 1L4 7l9 6z', fill: 'currentColor', stroke: 'currentColor', 'stroke-width': 1.2 }]]],
  next: [14, 14, [['path', { d: 'M12 1v12M1 1l9 6-9 6z', fill: 'currentColor', stroke: 'currentColor', 'stroke-width': 1.2 }]]],
  link: [16, 16, [['path', { d: 'M6.5 9.5l3-3M5.6 7.6L4.2 9a2.4 2.4 0 0 0 3.4 3.4l1.4-1.4M10.4 8.4L11.8 7a2.4 2.4 0 0 0-3.4-3.4L7 5', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round' }]]],
  close: [16, 16, [['path', { d: 'M2 2l12 12M14 2L2 14', stroke: 'currentColor', 'stroke-width': 1.8 }]]],
};

export function icon(name) {
  const [w, h, parts] = SHAPES[name];
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `ic ic--${name}`);
  for (const [tag, attrs] of parts) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    svg.append(n);
  }
  return svg;
}
