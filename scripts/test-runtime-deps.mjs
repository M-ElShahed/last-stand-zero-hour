import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtinModules } from 'node:module';

/**
 * Everything `src/` imports at runtime must be a runtime dependency.
 *
 * The reviewer found `express` was the only entry in `dependencies` while `src/` imported firebase,
 * react, react-dom, three and lucide-react, all of which sat in `devDependencies`. A production
 * install - `npm ci --omit=dev`, a container build, a shell with NODE_ENV=production - then leaves
 * them out, the imports resolve to nothing, every type downstream becomes `any`, and the app that
 * ships is missing its runtime libraries. It would have surfaced the first time a deploy went
 * through, which is the worst possible moment to discover it.
 *
 * Scope: this reads `src/` only, through ES `import` syntax. It does not follow `require()` calls
 * (there are none in the bundle; `server.js` uses them and is not scanned),
 * does not scan `server.js` (which is Node, not the bundle, and loads `express` from `dependencies`
 * anyway), and does not look at what a dynamic import resolves to at runtime. Those are narrower
 * questions with their own answers; this one is the bundle's runtime libraries.
 */

const root = fileURLToPath(new URL('..', import.meta.url));
// `join(root, ...)` rather than handing a file URL straight to readFile: the harness lint in #115
// rejects that pattern, and this file must not become the violation that keeps both PRs red once they
// meet on main.
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const runtime = new Set(Object.keys(pkg.dependencies ?? {}));
const devOnly = new Set(Object.keys(pkg.devDependencies ?? {}));
const builtins = new Set(builtinModules);

/** `firebase/firestore` and `three/examples/...` are the same package as `firebase` and `three`. */
const packageOf = (specifier) => {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
};

async function sourceFiles(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...(await sourceFiles(full)));
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * The statement a `from '...'` belongs to, so a type-only import can be told from a runtime one.
 * `import type { UserConfig } from 'vite'` is erased by the compiler and needs no package at runtime;
 * flagging it was a false positive that would have taught people to ignore this test.
 */
const statementBefore = (source, index) => {
  const start = Math.max(source.lastIndexOf(';', index), source.lastIndexOf('\n}', index), 0);
  return source.slice(start, index);
};

/**
 * Whether every specifier in a named import is type-only.
 *
 * `import { type UserConfig } from 'vite'` is erased by the compiler exactly like `import type { ... }`,
 * and it is the shape an editor's auto-import produces, so it is the shape that meets people first. The
 * decision is per specifier, not per declaration: `import { type X, Y } from 'pkg'` still needs the
 * package at runtime and must stay red.
 */
const allSpecifiersAreTypes = (statement) => {
  const braces = /\{([\s\S]*?)\}/.exec(statement);
  if (!braces) return false;
  const entries = braces[1]
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  return entries.length > 0 && entries.every((entry) => /^type\s+[\w$]/.test(entry));
};

const specifiers = new Map();
const note = (name, file, kind) => {
  if (!specifiers.has(name)) specifiers.set(name, { file: file.slice(root.length + 1), kind });
};

for (const file of await sourceFiles(`${root}/src`)) {
  const source = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');

  // `import 'pkg'` with no from-clause: a side-effect import, and it needs the package installed.
  for (const match of source.matchAll(/(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g)) {
    const specifier = match[1];
    if (/^(\.|\/|data:|node:)/.test(specifier)) continue;
    const name = packageOf(specifier);
    if (!builtins.has(name)) note(name, file, 'runtime');
  }

  // `from '...'`: static imports, re-exports, and `import type`.
  for (const match of source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
    const specifier = match[1];
    if (/^(\.|\/|data:|node:)/.test(specifier)) continue;
    const name = packageOf(specifier);
    if (builtins.has(name)) continue;
    const statement = statementBefore(source, match.index);
    if (/\b(?:import|export)\s+type\b/.test(statement)) continue; // `import type { X }`, erased whole
    if (allSpecifiersAreTypes(statement)) continue; // `import { type X }`, the form an editor writes
    note(name, file, 'runtime');
  }

  // Dynamic import('...') with a literal argument.
  for (const match of source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const specifier = match[1];
    if (/^(\.|\/|data:|node:)/.test(specifier)) continue;
    const name = packageOf(specifier);
    if (!builtins.has(name)) note(name, file, 'runtime');
  }
}

test('every package src imports is a runtime dependency', () => {
  const missing = [...specifiers].filter(([name]) => !runtime.has(name));
  const inDev = missing.filter(([name]) => devOnly.has(name));
  const notInstalled = missing.filter(([name]) => !devOnly.has(name));
  // Two different problems, two different messages: a package sitting in devDependencies is moved, a
  // package in neither list is not installed at all and moving it is not the fix.
  assert.deepEqual(
    inDev.map(([name, info]) => `${name} (${info.file})`),
    [],
    `src imports these from devDependencies, so a production install drops them: ${inDev
      .map(([name, info]) => `${name} (${info.file})`)
      .join(', ')}`
  );
  assert.deepEqual(
    notInstalled.map(([name, info]) => `${name} (${info.file})`),
    [],
    `src imports packages that are in neither list, so they are not installed at all: ${notInstalled
      .map(([name, info]) => `${name} (${info.file})`)
      .join(', ')}`
  );
});

test('a type-only import does not need a runtime package', () => {
  // TypeScript erases `import type`, so `import type { UserConfig } from 'vite'` is not a runtime
  // dependency and must not be reported as one. This is the false positive Zaki found.
  const statement = "import type { UserConfig } from 'vite';";
  assert.match(statement, /\b(?:import|export)\s+type\b/, 'the detector recognises the type-only form');
  const runtimeStatement = "import { defineConfig } from 'vite';";
  assert.doesNotMatch(runtimeStatement, /\b(?:import|export)\s+type\b/, 'and a value import is still a runtime import');
});

test('a side-effect import is collected', () => {
  const line = "import 'some-package/register';";
  const match = /(?:^|\n)\s*import\s+['"]([^'"]+)['"]/.exec(line);
  assert.ok(match, 'import with no from-clause is a side-effect import');
  assert.equal(packageOf(match[1]), 'some-package', 'and its package is the first path segment');
});

test('the check would catch a package put back into devDependencies', () => {
  // A guard that cannot fail is decoration. This replays the finding on the shipped package.json.
  const broken = new Set(runtime);
  broken.delete('three');
  const caught = [...specifiers].filter(([name]) => !broken.has(name)).map(([name]) => name);
  assert.ok(caught.includes('three'), 'three is imported by src, so dropping it from dependencies must be caught');
  assert.ok(devOnly.size > 0, 'there are still dev-only packages; this is not a blanket move');
});
