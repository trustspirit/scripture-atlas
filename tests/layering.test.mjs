// Module boundaries. The layers import one way — core (pure rules) ← map (MapLibre drawing) ← ui (DOM views)
// ← main.js — and the store is written only through its own dispatcher.
//
// Imports are read by V8's own module parser (vm.SourceTextModule in a child process, so any spelling —
// `import{x}from"…"`, multi-line, `export * from` — counts), plus a tokenizer for dynamic `import(…)`, which
// V8 resolves only when it runs. The store needs no source scan: createStore hands out no writer at all and
// freezes the state (tests/actions.test.mjs); here we pin who may build a store and reach the actions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOBILE_MQ } from '../js/core/sheet.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const JS = join(root, 'js');

function filesIn(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? filesIn(p) : n.endsWith('.js') ? [p] : [];
  });
}
const rel = (p) => relative(root, p).split('\\').join('/');
const sources = filesIn(JS).map(p => ({ path: rel(p), text: readFileSync(p, 'utf8') }));

/** Static import / export-from specifiers of each source, as V8 parses them: { [i]: string[] }. */
function staticSpecifiers(texts) {
  const child = `
    const vm = require('node:vm');
    const texts = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
    process.stdout.write(JSON.stringify(texts.map(t => new vm.SourceTextModule(t).dependencySpecifiers)));`;
  const out = execFileSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '-e', child],
    { input: JSON.stringify(texts), maxBuffer: 1 << 26 });
  return JSON.parse(out);
}

/**
 * The source as tokens of interest: `code` with comments removed and every string / template / regex
 * literal blanked (so identifiers in text never count), and `strings`, each literal's text at its offset.
 */
export function tokenize(src) {
  let code = '';
  const strings = [];
  let i = 0;
  let prev = ''; // last significant character, to tell a regex literal from a division
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; code += ' '; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1; let text = '';
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') { text += src[j + 1]; j += 2; continue; }
        if (c === '`' && src[j] === '$' && src[j + 1] === '{') { // template expression: skip to its close
          let depth = 1; j += 2;
          while (j < n && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
          text += '${}'; continue;
        }
        text += src[j]; j++;
      }
      strings.push({ at: code.length, text, quote: c });
      code += c + c; i = j + 1; prev = c; continue;
    }
    if (c === '/' && (prev === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prev))) { // a regex literal
      let j = i + 1; let cls = false;
      while (j < n && (cls || src[j] !== '/')) { if (src[j] === '\\') j++; else if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; j++; }
      j++; while (j < n && /[a-z]/i.test(src[j])) j++;
      code += '/./'; i = j; prev = '/'; continue;
    }
    code += c;
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return { code, strings };
}

/** Dynamic `import(…)` calls: their literal specifiers, and any that are not a plain literal. */
export function dynamicImports(src) {
  const { code, strings } = tokenize(src);
  const specs = [];
  const opaque = [];
  for (const m of code.matchAll(/(?<![\w$.])import\s*\(\s*/g)) {
    const at = m.index + m[0].length;
    const lit = strings.find(s => s.at === at && s.quote !== '`');
    if (lit && /^\s*\)/.test(code.slice(at + 2))) specs.push(lit.text); else opaque.push(code.slice(m.index, m.index + 40));
  }
  return { specs, opaque };
}

const statics = staticSpecifiers(sources.map(s => s.text));
for (const [k, s] of sources.entries()) {
  const dyn = dynamicImports(s.text);
  s.opaque = dyn.opaque;
  s.imports = [...statics[k], ...dyn.specs].map(spec => spec.startsWith('.') ? rel(resolve(root, dirname(s.path), spec)) : spec);
  s.code = tokenize(s.text).code;
}
const src = (path) => sources.find(s => s.path === path);
const edges = (pred) => sources.filter(s => pred(s.path)).flatMap(s => s.imports.map(to => ({ from: s.path, to })));
const show = (list) => list.map(e => `${e.from} → ${e.to}`);

test('the import reader sees every spelling (self-check)', () => {
  const t = 'import{a}from"./a.js";import * as b from \'./b.js\'\nexport * from "./c.js"; export { d }\n  from "./d.js";\nimport "./e.js";';
  assert.deepEqual(staticSpecifiers([t])[0], ['./a.js', './b.js', './c.js', './d.js', './e.js']);
  assert.deepEqual(dynamicImports('const x = await import("./f.js"); import(\'./g.js\'); // import("./h.js")\nconst s = "import(\'./i.js\')";').specs, ['./f.js', './g.js']);
  assert.deepEqual(dynamicImports('import(name)').opaque.length, 1);
  assert.ok(src('js/main.js').imports.includes('js/core/sheet.js') || src('js/main.js').imports.includes('js/env.js'));
  assert.ok(src('js/main.js').imports.includes('js/ui/state.js'));
});

