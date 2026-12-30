import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

/**
 * A test that exists but is not in `test:all` is a test CI never runs, and a green
 * gate then means less than it looks. This check has no TypeScript dependency on
 * purpose: it is the cheapest possible guard against that class of mistake.
 */
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const scripts = pkg.scripts ?? {};
const suite = scripts['test:all'] ?? '';

const testScripts = Object.keys(scripts).filter((name) => /^test:/.test(name) && name !== 'test:all');

test('every test script is wired into test:all', () => {
  const missing = testScripts.filter((name) => !suite.includes(`npm run ${name}`));
  assert.deepEqual(missing, [], `not in test:all: ${missing.join(', ')}`);
});

test('every wired test script points at a file that exists', async () => {
  for (const name of testScripts) {
    const match = /node --test (\S+)/.exec(scripts[name]);
    if (!match) continue;
    const path = new URL(`../${match[1]}`, import.meta.url);
    await readFile(path).catch(() => {
      assert.fail(`${name} points at ${match[1]}, which does not exist`);
    });
  }
});

/**
 * The other direction, which is the one that bit: a test file on disk that no script points at.
 *
 * `test:boss-hp` was written, reviewed and left out of `package.json`, so `test:all` never ran it
 * and CI stayed green while the regression it was written to catch came back. Checking only the
 * scripts against `test:all` cannot see a file that has no script at all.
 */
test('every test file on disk is wired into a script that test:all runs', async () => {
  const dir = new URL('../scripts/', import.meta.url);
  const files = (await readdir(dir)).filter((name) => /^test-.*\.mjs$/.test(name));
  // Only `test:` scripts count as wiring. A file run from some other kind of script is still a file
  // `test:all` never runs, which is the failure this check exists for.
  const wiredPaths = new Set();
  for (const [name, command] of Object.entries(scripts)) {
    if (!/^test:/.test(name) || name === 'test:all') continue;
    for (const match of command.matchAll(/node --test (\S+)/g)) wiredPaths.add(match[1]);
  }
  const missing = files
    .map((name) => `scripts/${name}`)
    .filter((path) => !wiredPaths.has(path));
  assert.deepEqual(missing, [], `test files no script runs: ${missing.join(', ')}`);
});
