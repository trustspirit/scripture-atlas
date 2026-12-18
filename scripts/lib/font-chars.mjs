// The characters the app can show, for the fixed subset of the text font (scripts/build-font.mjs) and the test
// that it covers them (tests/font.test.mjs): every character of the data (data/**/*.json), of the UI's own text
// (js/, index.html, the manifest, css/), the 2,350 Hangul syllables of KS X 1001 and the compatibility jamo (so
// a search typed in Korean renders as it is typed), and printable ASCII.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const filesIn = (dir, ext) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? filesIn(p, ext) : n.endsWith(ext) ? [p] : [];
});
const shown = (c) => c.codePointAt(0) >= 0x20 && c !== '\u007f';
const charsOf = (files) => {
  const out = new Set();
  for (const f of files) for (const c of readFileSync(f, 'utf8')) if (shown(c)) out.add(c);
  return out;
};

/** {data, ui}: the characters in the data files and in the UI's sources (Sets of one-character strings). */
export function appChars(root) {
  return {
    data: charsOf(filesIn(join(root, 'data'), '.json')),
    ui: charsOf([...filesIn(join(root, 'js'), '.js'), ...filesIn(join(root, 'css'), '.css'), join(root, 'index.html'), join(root, 'manifest.webmanifest')]),
  };
}

/** The 2,350 Hangul syllables of KS X 1001 (EUC-KR rows 0xB0–0xC8). */
export function ksx1001Hangul() {
  const dec = new TextDecoder('euc-kr');
  const out = [];
  for (let a = 0xb0; a <= 0xc8; a++) for (let b = 0xa1; b <= 0xfe; b++) {
    const c = dec.decode(Uint8Array.of(a, b));
    if (c.length === 1 && c >= '가' && c <= '힣') out.push(c);
  }
  return out;
}

/** Printable ASCII and the Hangul compatibility jamo (ㄱ … ㆎ, shown while a syllable is being typed). */
export const BASE_CHARS = [
  ...Array.from({ length: 0x7f - 0x20 }, (_, i) => String.fromCodePoint(0x20 + i)),
  ...Array.from({ length: 0x318f - 0x3131 }, (_, i) => String.fromCodePoint(0x3131 + i)),
];

/** Everything the subset is asked for, sorted. */
export function wantedChars(root) {
  const { data, ui } = appChars(root);
  return [...new Set([...data, ...ui, ...ksx1001Hangul(), ...BASE_CHARS])].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
}
