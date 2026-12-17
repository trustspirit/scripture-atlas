// Module boundaries, by reading the sources: the store is written only through js/core/actions.js, and the
// layers import one way — core (pure rules) ← map (MapLibre drawing) ← ui (DOM views) ← main.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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

/** Repo paths (js/…) a module imports, static and dynamic. */
function importsOf({ path, text }) {
  const out = [];
  const re = /(?:^|[\s;])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|(?:^|[\s;])import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of text.matchAll(re)) {
    const spec = m[1] || m[2] || m[3];
    if (spec.startsWith('.')) out.push(rel(resolve(root, dirname(path), spec)));
    else out.push(spec);
  }
  return out;
}

test('the store is written only by the dispatcher (js/core/actions.js bindActions)', () => {
  const raw = [];
  for (const s of sources) {
    if (s.path === 'js/core/actions.js') continue;
    s.text.split('\n').forEach((line, i) => { if (/\bstore\.set\s*\(/.test(line)) raw.push(`${s.path}:${i + 1}: ${line.trim()}`); });
  }
  assert.deepEqual(raw, [], `raw store.set outside the dispatcher:\n${raw.join('\n')}`);
});

test('the import scan sees the imports (self-check)', () => {
  const main = sources.find(s => s.path === 'js/main.js');
  assert.ok(importsOf(main).includes('js/core/actions.js'));
  assert.ok(importsOf(main).includes('js/ui/state.js'));
});

test('core imports only core', () => {
  const bad = [];
  for (const s of sources.filter(x => x.path.startsWith('js/core/'))) {
    for (const p of importsOf(s)) if (!p.startsWith('js/core/')) bad.push(`${s.path} → ${p}`);
  }
  assert.deepEqual(bad, []);
});

test('map imports never reach the ui', () => {
  const bad = [];
  for (const s of sources.filter(x => x.path.startsWith('js/map/'))) {
    for (const p of importsOf(s)) if (p.startsWith('js/ui/') || p === 'js/main.js') bad.push(`${s.path} → ${p}`);
  }
  assert.deepEqual(bad, []);
});

test('the environment (phone layout, reduced motion, pointer) is queried only in js/env.js', () => {
  const bad = sources.filter(s => s.path !== 'js/env.js' && /\bmatchMedia\b/.test(s.text)).map(s => s.path);
  assert.deepEqual(bad, []);
  const env = sources.find(s => s.path === 'js/env.js');
  assert.deepEqual(importsOf(env), ['js/core/sheet.js'], 'env.js takes the breakpoint from core/sheet.js (the CSS test pins it)');
});

test('the ui and main.js reach the map only through js/map/facade.js', () => {
  const bad = [];
  for (const s of sources.filter(x => x.path.startsWith('js/ui/') || x.path === 'js/main.js')) {
    for (const p of importsOf(s)) if (p.startsWith('js/map/') && p !== 'js/map/facade.js') bad.push(`${s.path} → ${p}`);
  }
  assert.deepEqual(bad, []);
});

test('the facade only re-exports the map modules', () => {
  const f = sources.find(s => s.path === 'js/map/facade.js');
  const code = f.text.split('\n').filter(l => l.trim() && !l.trim().startsWith('//'));
  assert.ok(code.every(l => /^export \{[^}]+\} from '\.\/[a-z]+\.js';$/.test(l)), code.join('\n'));
});

test('every name the facade offers resolves to a function (the map modules load without a browser)', async () => {
  const facade = await import('../js/map/facade.js');
  const names = Object.keys(facade);
  assert.ok(names.length >= 15);
  for (const n of names) assert.equal(typeof facade[n], 'function', n);
});

test('nothing imports main.js', () => {
  const bad = sources.filter(s => importsOf(s).includes('js/main.js')).map(s => s.path);
  assert.deepEqual(bad, []);
});
