// 「더 읽기」 under an event: the Church's study pages on its chapters and the topics its verses are listed under
// (core/study.js, data/study.json). Links only; nothing while the table is on its way or did not load.
import { lessonsFor, topicsFor } from '../core/study.js';
import { el } from './dom.js';

const out = (cls, href, text, label) => el('a', { class: `link ${cls}`, href, target: '_blank', rel: 'noopener', text, ...(label ? { 'aria-label': label } : {}) });

/** The block for an event with `refs`, or null when the table (`doc`) has nothing on them. */
export function studyEl(doc, refs) {
  const lessons = lessonsFor(doc, refs);
  const topics = topicsFor(doc, refs);
  if (!lessons.length && !topics.length) return null;
  return el('div', { class: 'study' }, [
    el('h5', { class: 'study__k', text: '더 읽기' }),
    lessons.length ? el('ul', { class: 'study__l' }, lessons.map(l => el('li', {}, [out('study__a', l.url, l.label)]))) : null,
    topics.length ? el('p', { class: 'study__t' }, [
      el('span', { class: 'study__tk', text: '주제' }),
      ...topics.map(t => el('span', { class: 'study__topic' }, [
        t.url ? out('study__a', t.url, t.name, `경전 안내서: ${t.name}`) : el('span', { text: t.name }),
        out('study__tg', t.tg, '영문', `Topical Guide(영문): ${t.name}`),
      ])),
    ]) : null,
  ]);
}
