// node scripts/build-site.mjs (npm run build) → _site/: what is deployed (.github/workflows/deploy.yml), made smaller and
// in fewer files: the modules bundled (what loads on first use still does), the stylesheets as one, the JSON without its
// indentation, and a service worker with this list. The repository itself needs no build: open it with any local server.
// `SMOKE_ROOT=_site npm run smoke`, as the deploy does, opens the result.
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';
import { pageUrls, precacheList, precacheVersion, precacheRevisions } from './lib/precache.mjs';
import { siteHtml, withPrecache } from './lib/site-html.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '_site');
const read = (f) => readFileSync(join(root, f), 'utf8');
const write = (f, text) => { mkdirSync(dirname(join(out, f)), { recursive: true }); writeFileSync(join(out, f), text); };
const filesIn = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? filesIn(join(dir, e.name)) : [join(dir, e.name)]));
const target = 'es2022';

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const f of ['data', 'fonts', 'icons', 'screenshots', 'vendor/maplibre-gl/maplibre-gl.js', 'vendor/maplibre-gl/LICENSE.txt', 'manifest.webmanifest', 'og.png']) cpSync(join(root, f), join(out, f), { recursive: true });
for (const f of filesIn(join(out, 'data')).filter(x => x.endsWith('.json'))) writeFileSync(f, JSON.stringify(JSON.parse(readFileSync(f, 'utf8'))));

// the app: js/main.js and its chunks, each named by its content; those only a dynamic import reaches come when needed
const js = await build({
  entryPoints: [join(root, 'js/main.js')], bundle: true, splitting: true, format: 'esm', minify: true, target, charset: 'utf8',
  outdir: join(out, 'js'), chunkNames: '[name]-[hash]', sourcemap: true, metafile: true, absWorkingDir: root, logLevel: 'warning',
});
const outputs = Object.fromEntries(Object.entries(js.metafile.outputs).map(([f, o]) => [posix.normalize(relative('_site', f)), o]));
/** The chunks `f` needs at once, whatever they need in turn. */
const needs = (f, seen = new Set()) => {
  for (const i of outputs[f].imports) {
    const g = posix.normalize(relative('_site', i.path));
    if (i.kind === 'import-statement' && !seen.has(g)) { seen.add(g); needs(g, seen); }
  }
  return [...seen];
};
write('js/pwa.js', (await transform(read('js/pwa.js'), { minify: true, target, charset: 'utf8' })).code);

const html = read('index.html');
const sheets = pageUrls(html).filter(u => u.endsWith('.css'));
// (their url()s are relative to css/, where the one file is; the library's are all inline)
write('css/site.css', (await transform(sheets.map(read).join('\n'), { loader: 'css', minify: true, target: ['safari16', 'chrome110', 'firefox115'], charset: 'utf8' })).code);
write('index.html', siteHtml(html, { css: 'css/site.css', chunks: needs('js/main.js') }));

const modules = Object.keys(outputs).filter(f => f.endsWith('.js'));
const list = precacheList(out, { modules });
const version = precacheVersion(out, list);
write('sw.js', withPrecache(read('sw.js'), { version, revisions: precacheRevisions(out, list.local), remote: list.remote }));
const size = (fs) => Math.round(fs.reduce((n, f) => n + statSync(join(out, f)).size, 0) / 1024);
console.log(`_site: version ${version}, ${modules.length} modules ${size(modules)} KB, css ${size(['css/site.css'])} KB, ${list.local.length} files precached`);
