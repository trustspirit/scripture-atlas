// The text font (optimization 1, final review 2): fonts/atlas-sans.woff2, a fixed subset of Pretendard made by
// scripts/build-font.mjs. Read here from the file itself (its cmap, offline): it must hold every character the
// data and the UI show that Pretendard has, and every KS X 1001 Hangul syllable. A failure here means the data
// gained a character: run `npm run font` (see scripts/build-font.mjs for what it needs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { woff2CodePoints, woff2Tables } from '../scripts/lib/woff2-cmap.mjs';
import { appChars, ksx1001Hangul, BASE_CHARS } from '../scripts/lib/font-chars.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const font = readFileSync(root + 'fonts/atlas-sans.woff2');
const manifest = JSON.parse(readFileSync(root + 'fonts/atlas-sans.json', 'utf8'));
const cmap = woff2CodePoints(font);
// what Pretendard itself has no glyph for (recorded by the build): drawn by the system font after it in the stack
const notInSource = new Set(manifest.missing);
const uncovered = (chars) => [...chars].filter(c => !cmap.has(c.codePointAt(0)) && !notInSource.has(c));
const show = (cs) => cs.map(c => `${c} U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(', ');

test('the font: every character in data/**/*.json is in its cmap (else run npm run font)', () => {
  const { data } = appChars(root);
  assert.ok(data.size > 1000);
  const miss = uncovered(data);
  assert.deepEqual(miss, [], `not in fonts/atlas-sans.woff2: ${show(miss)}`);
});

test('the font: every character of the UI (js/, css/, index.html, the manifest) is in its cmap', () => {
  const miss = uncovered(appChars(root).ui);
  assert.deepEqual(miss, [], `not in fonts/atlas-sans.woff2: ${show(miss)}`);
});

test('the font: all 2,350 KS X 1001 Hangul syllables, the jamo Pretendard has and printable ASCII (typed searches)', () => {
  const hangul = ksx1001Hangul();
  assert.equal(hangul.length, 2350);
  assert.deepEqual(hangul.filter(c => !cmap.has(c.codePointAt(0))), []);
  assert.deepEqual(uncovered(BASE_CHARS), []);
  for (const c of '가나다힣ㄱㅎㅏㅣ AZaz09.,') assert.ok(cmap.has(c.codePointAt(0)), c);
  // only what Pretendard lacks is left out: no Hangul syllable among them
  assert.ok(![...notInSource].some(c => c >= '가' && c <= '힣'));
});

test('the font: one variable file, weights 400–800 (those css/ uses), renamed under the OFL, licence alongside', () => {
  const t = woff2Tables(font);
  // fvar: the weight axis only, 400 to 800
  const fvar = t.fvar;
  const axisAt = fvar.readUInt16BE(4);
  assert.equal(fvar.readUInt16BE(8), 1, 'one axis');
  assert.equal(fvar.toString('latin1', axisAt, axisAt + 4), 'wght');
  assert.deepEqual([fvar.readInt32BE(axisAt + 4) / 65536, fvar.readInt32BE(axisAt + 12) / 65536], [400, 800]);
  const css = readFileSync(root + 'css/frame.css', 'utf8');
  assert.match(css, /@font-face \{\s*font-family: "Atlas Sans";\s*src: url\("\.\.\/fonts\/atlas-sans\.woff2"\) format\("woff2"\);\s*font-weight: 400 800;/);
  const weights = new Set();
  for (const f of ['frame', 'topbar', 'map', 'list', 'cards', 'ruler', 'player', 'metrics', 'temple', 'person', 'schematic', 'sheet', 'pwa']) {
    for (const m of readFileSync(root + `css/${f}.css`, 'utf8').matchAll(/font-weight:\s*(\d+)/g)) weights.add(Number(m[1]));
  }
  assert.ok([...weights].every(w => w >= 400 && w <= 800), [...weights].join(','));
  // the Reserved Font Name is not the modified font's name; the licence and its source are kept
  const names = nameTable(t.name);
  assert.equal(names.get(1), 'Atlas Sans');
  assert.equal(names.get(16), 'Atlas Sans');
  assert.equal(names.get(6), 'AtlasSans-Regular');
  assert.match(names.get(0), /Kil Hyung-jin/);
  assert.match(names.get(13), /SIL Open Font License/);
  assert.equal(manifest.family, 'Atlas Sans');
  assert.ok(existsSync(root + 'fonts/OFL.txt'));
  assert.match(readFileSync(root + 'fonts/OFL.txt', 'utf8'), /SIL Open Font License, Version 1\.1/);
  assert.match(manifest.source.url, /pretendard@1\.3\.9\//);
  assert.ok(font.length < 400 * 1024, `${font.length} bytes`);
  // the body's stack: the subset first, the system's Korean fonts after it
  assert.match(css, /font-family: "Atlas Sans", Pretendard, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;/);
});

/** The Windows English (platform 3, language 0x409) names of a name table, by name ID. */
function nameTable(t) {
  const count = t.readUInt16BE(2);
  const strings = t.readUInt16BE(4);
  const out = new Map();
  for (let i = 0; i < count; i++) {
    const r = 6 + i * 12;
    if (t.readUInt16BE(r) !== 3 || t.readUInt16BE(r + 4) !== 0x409) continue;
    const len = t.readUInt16BE(r + 8);
    const off = strings + t.readUInt16BE(r + 10);
    out.set(t.readUInt16BE(r + 6), Buffer.from(t.subarray(off, off + len)).swap16().toString('utf16le'));
  }
  return out;
}
