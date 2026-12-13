import { groupSources } from '../core/sources.js';
import { el } from './dom.js';

const COLLAPSE_AFTER = 6; // total links above which the groups after the first fold away

function groupEl(g, { title = true } = {}) {
  return el('div', { class: 'src-group', 'data-group': g.id }, [
    title ? el('h4', { class: 'src-group__title', text: g.title }) : null,
    el('ul', { class: 'd-list' }, g.items.map(s => el('li', { class: 'd-row' }, [
      el('a', { class: 'link', href: s.url, target: '_blank', rel: 'noopener', text: s.label }),
    ]))),
  ]);
}

/**
 * Sources grouped by publisher (교회 / BYU / 좌표·사진 / 기타). Long lists show the first
 * COLLAPSE_AFTER links of the first group (교회 자료 when present) and fold the rest behind
 * "출처 더 보기 (N)".
 * Returns null when there is nothing to show.
 */
export function sourceGroupsEl(sources, cls = 'd-sources') {
  const groups = groupSources(sources);
  if (!groups.length) return null;
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  if (total <= COLLAPSE_AFTER + 2) return el('div', { class: cls }, groups.map(g => groupEl(g)));
  const [first, ...rest] = groups;
  const shown = { ...first, items: first.items.slice(0, COLLAPSE_AFTER) };
  const overflow = first.items.slice(COLLAPSE_AFTER);
  const hidden = [
    ...(overflow.length ? [groupEl({ ...first, items: overflow }, { title: false })] : []),
    ...rest.map(g => groupEl(g)),
  ];
  const more = total - shown.items.length;
  return el('div', { class: cls }, [
    groupEl(shown),
    el('details', { class: 'src-more' }, [
      el('summary', { class: 'src-more__toggle', text: `출처 더 보기 (${more})` }),
      ...hidden,
    ]),
  ]);
}
