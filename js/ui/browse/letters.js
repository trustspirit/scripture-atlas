// The way to a letter in the 장소 list: ㄱ … ㅎ over it, each going to its first name in the group on view; and ↑↓ from
// row to row in any list, so that 800 places are not 800 presses of Tab.
import { INITIALS, firstAt } from '../../core/initials.js';
import { el } from '../dom.js';

/** `list`: the index's list element. Returns the row of letters. */
export function createLetters(list) {
  const nameOf = (item) => item.querySelector('.item__t').firstChild.textContent;
  function go(letter) {
    const top = list.getBoundingClientRect().top;
    const groups = [...list.querySelectorAll('section.grp-sec, details.grp-sec[open]')];
    // the group whose rows are at the top of the list now
    const here = groups.find(g => g.getBoundingClientRect().bottom > top + 60) || groups[0];
    if (!here) return;
    const items = [...here.querySelectorAll(':scope > .item')];
    const to = items[firstAt(items.map(nameOf), letter)] || items[items.length - 1];
    if (!to) return;
    to.scrollIntoView({ block: 'start' }); // clear of the group's head (.item scroll-margin-top)
    to.focus({ preventScroll: true });
  }
  list.addEventListener('keydown', (e) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey || !e.target.matches('.item')) return;
    const items = [...list.querySelectorAll('.item')].filter(n => n.getClientRects().length);
    const to = items[items.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)];
    if (!to) return;
    e.preventDefault();
    to.focus();
  });
  return el('div', { class: 'abc', role: 'group', 'aria-label': '가나다 바로 가기', hidden: true },
    INITIALS.map(l => el('button', { class: 'abc__b', type: 'button', text: l, 'aria-label': `${l}으로 가기`, onclick: () => go(l) })));
}
