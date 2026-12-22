// Where the keyboard goes when the control that had it is gone: drawn again from scratch, hidden behind what it
// opened, or closed with its card. Pure, no DOM: js/ui/focus.js watches the page and moves the focus.
//
// A target is a control's `data-refocus` key (`item:place:rome` a list row, `stop:4`, `strip:3`) or a part of the page:
// 'card' (the card's title), 'detail' (the journey's or person's title), 'player' (its play button), 'search' (the search box), 'map'.

/** What is open, each named as its list row is: {card, detail, player, search: the search is in use}. */
export function openOf(s) {
  const player = !!(s.selectedJourneyId && s.player);
  return {
    // while the player is up a selected place is its stop, not a card (js/ui/layout.js layoutOf)
    card: player ? null : s.selectedPlaceId ? `place:${s.selectedPlaceId}` : s.selectedTempleId ? `temple:${s.selectedTempleId}` : null,
    detail: s.selectedJourneyId ? `journey:${s.selectedJourneyId}` : s.selectedPersonId ? `person:${s.selectedPersonId}` : null,
    player,
    search: !!(s.queryLive && (s.query || '').trim()),
  };
}

/**
 * The targets to try in turn (the first that is on the page and visible takes the focus); [] leaves it alone.
 * `key`: the key of the control that had the focus; `lost`: it is gone or hidden; `was` / `now`: openOf before and
 * after; `keyboard`: the reader is using keys; `openers`: {card, detail} the keys of what opened them.
 */
export function focusPlan({ key, was, now, keyboard, lost, openers = {} }) {
  const cardOpened = !!now.card && now.card !== was.card;
  // a row of the list opened by key: on to the card, which is hundreds of rows down the tab order. A stop row or the
  // person's 다음 keeps the focus (the reader goes on stepping), and so does the search box
  if (!lost) return keyboard && cardOpened && String(key).startsWith('item:') ? ['card'] : [];
  const same = key ? [key] : [];
  // by mouse or touch only the same control, drawn again, takes it back; not a stop clicked in the player, where Space is
  // 재생 / 일시정지 as long as no button has the focus (js/ui/player.js)
  if (!keyboard) return String(key).startsWith('strip:') ? [] : same;
  const behind = [now.search ? 'search' : null, now.player ? 'player' : null, now.card ? 'card' : null, now.detail ? 'detail' : null, 'map'];
  const out = [];
  if (now.player !== was.player) out.push(now.player ? 'player' : now.card ? 'card' : 'detail');
  else if (cardOpened) out.push('card');
  else if (now.detail && now.detail !== was.detail) out.push('detail');
  else if (was.card && !now.card) out.push(openers.card, `item:${was.card}`);
  else if (was.detail && !now.detail) out.push(openers.detail, `item:${was.detail}`);
  else out.push(...same);
  return [...new Set([...out, ...behind].filter(Boolean))];
}
