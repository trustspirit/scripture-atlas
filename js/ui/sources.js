import { groupSources } from '../core/sources.js';
import { el } from './dom.js';

function groupEl(g) {
  return el('div', { class: 'src-group', 'data-group': g.id }, [
    el('h4', { class: 'src-group__title', text: g.title }),
    el('ul', { class: 'd-list' }, g.items.map(s => el('li', { class: 'd-row' }, [
      el('a', { class: 'link', href: s.url, target: '_blank', rel: 'noopener', text: s.label }),
    ]))),
  ]);
}

/**
 * Sources grouped by publisher (교회 / BYU / 좌표·사진 / 기타), every link shown: one-line links with no body
 * have nothing to fold (Task 62, owner 12-18: no toggle hides any of them).
 * Returns null when there is nothing to show.
 */
export function sourceGroupsEl(sources, cls = 'd-sources') {
  const groups = groupSources(sources);
  if (!groups.length) return null;
  return el('div', { class: cls }, groups.map(groupEl));
}
