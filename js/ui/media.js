// "관련 영상" (embedded YouTube, privacy-enhanced) and "관련 자료" (further-study links) blocks.
import { el } from './dom.js';
import { groupRelated, videoKind, videoEmbedUrl, videoWatchUrl, videoThumbUrl, relatedCount, uniqueVideos } from '../core/related.js';

export { relatedCount };

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * One video: a 16:9 frame reserved up front (no layout shift) holding a poster button — the video's
 * thumbnail and a play mark. The youtube-nocookie player loads only when the button is pressed (final
 * review M12): a card with many videos is one tab stop per video, not a run inside each player, and no
 * player is fetched before it is wanted. Then title, channel (independent research groups are labelled as
 * such) and a "YouTube에서 보기 ↗" link.
 */
export function videoFigure(v, { cls = '' } = {}) {
  const frame = el('div', { class: 'vid__frame', 'data-state': 'poster' });
  const thumb = el('img', { class: 'vid__thumb', alt: '', src: videoThumbUrl(v), loading: 'lazy', decoding: 'async' });
  thumb.addEventListener('error', () => { thumb.remove(); });
  const poster = el('button', { class: 'vid__poster', type: 'button', 'aria-label': `동영상 재생: ${v.title}` }, [
    thumb,
    el('span', { class: 'vid__play', 'aria-hidden': 'true' }, [el('span', { class: 'vid__tri' }), el('span', { text: '재생' })]),
  ]);
  poster.addEventListener('click', () => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('class', 'vid__iframe');
    iframe.setAttribute('src', `${videoEmbedUrl(v)}&autoplay=1`);
    iframe.setAttribute('title', `YouTube 동영상: ${v.title}`);
    iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.addEventListener('load', () => { frame.dataset.state = 'loaded'; });
    frame.dataset.state = 'loading';
    frame.replaceChildren(el('span', { class: 'ph__bar', 'aria-hidden': 'true' }), iframe);
    iframe.focus();
  });
  frame.append(poster);
  const independent = videoKind(v.channel) === 'independent';
  return el('figure', { class: `vid ${cls}`.trim() }, [
    frame,
    el('figcaption', { class: 'vid__cap' }, [
      el('span', { class: 'vid__t', text: v.title }),
      el('span', { class: 'vid__m' }, [
        independent ? el('span', { class: 'vid__ind', text: '독립 연구 단체 영상' }) : null,
        el('span', { text: v.channel }),
        v.start ? el('span', { class: 'num', text: ` · ${mmss(v.start)}부터` }) : null,
      ]),
      independent ? el('span', { class: 'vid__note', text: '교회가 아닌 독립 연구 단체가 만든 영상입니다.' }) : null,
      el('a', { class: 'vid__yt link', href: videoWatchUrl(v), target: '_blank', rel: 'noopener', text: 'YouTube에서 보기 ↗' }),
    ]),
  ]);
}

/** `seen`: one Set per card, so a video shown higher up is not shown again (core/related.js uniqueVideos). */
export function videoList(videos, seen = new Set()) {
  return uniqueVideos((videos || []).filter(v => v && videoKind(v.channel)), seen).map(v => videoFigure(v));
}

/** "관련 자료" grouped 교회 / BYU / 독립 연구 단체 (last, with a note). Null when empty. */
export function relatedEl(links) {
  const groups = groupRelated(links);
  if (!groups.length) return null;
  return el('div', { class: 'rel-links' }, groups.map(g => el('div', { class: 'src-group', 'data-group': g.id }, [
    el('h4', { class: 'src-group__title', text: g.title }),
    g.id === 'independent' ? el('p', { class: 'rel-links__note', text: '교회나 BYU가 아닌 독립 연구 단체의 자료입니다.' }) : null,
    el('ul', { class: 'd-list' }, g.items.map(l => el('li', { class: 'd-row' }, [
      el('a', { class: 'link', href: l.url, target: '_blank', rel: 'noopener', text: l.label }),
    ]))),
  ])));
}
