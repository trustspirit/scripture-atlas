import { commonsInfoUrl, thumbFromInfo, commonsPageUrl, photoWidth, commonsDirectThumb, churchPhotoUrl, churchPhotoWidths, flickrPhotoSrcs } from '../core/commons.js';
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
  if (photo && photo.source === 'church') return churchFigure(photo, { frameWidth, shape, caption, cls, priority });
  if (photo && photo.source === 'flickr') return flickrFigure(photo, { frameWidth, shape, caption, cls, priority });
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

/** After `tried` failed loads of `srcs` (largest first): the next URL to try, or null (hide the figure). */
export function churchFallback(srcs, tried) {
  return tried < srcs.length ? srcs[tried] : null;
}

/**
 * The figure already in `root` that shows `photo` (same file, same caption, so the same credit too), to be kept
 * across a redraw rather than faded in again; null otherwise (a place card's figure of a file its temple card
 * also shows has a caption of its own: the temple card builds its own, task 65 review M2).
 */
export function keptFigure(root, photo) {
  if (!photo) return null;
  const key = photo.file || photo.url;
  return [...root.querySelectorAll('.pc-photo')].find(f => f.dataset.file === key
    && ((f.querySelector('.ph__caption') || {}).textContent || '') === (photo.caption || '')) || null;
}

/**
 * A temple with no free photo on Commons shows the Church's own (data/temples.json `source: "church"`; owner
 * ruling 12-18), as does a Church history site (a place's photo, owner 12-20): the picture on the Church's page, loaded straight from the Church's image host (no CORS
 * there, so no crossorigin, and js/sw.js leaves it to the network: never precached or kept), credited
 * 「사진 © Intellectual Reserve, Inc. · 교회 성전(사적지) 안내 페이지」 with a link to that page. In the same frame as a
 * Commons photo; if it fails to load the whole figure goes, rather than an empty frame and a credit.
 */
function churchFigure(photo, opts) {
  const w = photoWidth(opts.frameWidth, window.devicePixelRatio || 1);
  const widths = churchPhotoWidths(w);
  const srcs = widths.map(x => churchPhotoUrl(photo.url, x));
  const where = /\/learn\/historic-sites\//.test(photo.page || '') ? '교회 사적지 안내 페이지' : '교회 성전 안내 페이지';
  return hostedFigure(photo, srcs, widths[0], [el('span', { text: '사진 © Intellectual Reserve, Inc. · ' }),
    el('a', { class: 'link', href: photo.page, target: '_blank', rel: 'noopener', text: where })], opts);
}

/** A Flickr photo under a free license: credited to its author and license, linking its Flickr page. */
function flickrFigure(photo, opts) {
  const w = photoWidth(opts.frameWidth, window.devicePixelRatio || 1);
  return hostedFigure(photo, flickrPhotoSrcs(photo.url, w), w, [el('span', { text: `사진 ${photo.author} · ${photo.license} · ` }),
    el('a', { class: 'link', href: photo.page, target: '_blank', rel: 'noopener', text: 'Flickr' })], opts);
}

/**
 * A photo hotlinked from a host other than Commons (no CORS, no API): `srcs` largest first, the next tried when one
 * fails to load, and the figure hidden when none does (churchFallback). `credit`: the credit line's parts.
 */
function hostedFigure(photo, srcs, iw, credit, { shape, caption, cls, priority }) {
  const [rw, rh] = RATIO[shape] || RATIO.wide;
  if (!srcs[0]) return null;
  const img = el('img', {
    class: 'ph__img',
    width: String(iw), height: String(Math.round((iw * rh) / rw)),
    alt: photo.caption || '',
    loading: priority ? 'eager' : 'lazy', fetchpriority: priority ? 'high' : 'auto',
    decoding: 'async', referrerpolicy: 'no-referrer',
  });
  const frame = el('div', { class: 'ph__frame', 'data-state': 'loading', style: `aspect-ratio:${rw} / ${rh}` }, [
    el('span', { class: 'ph__bar', 'aria-hidden': 'true' }),
    img,
  ]);
  const cap = caption !== 'none'
    ? el('figcaption', { class: 'ph__cap' }, [
      caption === 'full' && photo.caption ? el('span', { class: 'ph__caption', text: photo.caption }) : null,
      el('span', { class: 'ph__credit' }, credit),
    ])
    : null;
  const fig = el('figure', { class: `ph ph--${shape} ${cls}`.trim(), 'data-file': photo.url }, [frame, cap]);
  img.addEventListener('load', () => { frame.dataset.state = 'loaded'; });
  let tried = 0;
  img.addEventListener('error', () => {
    const next = churchFallback(srcs, ++tried);
    if (next) img.src = next; else fig.hidden = true;
  });
  img.src = srcs[0];
  return fig;
}
