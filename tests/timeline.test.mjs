// The person card's link to 「복음의 역사 개요」 (js/core/timeline.js), the timeline of the same people.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TIMELINE_ID, timelineUrl } from '../js/core/timeline.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const people = new Set(JSON.parse(readFileSync(`${root}data/people.json`, 'utf8')).map(p => p.id));

test('every person linked to the timeline is one of the atlas', () => {
  assert.deepEqual(Object.keys(TIMELINE_ID).filter(id => !people.has(id)), []);
});

test('timelineUrl: the person there, under the id used there; null for one it does not have', () => {
  assert.equal(timelineUrl('paul'), 'https://trustspirit.github.io/gospel-history/#person=paul');
  assert.equal(timelineUrl('sarah'), 'https://trustspirit.github.io/gospel-history/#person=abraham'); // one station for both
  assert.equal(timelineUrl('emma-smith'), null);
  assert.equal(timelineUrl('constructor'), null);
});

test('namesakes lead to the right station', () => {
  assert.equal(TIMELINE_ID['jacob-israel'], 'jacob');
  assert.equal(TIMELINE_ID['jacob-son-of-lehi'], 'jacob-bom');
  assert.equal(TIMELINE_ID['nephi-son-of-lehi'], 'nephi');
  assert.equal(TIMELINE_ID['nephi-son-of-helaman'], 'nephi-helaman');
  assert.equal(TIMELINE_ID['nephi-son-of-nephi'], 'nephi-3');
  assert.equal(TIMELINE_ID['moroni-son-of-mormon'], 'moroni');
  assert.equal(TIMELINE_ID['captain-moroni'], 'captain-moroni');
  assert.equal(TIMELINE_ID['john-son-of-zebedee'], 'john-revelator'); // his own, not the one he shares with Peter and James
});

// The timeline is another repository (gospel-history): checked when it is cloned beside this one, or at TIMELINE_DIR.
const dir = [process.env.TIMELINE_DIR, `${root}../gospel-history`, `${root}../prophets-timeline`].find(d => d && existsSync(`${d}/data/atlas.js`));
test('both sites link the same people to each other', { skip: !dir && 'gospel-history is not cloned beside this repository' }, async () => {
  const { ATLAS } = await import(pathToFileURL(`${dir}/data/atlas.js`).href);
  const back = new Map(); // person here → the stations that link to them
  for (const [station, links] of Object.entries(ATLAS)) for (const [id] of links) back.set(id, [...(back.get(id) || []), station]);
  assert.deepEqual([...back.keys()].sort(), Object.keys(TIMELINE_ID).sort());
  for (const [id, station] of Object.entries(TIMELINE_ID)) assert.ok(back.get(id).includes(station), `${id} → ${station}`);
});

test('main.js hands on the links to that same site when framed', () => {
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  const [, sister] = main.match(/handLinksToHost\(window, '([^']+)'\)/);
  assert.equal(timelineUrl('paul'), `${sister}#person=paul`);
});
