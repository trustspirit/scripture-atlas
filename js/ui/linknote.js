// A link that names something the atlas does not have (mistyped, or gone): said over the map, instead of opening the
// start view as if nothing had been asked for.
import { mapNote } from './mapnotes.js';
import { openOf } from '../core/focus.js';

const WHAT = { place: '장소를', journey: '여정을', person: '인물을', temple: '성전을', hymn: '찬송가를', saints: '「성도들」 장을' };
const STAYS_MS = 12000;

/** Returns say(kind): core/hash.js deadLink's answer (null: nothing to say), or 'temple'. */
export function mountLinkNote(stage, store) {
  const note = mapNote(stage, { cls: 'map-deadlink', order: -1 });
  let timer = 0;
  const hide = () => { clearTimeout(timer); note.hide(); };
  store.subscribe((s) => { const o = openOf(s); if (!note.el.hidden && (o.card || o.detail)) hide(); });
  return (kind) => {
    if (!WHAT[kind]) return;
    note.show(`링크에 적힌 ${WHAT[kind]} 찾지 못했습니다. 주소를 다시 확인해 주세요.`);
    clearTimeout(timer);
    timer = setTimeout(hide, STAYS_MS);
  };
}
