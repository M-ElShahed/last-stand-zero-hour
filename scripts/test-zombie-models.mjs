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

const KINDS = ['walker', 'runner', 'charger', 'spitter', 'bloater', 'shielder', 'brute', 'boss'];
const table = /const ZOMBIE_BODY_URLS[^=]*=\s*\{([\s\S]*?)\};/.exec(source)?.[1] ?? '';
const walkers = /const WALKER_BODY_URLS = \[([\s\S]*?)\];/.exec(source)?.[1] ?? '';
const urlOf = Object.fromEntries([...table.matchAll(/(\w+):\s*'([^']+)'/g)].map((m) => [m[1], m[2]]));
const walkerUrls = [...walkers.matchAll(/'([^']+)'/g)].map((m) => m[1]);
const fileOf = (url) => fileURLToPath(new URL(`../public${url}`, import.meta.url));

/** Reads a GLB's JSON chunk without a renderer. */
const glbJson = (path) => {
  const buf = readFileSync(path);
  return JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
};

test('every kind has a body, and a wave of walkers is not one man repeated', () => {
  for (const kind of KINDS.slice(1)) assert.ok(urlOf[kind], `${kind} has no body`);
  assert.ok(walkerUrls.length >= 4);
});

test('every body is loaded, or it is an asset nobody can see', () => {
  const steps = /const steps: Array<[\s\S]*?\n    \];/.exec(source)?.[0] ?? '';
  for (const kind of KINDS) assert.ok(steps.includes(`'${kind}'`), `${kind} is never loaded`);
  for (const i of [0, 1]) assert.ok(steps.includes(`WALKER_BODY_URLS[${i}]`));
  assert.ok(steps.includes('WALKER_BODY_URLS.slice(2)'));
});

test('a kind that has not been built yet borrows a walker, so nothing leaves a hole', () => {
  assert.match(source, /this\.zombies\[archetype\] \|\| this\.zombies\.walker/);
});

/** The walk is solved on the body's own joints. A body missing one would stand frozen or lose a limb. */
test('every body exists and has the joints a walk is made of', async () => {
  const limbs = ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase'];
  const needed = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...limbs.flatMap((l) => [`Left${l}`, `Right${l}`])];
  for (const url of new Set([...Object.values(urlOf), ...walkerUrls])) {
    assert.ok(await stat(fileOf(url)).catch(() => null), `${url} does not exist`);
    const json = glbJson(fileOf(url));
    const joints = new Set(json.skins.flatMap((s) => s.joints.map((j) => json.nodes[j].name.replace(/^mixamorig:/, ''))));
    for (const name of needed) assert.ok(joints.has(name), `${url} has no ${name}`);
  }
});

test('the borrowed bodies carry the licence they were shared under', async () => {
  const text = await readFile(new URL('../public/models/ROCKETBOX-LICENSE.txt', import.meta.url), 'utf8');
  assert.match(text, /MIT License[\s\S]*Copyright \(c\) 2020 Microsoft/);
  for (const url of walkerUrls) assert.ok(text.includes(url.split('/').pop()), `${url} is not credited`);
});

test('a body goes back to walking when its rig is used again after a death', async () => {
  const mesh = await readFile(new URL('../src/game/characterMesh.ts', import.meta.url), 'utf8');
  const reset = /export function resetZombieRig[\s\S]*?\n\}/.exec(mesh)[0];
  assert.match(reset, /stopAllAction\(\);\s*startWalk\(rig\.walkAction\)/);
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
    /const loaded = modelStore\.zombieLooks;\s*\n\s*if \(loaded !== this\.knownZombieVariants\) \{[\s\S]{0,120}?this\.clearZombiePool\(\);/,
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
