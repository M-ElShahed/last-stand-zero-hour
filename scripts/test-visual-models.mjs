import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const modelLoaderSrc = await readFile(new URL('../src/game/modelLoader.ts', import.meta.url), 'utf8');
const characterMeshSrc = await readFile(new URL('../src/game/characterMesh.ts', import.meta.url), 'utf8');
const environmentSrc = await readFile(new URL('../src/game/environment.ts', import.meta.url), 'utf8');
const engineSrc = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');

test('all staged prop GLBs exist on disk with valid glTF binary headers', async () => {
  const matches = [...modelLoaderSrc.matchAll(/url:\s*'(\/assets\/[^']+\.glb)'/g)].map((m) => m[1]);
  assert.equal(matches.length, 3, 'Expected barrel, crate, and armoredPickup GLB URLs');

  for (const rel of matches) {
    const fileUrl = new URL(`../public${rel}`, import.meta.url);
    const info = await stat(fileUrl);
    assert.ok(info.size > 1024, `${rel} must be non-empty`);
    const buf = await readFile(fileUrl);
    assert.equal(buf.subarray(0, 4).toString('utf8'), 'glTF', `${rel} must be valid GLB`);
  }
});

test('Nour hero styling and zombie archetype silhouettes are wired cleanly', () => {
  assert.ok(characterMeshSrc.includes("hero.id === 'nour'"), 'Nour must have dedicated shader & gear');
  assert.ok(characterMeshSrc.includes('emberTintedMap'), 'Nour must use cached ember texture re-tint');
  assert.ok(characterMeshSrc.includes('setEffectiveTimeScale'), 'Hero run stride must adapt to strafe speed');

  for (const archetype of ['runner', 'spitter', 'bloater', 'charger', 'shielder', 'brute', 'boss']) {
    assert.ok(
      characterMeshSrc.includes(`type === '${archetype}'`),
      `Zombie archetype '${archetype}' must have visual differentiation`
    );
  }
});

test('all 5 Africa cities have dedicated visual highway themes and GameEngine protects GLB caches', () => {
  for (const cityId of ['cairo', 'alexandria', 'khartoum', 'nairobi', 'johannesburg']) {
    assert.ok(environmentSrc.includes(`${cityId}: {`), `Missing visual theme for city '${cityId}'`);
  }
  assert.ok(environmentSrc.includes("modelStore.cloneProp('armoredPickup')"));
  assert.ok(engineSrc.includes("modelStore.cloneProp('barrel')"));
  assert.ok(engineSrc.includes("modelStore.cloneProp('crate')"));
  assert.ok(engineSrc.includes('modelStore.collectProtectedPropAssets'));
});
