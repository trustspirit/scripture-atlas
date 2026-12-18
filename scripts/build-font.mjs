// node scripts/build-font.mjs → fonts/atlas-sans.woff2: the app's text font, a fixed subset of Pretendard
// (variable, weights 400–800, the ones css/ uses) holding every character the app shows — the data, the UI's
// own text, the 2,350 Hangul syllables of KS X 1001 and the compatibility jamo (a search typed in Korean),
// printable ASCII (scripts/lib/font-chars.mjs). One file instead of the dynamic-subset CSS and its ~60 font
// requests (final review 2, optimization 1). Run it again whenever the data gains characters:
// tests/font.test.mjs fails until it is.
//
// Needs Python 3 with fontTools and brotli (pip install fonttools brotli), found as $PYTHON (default python3).
// The source font and its licence are fetched once, pinned by version and checked by SHA-256, into .cache/font/.
// Writes fonts/atlas-sans.woff2, fonts/OFL.txt (the licence, kept with the font) and fonts/atlas-sans.json
// (what was built from what, and the characters the source has no glyph for: those fall back to the system
// font, css/frame.css).
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wantedChars } from './lib/font-chars.mjs';
import { woff2CodePoints } from './lib/woff2-cmap.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FAMILY = 'Atlas Sans';
const WEIGHTS = [400, 800];
const SOURCE = {
  url: 'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/woff2/PretendardVariable.woff2',
  sha256: '9599f12fd42fc0bce1cd50b47a0c022e108d7aa64dd0d1bb0ed44f3282d900b4',
};
const LICENSE = {
  url: 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/LICENSE',
  sha256: 'd31ddd9f2bed32fd7e302a205cf2380ba0de6529152d239ef99cfb6f261bfc04',
};
const python = process.env.PYTHON || 'python3';

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
async function cached({ url, sha256 }) {
  const dir = join(root, '.cache', 'font');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, url.split('/').pop());
  if (!existsSync(file) || sha(readFileSync(file)) !== sha256) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  }
  const got = sha(readFileSync(file));
  if (got !== sha256) throw new Error(`${url}: SHA-256 ${got}, expected ${sha256}`);
  return file;
}

try {
  execFileSync(python, ['-c', 'import fontTools, brotli'], { stdio: 'ignore' });
} catch {
  console.error(`${python} has no fontTools/brotli: pip install fonttools brotli (in a venv), then PYTHON=<venv>/bin/python npm run font`);
  process.exit(1);
}

const src = await cached(SOURCE);
const lic = await cached(LICENSE);
const chars = wantedChars(root);
const outDir = join(root, 'fonts');
mkdirSync(outDir, { recursive: true });
const charsFile = join(root, '.cache', 'font', 'chars.txt');
writeFileSync(charsFile, chars.join(''));
const out = join(outDir, 'atlas-sans.woff2');
const missing = execFileSync(python, [join(root, 'scripts', 'lib', 'font-subset.py'), src, charsFile, out, FAMILY, String(WEIGHTS[0]), String(WEIGHTS[1])], { encoding: 'utf8' })
  .split('\n').filter(Boolean);
writeFileSync(join(outDir, 'OFL.txt'), readFileSync(lic));
const covered = woff2CodePoints(readFileSync(out));
const manifest = {
  about: `${FAMILY}: a fixed subset of Pretendard 1.3.9 (variable, weights ${WEIGHTS.join('–')}) for Scripture Atlas, built by scripts/build-font.mjs. SIL OFL 1.1 (fonts/OFL.txt); renamed because "Pretendard" is a Reserved Font Name.`,
  family: FAMILY,
  weights: WEIGHTS,
  source: SOURCE,
  characters: chars.length,
  covered: covered.size,
  // characters the app shows that Pretendard has no glyph for (Hebrew letters, a few Chinese characters, …):
  // the system font in the stack draws them
  missing: missing.join(''),
};
writeFileSync(join(outDir, 'atlas-sans.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`fonts/atlas-sans.woff2: ${(statSync(out).size / 1024).toFixed(1)} KB, ${covered.size} code points (${missing.length} of ${chars.length} not in Pretendard)`);
