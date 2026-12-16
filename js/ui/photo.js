import { commonsInfoUrl, thumbFromInfo, commonsPageUrl, photoWidth, commonsDirectThumb } from '../core/commons.js';
import { el } from './dom.js';

const RATIO = { wide: [3, 2], square: [1, 1] };

// file|width → Promise of the CORS thumbnail URL (one API answer per photo per page view)
const thumbs = new Map();
function thumbnail(file, width) {
  const key = `${file}|${width}`;
  if (!thumbs.has(key)) {
    const p = fetch(commonsInfoUrl(file, width))
      .then(r => (r.ok ? r.json() : null))
      .then(thumbFromInfo);
    p.catch(() => thumbs.delete(key)); // a failure (offline) is retried next time
    thumbs.set(key, p);
  }
  return thumbs.get(key);
}

/**
 * Commons photo in a frame whose size is fixed before the image loads (no layout shift): a quiet
 * loading bar while it loads, a fade-in when it arrives, and an in-frame message if it fails.
 * Returns null when there is no photo (no empty frame is drawn).
 * `caption`: 'full' (caption + credit), 'credit' (author/license only) or 'none'.
 * `frameWidth` is the expected CSS width of the frame, used to request a matching thumbnail.
 * `priority`: the photo is what the view is about (a place card's hero) — loaded at once and ahead of the
 * map tiles; others load lazily. With its storage `hash` (data/core.json) the thumbnail is requested
 * straight away; the imageinfo API is asked only when that fails (a file narrower than the thumbnail).
 */
export function photoFigure(photo, { frameWidth = 440, shape = 'wide', caption = 'full', cls = '', priority = false } = {}) {
  if (!photo || !photo.file) return null;
  const [rw, rh] = RATIO[shape] || RATIO.wide;
  const w = photoWidth(frameWidth, window.devicePixelRatio || 1);
  const img = el('img', {
    class: 'ph__img',
    width: String(w), height: String(Math.round((w * rh) / rw)),
    alt: photo.caption || '',
    loading: priority ? 'eager' : 'lazy', fetchpriority: priority ? 'high' : 'auto',
    decoding: 'async', referrerpolicy: 'no-referrer', crossorigin: 'anonymous',
  });
  const frame = el('div', { class: 'ph__frame', 'data-state': 'loading', style: `aspect-ratio:${rw} / ${rh}` }, [
    el('span', { class: 'ph__bar', 'aria-hidden': 'true' }),
    el('span', { class: 'ph__msg', text: '사진을 불러오지 못했습니다' }),
    img,
  ]);
  const done = (state) => { frame.dataset.state = state; };
  const direct = commonsDirectThumb(photo.file, photo.hash, w);
  let fallback = !!direct;
  const viaApi = () => thumbnail(photo.file, w).then((src) => { if (src) img.src = src; else done('error'); }, () => done('error'));
  img.addEventListener('load', () => done('loaded'));
  img.addEventListener('error', () => { if (fallback) { fallback = false; viaApi(); } else done('error'); });
  if (direct) img.src = direct; else viaApi();

  const cap = caption !== 'none'
    ? el('figcaption', { class: 'ph__cap' }, [
      caption === 'full' && photo.caption ? el('span', { class: 'ph__caption', text: photo.caption }) : null,
      el('span', { class: 'ph__credit' }, [
        el('span', { text: `사진 ${photo.author} · ${photo.license} · ` }),
        el('a', { class: 'link', href: commonsPageUrl(photo.file), target: '_blank', rel: 'noopener', text: 'Wikimedia Commons' }),
      ]),
    ])
    : null;
  return el('figure', { class: `ph ph--${shape} ${cls}`.trim(), 'data-file': photo.file }, [frame, cap]);
}
