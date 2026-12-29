import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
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
  assert.ok(urls.length >= 1, 'at least one borrowed clip file is needed');
  let hasIdle = false;
  let hasWalk = false;
  let hasRun = false;
  for (const url of urls) {
    const path = fileURLToPath(new URL(`../public${url}`, import.meta.url));
    const info = await stat(path).catch(() => null);
    assert.ok(info, `borrowed clip ${url} does not exist`);
    for (const anim of glbJson(path).animations || []) {
      const name = (anim.name || '').toLowerCase();
      if (name.includes('idle')) hasIdle = true;
      if (name.includes('walk')) hasWalk = true;
      if (name.includes('run')) hasRun = true;
    }
  }
  assert.ok(hasIdle, 'the borrowed set needs an idle clip');
  assert.ok(hasWalk, 'the borrowed set needs a walk or run clip');
  assert.ok(hasRun, 'a runner asks for a run clip, so the borrowed set needs one');
  // The merge is what makes them count: a body with no clips must end up with the borrowed set.
  assert.match(
    source,
    /\[\.\.\.own, \.\.\.borrowed\.filter\(\(c\) => !own\.some/,
    'the borrowed clips must be merged into the body own clips, not dropped'
  );
});

/** Reads a GLB's JSON chunk without a renderer. */
const glbJson = (path) => {
  const buf = readFileSync(path);
  const chunkLength = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + chunkLength).toString('utf8'));
};

/**
 * A clip only animates a body whose bones it names. Ready Player Me names its bones `Hips` and
 * `Spine`; every zombie body here names them `mixamorig:Hips`. Borrowing an RPM clip would load
 * cleanly, find no matching bones and leave the body exactly as frozen as before - so the source
 * skeleton is checked, not assumed.
 */
test('the borrowed clips name bones the zombie bodies actually have', () => {
  const borrowed = /const ZOMBIE_LOCOMOTION_URLS = \[([^\]]*)\]/.exec(source);
  assert.ok(borrowed, 'the borrowed locomotion clips must be a literal list');
  const urls = [...borrowed[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(urls.length >= 1);

  const boneNames = (json) => new Set((json.nodes || []).map((n) => n.name).filter(Boolean));
  const bodyBones = new Set();
  for (const model of manifest.models) {
    const json = glbJson(fileURLToPath(new URL(`../public/models/${model.file}`, import.meta.url)));
    for (const name of boneNames(json)) bodyBones.add(name);
  }
  assert.ok(bodyBones.has('mixamorig:Hips'), 'the zombie bodies must use the mixamo skeleton');

  for (const url of urls) {
    const json = glbJson(fileURLToPath(new URL(`../public${url}`, import.meta.url)));
    // Only the nodes a clip actually animates matter: a clip that animates a bone the body does
    // not have moves nothing.
    const animated = new Set();
    for (const anim of json.animations || []) {
      for (const channel of anim.channels || []) {
        const name = json.nodes?.[channel.target?.node]?.name;
        if (name) animated.add(name);
      }
    }
    assert.ok(animated.size > 0, `${url} animates no nodes`);
    const missing = [...animated].filter((n) => !bodyBones.has(n));
    assert.equal(
      missing.length,
      0,
      `${url} names ${missing.length} bones the bodies do not have, starting with ${missing.slice(0, 3).join(', ')}`
    );
    assert.ok((json.animations || []).length > 0, `${url} carries no animation`);
  }
});

/**
 * The rig asks a runner or a charger for a `run` clip and falls back to the first clip when it
 * finds none - so a body whose only clip is an idle stands still while the lane moves under it.
 * The lookup now falls back to `walk` first, which is a moving failure rather than a frozen one.
 */
test('a body with no run clip walks instead of freezing on its first clip', async () => {
  const mesh = await readFile(new URL('../src/game/characterMesh.ts', import.meta.url), 'utf8');
  const lookup = /const clip =\s*\n\s*animations\.find\([\s\S]{0,400}?animations\[0\];/.exec(mesh);
  assert.ok(lookup, 'the clip lookup must still be findable');
  assert.match(
    lookup[0],
    /wantRun \? animations\.find\(\(a\) => a\.name\.toLowerCase\(\)\.includes\('walk'\)\) : undefined/,
    'a runner with no run clip must fall back to walk before animations[0]'
  );
});

test('the walker keeps its own clips', () => {
  assert.match(
    source,
    /key === 'walker'\s*\n\s*\? \[\]/,
    'the walker must not be given borrowed clips'
  );
});

/**
 * A rig created before its body finished loading is procedural, and the pool hands it out for the
 * rest of the run. So the first waves keep the placeholder while later waves wear the model - the
 * same invisibility as a frozen body, and just as invisible to a test that spawns after load.
 */
test('the pool is dropped when the set of loaded bodies changes', async () => {
  const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
  assert.match(
    engine,
    /const loaded = Object\.keys\(modelStore\.zombies\)\.length;\s*\n\s*if \(loaded !== this\.knownZombieVariants\) \{[\s\S]{0,120}?this\.clearZombiePool\(\);/,
    'a change in loaded bodies must clear the pool'
  );
  assert.match(engine, /private clearZombiePool\(\): void \{/, 'the pool clear must exist');
  assert.match(
    engine,
    /private clearZombiePool\(\): void \{[\s\S]{0,400}?bucket\.length = 0;/,
    'clearing must empty the buckets, not just stop handing them out'
  );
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
