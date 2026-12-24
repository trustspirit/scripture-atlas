import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handLinksToHost, isFramed } from '../js/host.js';

const SISTER = 'https://sister.example/site/';
const HOST = 'https://host.example';

function framed() {
  const on = {}, sent = [];
  const parent = { postMessage: (data, to) => sent.push([data, to]) };
  const win = { parent, addEventListener: (_, f) => { on.message = f; }, document: { addEventListener: (_, f) => { on.click = f; } } };
  const click = (href, more = {}) => {
    const e = { button: 0, target: { closest: () => (href ? { href } : null) }, prevented: false, preventDefault() { this.prevented = true; }, ...more };
    on.click?.(e);
    return e.prevented;
  };
  const say = (data, source = parent, origin = HOST) => on.message({ data, source, origin });
  return { win, on, sent, click, say };
}

test('whether the site stands in a frame', () => {
  const { win } = framed();
  assert.equal(isFramed(win), true);
  win.parent = win;
  assert.equal(isFramed(win), false);
});

test('a page of its own: nothing is listened to or sent', () => {
  const { win, on, sent } = framed();
  win.parent = win;
  win.postMessage = () => sent.push('self');
  handLinksToHost(win, SISTER);
  assert.deepEqual([on, sent], [{}, []]);
});

test('a frame whose page says nothing: links work as ever', () => {
  const f = framed();
  handLinksToHost(f.win, SISTER);
  assert.deepEqual(f.sent, [[{ type: 'companion:ready' }, '*']]);
  assert.equal(f.click(`${SISTER}#person=paul`), false);
  f.say({ type: 'companion:hello' }, {}); // another window
  f.say({ type: 'companion:hello' }, f.win.parent, 'null'); // a page without an origin
  f.say(null);
  f.say({ type: 'other' });
  assert.equal(f.click(`${SISTER}#person=paul`), false);
  assert.equal(f.sent.length, 1);
});

test('after its hello the page gets the links to the sister site, and only those', () => {
  const f = framed();
  handLinksToHost(f.win, SISTER);
  f.say({ type: 'companion:hello' });
  assert.equal(f.click(`${SISTER}#person=paul`), true);
  assert.deepEqual(f.sent.at(-1), [{ type: 'companion:open', url: `${SISTER}#person=paul` }, HOST]);
  const before = f.sent.length;
  for (const other of ['https://www.churchofjesuschrist.org/study', 'https://sister.example/other/', null]) assert.equal(f.click(other), false);
  for (const key of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) assert.equal(f.click(SISTER, key), false);
  assert.equal(f.sent.length, before);
});
