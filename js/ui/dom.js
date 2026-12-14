import { scriptureUrl } from '../core/refs.js';
// Tiny DOM builder: textContent only (never innerHTML).
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) if (c) node.append(c);
  return node;
}

/** A scripture reference: a link to the Korean 복음 자료실 when the book is known, else plain text. */
export function refEl(ref, cls = 'pc-ref') {
  const url = scriptureUrl(ref);
  return url
    ? el('a', { class: `${cls} ${cls}--link`, href: url, target: '_blank', rel: 'noopener', text: ref, title: `${ref} 복음 자료실에서 읽기 (새 창)` })
    : el('span', { class: cls, text: ref });
}
