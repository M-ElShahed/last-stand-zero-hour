import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/**
 * The zombie roster's assets, checked without a renderer.
 *
 * The failure this guards against is quiet: a variant key with no file behind it, or a file that
 * was never named after the model it holds, leaves the archetype wearing a body it was not meant
 * to wear and nothing throws. Every assertion here reads the source or the disk.
 */
const source = await readFile(new URL('../src/game/modelLoader.ts', import.meta.url), 'utf8');
const manifest = JSON.parse(
  await readFile(new URL('../public/models/zombie-models.json', import.meta.url), 'utf8')
);

const variantUrls = () => {
  const block = /const ZOMBIE_VARIANT_URLS[^=]*=\s*\{([\s\S]*?)\};/.exec(source);
  assert.ok(block, 'ZOMBIE_VARIANT_URLS must exist');
  const entries = {};
  for (const m of block[1].matchAll(/(\w+):\s*'([^']+)'/g)) entries[m[1]] = m[2];
  return entries;
};

test('every variant points at a file that exists', async () => {
  const urls = variantUrls();
  assert.ok(Object.keys(urls).length >= 5, `only ${Object.keys(urls).length} variants declared`);
  for (const [key, url] of Object.entries(urls)) {
    const path = fileURLToPath(new URL(`../public${url}`, import.meta.url));
    const info = await stat(path).catch(() => null);
    assert.ok(info, `variant ${key} points at ${url}, which does not exist`);
    assert.ok(info.size > 1000, `${url} is ${info.size} bytes, which is not a model`);
  }
});

test('every variant is loaded at startup, or it is an asset nobody can see', () => {
  const order = /const zombieOrder: ZombieVariantKey\[\] = \[([^\]]*)\]/.exec(source);
  assert.ok(order, 'the load order must be a literal list');
  const loaded = [...order[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  for (const key of Object.keys(variantUrls())) {
    assert.ok(loaded.includes(key), `${key} has a URL but is never loaded`);
  }
});

test('each archetype maps to a variant that exists', () => {
  const mapping = /export function zombieVariantFor[\s\S]*?switch \(type\) \{([\s\S]*?)\n  \}/.exec(source);
  assert.ok(mapping, 'zombieVariantFor must be a switch over the archetype');
  const keys = new Set(Object.keys(variantUrls()));
  for (const m of mapping[1].matchAll(/case '(\w+)':\s*\n\s*return '(\w+)';/g)) {
    assert.ok(keys.has(m[2]), `archetype ${m[1]} returns variant ${m[2]}, which has no URL`);
  }
  // The archetypes with no body of their own fall back to the walker rather than to nothing.
  assert.match(mapping[1], /default:\s*\n\s*return 'walker';/);
});

test('the walker body stays the default, so a missing variant never leaves a hole', () => {
  assert.match(source, /this\.zombies\[zombieVariantFor\(archetype\)\] \|\| this\.zombies\.walker \|\| this\.zombie/);
});

/**
 * A body with no `run` or `walk` clip does not stand still politely - the rig falls back to its
 * first clip, so it walks in an idle pose, and a body with no clips at all walks in its T-pose.
 * Review caught this before the models shipped: three of the four carry only `idle`, and the
 * runner carries nothing.
 */
test('every body can walk, borrowed clips included', async () => {
  const borrowed = /const ZOMBIE_LOCOMOTION_URLS = \[([^\]]*)\]/.exec(source);
  assert.ok(borrowed, 'the borrowed locomotion clips must be a literal list');
  const urls = [...borrowed[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(urls.length >= 2, 'an idle and a run clip are both needed');
  for (const url of urls) {
    const info = await stat(fileURLToPath(new URL(`../public${url}`, import.meta.url))).catch(() => null);
    assert.ok(info, `borrowed clip ${url} does not exist`);
  }
  // The merge is what makes them count: a body with no clips must end up with the borrowed set.
  assert.match(source, /own\.length > 0 \? \[\.\.\.own, \.\.\.borrowed\.filter/, 'the borrowed clips must be merged, not dropped');
});

test('the converted models match the manifest', async () => {
  for (const model of manifest.models) {
    const path = fileURLToPath(new URL(`../public/models/${model.file}`, import.meta.url));
    const info = await stat(path).catch(() => null);
    assert.ok(info, `${model.file} is in the manifest but not on disk`);
    const kb = info.size / 1024;
    assert.ok(
      Math.abs(kb - model.kilobytes) < 5,
      `${model.file} is ${kb.toFixed(1)} KB on disk against ${model.kilobytes} KB in the manifest`
    );
    assert.ok(kb < 450, `${model.file} is ${kb.toFixed(0)} KB, over the 450 KB budget for a body`);
  }
});
