// The browser tab's title: the innermost thing open, so tabs, bookmarks and the history can be told apart. Pure, no DOM.
export const SITE = '경전 지도 Scripture Atlas';

/** `names`: {place, journey, person, temple}, each an id's name (undefined while its file is not in). */
export function titleFor(s, names) {
  const playing = !!(s.selectedJourneyId && s.player);
  const name = (!playing && ((s.selectedPlaceId && names.place(s.selectedPlaceId)) || (s.selectedTempleId && names.temple(s.selectedTempleId))))
    || (s.selectedJourneyId && names.journey(s.selectedJourneyId))
    || (s.selectedPersonId && names.person(s.selectedPersonId))
    || (s.surface === 'schematic' && '몰몬경 개략도');
  return name ? `${name} — 경전 지도` : SITE;
}