test('every dynamic import names its module literally (so the rules below can read it)', () => {
  assert.deepEqual(sources.filter(s => s.opaque.length).map(s => `${s.path}: ${s.opaque.join(' | ')}`), []);
});

test('core imports only core', () => {
  assert.deepEqual(show(edges(p => p.startsWith('js/core/')).filter(e => !e.to.startsWith('js/core/'))), []);
});

test('env.js takes only the breakpoint from core/sheet.js', () => {
  assert.deepEqual(src('js/env.js').imports, ['js/core/sheet.js']);
});

test('the map imports only core, env and the map', () => {
  const ok = (to) => to.startsWith('js/core/') || to.startsWith('js/map/') || to === 'js/env.js';
  assert.deepEqual(show(edges(p => p.startsWith('js/map/')).filter(e => !ok(e.to))), []);
});

test('the ui and main.js reach the map only through js/map/facade.js', () => {
  const bad = edges(p => p.startsWith('js/ui/') || p === 'js/main.js').filter(e => e.to.startsWith('js/map/') && e.to !== 'js/map/facade.js');
  assert.deepEqual(show(bad), []);
});

test('the ui never imports main.js; nothing does', () => {
  assert.deepEqual(show(edges(() => true).filter(e => e.to === 'js/main.js')), []);
});

test('only the store reaches the actions module; only main.js builds the store', () => {
  // the dispatcher is bound once, inside createStore; views get `store.act` and a read-only view
  assert.deepEqual(show(edges(p => p !== 'js/ui/state.js').filter(e => e.to === 'js/core/actions.js')), []);
  assert.deepEqual(show(edges(p => p !== 'js/main.js').filter(e => e.to === 'js/ui/state.js')), []);
  // and no module names the binder or a writer (identifiers in code; comments and strings do not count)
  const named = sources.filter(s => !['js/core/actions.js', 'js/ui/state.js'].includes(s.path) && /\bbindActions\b/.test(s.code));
  assert.deepEqual(named.map(s => s.path), []);
});

test('the facade only re-exports the map modules', () => {
  const code = src('js/map/facade.js').code.replace(/\s+/g, ' ').trim();
  const stmts = code.split(';').map(x => x.trim()).filter(Boolean);
  assert.ok(stmts.every(x => /^export \{[\w\s,]+\} from ''$/.test(x)), stmts.join('\n'));
  assert.ok(src('js/map/facade.js').imports.every(p => /^js\/map\/[a-z]+\.js$/.test(p)));
});

test('every name the facade offers resolves to a function (the map modules load without a browser)', async () => {
  const facade = await import('../js/map/facade.js');
  const names = Object.keys(facade);
  assert.ok(names.length >= 15);
  for (const n of names) assert.equal(typeof facade[n], 'function', n);
});

test('the environment (phone layout, reduced motion, pointer) is queried only in js/env.js', () => {
  // js/pwa.js is a classic script outside the module graph: it asks the same phone query, copied
  const asks = sources.filter(s => /\bmatchMedia\b/.test(s.code) || s.text.includes("['matchMedia']") || s.text.includes('["matchMedia"]'));
  assert.deepEqual(asks.map(s => s.path).sort(), ['js/env.js', 'js/pwa.js']);
  assert.match(src('js/pwa.js').text, new RegExp(`const PHONE_MQ = '${MOBILE_MQ.replace(/[()]/g, '\\$&')}';`));
  assert.ok(!/\binnerWidth\s*[<>]=?\s*\d/.test(sources.map(s => s.code).join('\n')), 'a width breakpoint outside env');
});

test('the schematic parts read the shared view state S and never write it', () => {
  const parts = sources.filter(s => s.path === 'js/ui/schematic.js' || s.path.startsWith('js/ui/schematic/'));
  const writes = parts.flatMap(s => [...s.code.matchAll(/(?<![\w$.])S(?:\.[\w$]+|\[[^\]]*\])+\s*(?:[-+*/%&|^]|\*\*|<<|>>>?|&&|\|\||\?\?)?=(?!=)|(?:\+\+|--)\s*S\.|(?<![\w$.])S\.[\w$.]+\s*(?:\+\+|--)/g)].map(m => `${s.path}: ${m[0]}`));
  assert.deepEqual(writes, []);
  // and S is made frozen, its live fields getters
  assert.match(src('js/ui/schematic.js').code, /const S = Object\.freeze\(\{/);
});
