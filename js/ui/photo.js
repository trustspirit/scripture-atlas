import { commonsInfoUrl, thumbFromInfo, commonsPageUrl, photoWidth } from '../core/commons.js';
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
 */
export function photoFigure(photo, { frameWidth = 440, shape = 'wide', caption = 'full', cls = '' } = {}) {
  if (!photo || !photo.file) return null;
  const [rw, rh] = RATIO[shape] || RATIO.wide;
  const w = photoWidth(frameWidth, window.devicePixelRatio || 1);
  const img = el('img', {
    class: 'ph__img',
    width: String(w), height: String(Math.round((w * rh) / rw)),
    alt: photo.caption || '',
    loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', crossorigin: 'anonymous',
  });
  const frame = el('div', { class: 'ph__frame', 'data-state': 'loading', style: `aspect-ratio:${rw} / ${rh}` }, [
    el('span', { class: 'ph__bar', 'aria-hidden': 'true' }),
    el('span', { class: 'ph__msg', text: '사진을 불러오지 못했습니다' }),
    img,
  ]);
  const done = (state) => { frame.dataset.state = state; };
  img.addEventListener('load', () => done('loaded'));
  img.addEventListener('error', () => done('error'));
  thumbnail(photo.file, w).then((src) => { if (src) img.src = src; else done('error'); }, () => done('error'));

  const cap = caption !== 'none'
    ? el('figcaption', { class: 'ph__cap' }, [
      caption === 'full' && photo.caption ? el('span', { class: 'ph__caption', text: photo.caption }) : null,
      el('span', { class: 'ph__credit' }, [
        el('span', { text: `사진 ${photo.author} · ${photo.license} · ` }),
        el('a', { class: 'link', href: commonsPageUrl(photo.file), target: '_blank', rel: 'noopener', text: 'Wikimedia Commons' }),
      ]),
    ])
    : null;
  return el('figure', { class: `ph ph--${shape} ${cls}`.trim() }, [frame, cap]);
}
