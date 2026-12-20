// Pure helpers that turn the atlas dataset into a Markdown fact-check document.

export const CERT_LABEL = { known: '확실', probable: '추정', unknown: '미상' };

const list = (v) => (Array.isArray(v) ? v : []);
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function fmtYear(y) {
  if (y == null) return '';
  return y < 0 ? `기원전 ${-y}년` : `${y}년`;
}

export function fmtYears(range, circa) {
  const [a, b] = list(range);
  if (a == null) return '';
  const s = a === b || b == null ? fmtYear(a) : `${fmtYear(a)} – ${fmtYear(b)}`;
  return circa ? `약 ${s}` : s;
}

export function fmtCoord(c) {
  return Array.isArray(c) ? `${c[1]}, ${c[0]} (위도, 경도)` : '좌표 없음';
}

export function fmtLink(l) {
  return l && l.url ? `[${l.label || l.url}](${l.url})` : String(l?.label ?? '');
}

export function fmtSources(sources) {
  const s = list(sources);
  if (!s.length) return '- 출처: 없음';
  return ['- 출처:', ...s.map(x => `  - ${fmtLink(x)}`)].join('\n');
}

export function fmtVideos(videos) {
  const v = list(videos);
  if (!v.length) return '';
  return ['- 영상:', ...v.map(x =>
    `  - \`${x.youtubeId}\` ${x.title} (${x.channel})${x.start ? ` 시작 ${x.start}초` : ''} https://www.youtube.com/watch?v=${x.youtubeId}`)].join('\n');
}

export function fmtRelated(links) {
  const l = list(links);
  if (!l.length) return '';
  return ['- 관련 자료:', ...l.map(x => `  - ${fmtLink(x)}`)].join('\n');
}

