import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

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
