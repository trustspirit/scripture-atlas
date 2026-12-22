// 「링크 복사」 on a place, temple, journey or person; on phones 「공유」, the system's own sheet (an installed app has no
// address bar to copy from).
import { hashFor } from '../core/hash.js';
import { el } from './dom.js';
import { icon } from './icons.js';
import { isMobile } from '../env.js';

/** The address of `state`'s journey, person or place (core/hash.js hashFor), whatever else is open. */
export const linkTo = (state) => `${location.origin}${location.pathname}${hashFor(state)}`;

async function copy(url) {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    // no clipboard permission (e.g. an insecure origin): select the link in a prompt-free fallback
    const ta = el('textarea', { class: 'sr-only', 'aria-hidden': 'true' });
    ta.value = url;
    document.body.append(ta);
    ta.select();
    const ok = !!document.execCommand && document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

// what was done, said to a screen reader from one place outside the button (inside, it would be part of its name)
let live = null;
function say(text) {
  if (!live) { live = el('p', { class: 'sr-only', role: 'status' }); document.body.append(live); }
  live.textContent = text;
}

/**
 * `url()`: what it shares, asked when pressed (by default the page's address, which names the open card). `on`: 'card' or
 * 'detail', where it stands (a card and a journey can both be open: ui/focus.js tells them apart by it).
 */
export function shareButton(url = () => location.href, on = 'card') {
  const native = isMobile() && typeof navigator.share === 'function';
  const label = native ? '공유' : '링크 복사';
  const text = el('span', { class: 'pc-copy__t', text: label });
  const b = el('button', { class: 'pc-copy', type: 'button', 'data-refocus': `share:${on}`, title: native ? '이 화면으로 바로 오는 링크를 보냅니다' : '이 화면으로 바로 오는 링크를 복사합니다' }, [icon('link'), text]);
  let timer = 0;
  b.addEventListener('click', async () => {
    if (native) {
      try { await navigator.share({ title: document.title, url: url() }); return; } catch (err) {
        if (err && err.name === 'AbortError') return; // closed without sending
      }
    }
    text.textContent = await copy(url()) ? '복사했습니다' : '복사하지 못했습니다';
    say(text.textContent);
    clearTimeout(timer);
    timer = setTimeout(() => { text.textContent = label; say(''); }, 2000);
  });
  return b;
}
