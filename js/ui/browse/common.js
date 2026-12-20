// Shared by the index panel's parts (js/ui/browse.js and js/ui/browse/*.js).
import { el, detailNote } from '../dom.js';

/** The 「개략도」 tag on a schematic journey or place. */
export const schTag = () => el('span', { class: 'dtag', text: '개략도' });

/**
 * Over the 인물 tab's list: the people's text (data/people.json — summaries, stories) did not load. The names
 * are in the core and stay; the note says what is missing and offers 다시 시도 (`retry`). null otherwise (on its
 * way the summaries simply fill in).
 */
export const PEOPLE_TEXT_FAILED = '인물 설명을 불러오지 못했습니다';
export function peopleTextNote(detail, retry) {
  return detail && detail.status === 'failed' ? detailNote({ status: 'failed', retry }, PEOPLE_TEXT_FAILED) : null;
}