export function fmtMd(table) {
  const [head, ...rows] = table;
  return [`| ${head.map(cell).join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.map(r => `| ${r.map(cell).join(' | ')} |`)].join('\n');
}

/** Curly-quoted spans (“…”) found in a text, for checking against the original. */
export function extractQuotes(text) {
  return [...String(text ?? '').matchAll(/“[^”]+”/g)].map(m => m[0]);
}

export function placeName(byId, id) {
  const p = byId.get(id);
  return p ? `${p.nameKo} (${id})` : `${id} (정의 없음)`;
}

export function fmtPlace(p) {
  const out = [`#### ${p.nameKo}${p.nameEn ? ` / ${p.nameEn}` : ''} — \`${p.id}\``];
  out.push(`- 좌표: ${fmtCoord(p.coord)}`);
  out.push(`- 확실성: ${CERT_LABEL[p.certainty] || p.certainty}${p.certaintyNote ? ` — ${p.certaintyNote}` : ''}`);
  if (p.modern) {
    const m = p.modern;
    out.push(`- 현대 지명: ${m.nameKo}${m.nameEn ? ` (${m.nameEn})` : ''}, ${m.country || ''}${m.note ? ` — ${m.note}` : ''}`);
  }
  if (p.summary) out.push(`- 요약: ${p.summary}`);
  if (p.background) out.push(`- 배경: ${p.background}`);
  const photos = list(p.photos);
  if (photos.length) out.push('- 사진:', ...photos.map(x => `  - ${x.file || x.url} / ${x.author || x.source} / ${x.license || '© IRI'} / ${x.caption}`));
  for (const extra of [fmtRelated(p.links), fmtVideos(p.videos), fmtSources(p.sources)]) if (extra) out.push(extra);
  return out.join('\n');
}

export function fmtEvent(e, byId) {
  const out = [`- **${e.title}** (\`${e.id}\`) · ${placeName(byId, e.placeId)} · ${fmtYears(e.year, e.circa)}`,
    `  - 본문: ${e.text}`, `  - 참조: ${list(e.refs).join(', ') || '없음'}`];
  for (const s of list(e.sources)) out.push(`  - 출처: ${fmtLink(s)}`);
  return out.join('\n');
}

export function fmtJourney(j, byId, eventById) {
  const out = [`#### ${j.title} — \`${j.id}\``,
    `- 기간: ${fmtYears(j.year, j.circa)} · 확실성: ${CERT_LABEL[j.certainty] || j.certainty}${j.view ? ` · 보기: ${j.view}` : ''}`,
    `- 요약: ${j.summary}`, '- 정거장:'];
  list(j.stops).forEach((s, i) => {
    const ev = s.eventId ? eventById.get(s.eventId) : null;
    const bits = [`${i + 1}. ${placeName(byId, s.placeId)}`];
    if (s.mode) bits.push(s.mode);
    if (s.certainty) bits.push(CERT_LABEL[s.certainty] || s.certainty);
    out.push(`  ${bits.join(' · ')} — ${s.note || ''}`);
    if (ev) out.push(`     - 사건: ${ev.title} (\`${ev.id}\`) · 참조 ${list(ev.refs).join(', ')}`);
    if (s.legQuote) out.push(`     - 구간 인용: ${s.legQuote}`);
  });
  out.push(fmtSources(j.sources));
  return out.join('\n');
}

export function fmtSchematic(sch, byId) {
  const out = [`#### ${sch.title} — \`${sch.id}\``, `- 설명: ${sch.caption}`, `- 좌표계: ${sch.grid}`];
  out.push('- 관계:');
  list(sch.relations).forEach(r => {
    out.push(`  - ${placeName(byId, r.from)} → ${placeName(byId, r.to)} [${r.kind}]: ${r.text}`);
    out.push(`    - 참조: ${list(r.refs).join(', ')}${r.quote ? `\n    - 인용: ${r.quote}` : ''}`);
  });
  const nodes = list(sch.nodes);
  if (nodes.length) {
    out.push('- 노드:');
    nodes.forEach(n => out.push(`  - ${placeName(byId, n.placeId)} [${n.kind}] (${n.x}, ${n.y})${n.disputed ? ' · 해석 논쟁' : ''}${n.note ? ` — ${n.note}` : ''}${n.refs ? ` · ${n.refs.join(', ')}` : ''}`));
  }
  list(sch.unplaced).forEach(u => out.push(`- 미표시: ${placeName(byId, u.placeId)} — ${u.note} · ${list(u.refs).join(', ')}`));
  out.push(fmtSources(sch.sources));
  return out.join('\n');
}

export function fmtHymn(h, byId) {
  const out = [`#### ${h.titleKo} / ${h.titleEn} — \`${h.id}\``,
    `- 번호: ${Object.entries(h.numbers || {}).map(([k, v]) => `${k} ${v}`).join(', ')}`,
    `- 작사: ${h.author}${h.composer ? ` · 작곡: ${h.composer}` : ''}`];
  list(h.places).forEach(p => out.push(`- 장소: ${placeName(byId, p.placeId)} [${p.kind}] — ${p.note}`));
  out.push(`- 이야기: ${h.story}`, fmtSources(h.sources));
  return out.join('\n');
}

export function fmtSaints(c, byId) {
  return [`#### 성도들 ${c.volume}권 ${c.chapter}장 ${c.titleKo} — \`${c.id}\``,
    `- 기간: ${fmtYears(c.year)}`, `- 장소: ${list(c.placeIds).map(id => placeName(byId, id)).join(', ')}`,
    `- 요약: ${c.summary}`, `- 링크: ${c.url}`, fmtSources(c.sources)].join('\n');
}

/** All quotes to check against the original: [{where, text}]. */
export function collectQuotes(ds) {
  const q = [];
  const add = (where, text) => { for (const t of extractQuotes(text)) q.push({ where, text: t }); };
  for (const e of ds.events) add(`사건 ${e.id}`, e.text);
  for (const p of ds.places) { add(`장소 ${p.id} 요약`, p.summary); add(`장소 ${p.id} 배경`, p.background); }
  for (const j of ds.journeys) for (const s of list(j.stops)) {
    if (s.legQuote) q.push({ where: `여정 ${j.id} · ${s.placeId}`, text: s.legQuote });
    add(`여정 ${j.id} · ${s.placeId}`, s.note);
  }
  for (const s of list(ds.schematics)) for (const r of list(s.relations)) {
    if (r.quote) q.push({ where: `개략도 ${s.id} · ${r.from}→${r.to} (${list(r.refs).join(', ')})`, text: r.quote });
  }
  for (const h of list(ds.hymns)) add(`찬송가 ${h.id}`, h.story);
  return q;
}

export function buildReview(ds, collections, { generated = '' } = {}) {
  const byId = new Map(ds.places.map(p => [p.id, p]));
  const eventById = new Map(ds.events.map(e => [e.id, e]));
  const quotes = collectQuotes(ds);
  const flagged = ds.places.filter(p => p.certainty !== 'known');
  const out = ['# 경전 지도 검증 문서', '', generated ? `생성: ${generated}` : '', '', '## 검증 체크리스트', ''];

  // Task 54: a hymn sits in the era of its first place link (its event's, else its own), a 「성도들」 chapter in 교회 역사
  const hymnEra = (h) => { const l = list(h.places)[0] || {}; const e = l.eventId && eventById.get(l.eventId); return e ? e.collection : l.era || 'history'; };
  out.push(fmtMd([['컬렉션', '사건', '여정', '찬송가', '성도들'], ...collections.map(c => [
    `${c.nameKo} (${c.id})`,
    ds.events.filter(e => e.collection === c.id).length,
    ds.journeys.filter(j => j.collection === c.id).length,
    ds.hymns.filter(h => hymnEra(h) === c.id).length || '-', c.id === 'history' ? ds.saints.length : '-'])]));
  out.push('', `- 전체: 장소 ${ds.places.length}, 사건 ${ds.events.length}, 여정 ${ds.journeys.length}, 찬송가 ${ds.hymns.length}, 성도들 ${ds.saints.length}, 개략도 ${list(ds.schematics).length}`);
  out.push(`- 직접 인용 ${quotes.length}건 (아래 "직접 인용" 참조)`, '', '### 확실성이 "추정" 또는 "미상"인 장소', '');
  out.push(...(flagged.length ? flagged.map(p => `- [ ] ${p.nameKo} (\`${p.id}\`) — ${CERT_LABEL[p.certainty]}${p.certaintyNote ? `: ${p.certaintyNote}` : ''}`) : ['- 없음']));
  const flaggedJ = ds.journeys.filter(j => j.certainty !== 'known');
  out.push('', '### 확실성이 "추정" 또는 "미상"인 여정', '', ...(flaggedJ.length ? flaggedJ.map(j => `- [ ] ${j.title} (\`${j.id}\`) — ${CERT_LABEL[j.certainty] || j.certainty}`) : ['- 없음']), '');

  const used = new Set();
  for (const c of collections) {
    const evs = ds.events.filter(e => e.collection === c.id);
    const js = ds.journeys.filter(j => j.collection === c.id);
    const hs = ds.hymns.filter(h => hymnEra(h) === c.id);
    const ss = c.id === 'history' ? ds.saints : [];
    out.push(`## ${c.nameKo} (${c.id})`, '');
    if (!evs.length && !js.length && !hs.length && !ss.length) { out.push('_v1에 데이터 없음_', ''); continue; }
    if (js.length) out.push('### 여정', '', ...js.flatMap(j => [fmtJourney(j, byId, eventById), '']));
    if (evs.length) out.push('### 사건', '', ...evs.map(e => fmtEvent(e, byId)), '');
    evs.forEach(e => used.add(e.placeId));
    js.forEach(j => list(j.stops).forEach(s => used.add(s.placeId)));
    if (hs.length) out.push('### 찬송가', '', ...hs.flatMap(h => [fmtHymn(h, byId), '']));
    if (ss.length) out.push('### 성도들', '', ...ss.flatMap(s => [fmtSaints(s, byId), '']));
  }
  const sch = list(ds.schematics);
  if (sch.length) out.push('## 개략도 (위치 미상 장소의 본문 기반 관계)', '', ...sch.flatMap(s => [fmtSchematic(s, byId), '']));

  out.push('## 장소', '');
  const regions = new Map();
  for (const p of ds.places) { const r = p._region || '기타'; (regions.get(r) || regions.set(r, []).get(r)).push(p); }
  for (const [r, ps] of regions) out.push(`### ${r}`, '', ...ps.flatMap(p => [fmtPlace(p), '']));

  out.push('## 직접 인용 (원문 대조용)', '');
  out.push(...(quotes.length ? quotes.map((x, i) => `${i + 1}. ${x.text}\n   - 위치: ${x.where}`) : ['- 없음']), '');
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}
