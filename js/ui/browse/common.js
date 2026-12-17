// Shared by the index panel's parts (js/ui/browse.js and js/ui/browse/*.js).
import { el } from '../dom.js';

/** The 「개략도」 tag on a schematic journey or place. */
export const schTag = () => el('span', { class: 'dtag', text: '개략도' });
