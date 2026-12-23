// The first consonant of a Korean name, as an index files it: the 장소 list's way to a letter (js/ui/browse.js). Pure.

/** The fourteen letters of a Korean index. */
export const INITIALS = Object.freeze([...'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ']);
// the nineteen initials of the Hangul syllables, a doubled consonant under its single one
const LEADS = [...'ㄱㄱㄴㄷㄷㄹㅁㅂㅂㅅㅅㅇㅈㅈㅊㅋㅌㅍㅎ'];

/** 'ㄱ' … 'ㅎ'; null for a name that does not begin with Hangul. */
export function initialOf(name) {
  const code = (name || '').charCodeAt(0) - 0xAC00;
  return code >= 0 && code < 11172 ? LEADS[Math.floor(code / 588)] : null;
}

/** Where to go in `names` (in Korean order) for `letter`: its first name, else the first of a later letter; -1: none. */
export function firstAt(names, letter) {
  const want = INITIALS.indexOf(letter);
  return names.findIndex(n => INITIALS.indexOf(initialOf(n)) >= want);
}
