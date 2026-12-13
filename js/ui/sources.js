import { groupSources } from '../core/sources.js';
import { el } from './dom.js';

/** Sources grouped by publisher (교회 / BYU / 좌표·사진 / 기타). Returns null when there is nothing to show. */
export function sourceGroupsEl(sources, cls = 'd-sources') {
  const groups = groupSources(sources);
  if (!groups.length) return null;
  return el('div', { class: cls }, groups.map(g => el('div', { class: 'src-group', 'data-group': g.id }, [
    el('h4', { class: 'src-group__title', text: g.title }),
    el('ul', { class: 'd-list' }, g.items.map(s => el('li', { class: 'd-row' }, [
      el('a', { class: 'link', href: s.url, target: '_blank', rel: 'noopener', text: s.label }),
    ]))),
  ])));
}
