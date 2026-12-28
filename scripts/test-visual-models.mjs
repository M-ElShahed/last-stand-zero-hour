import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const modelLoaderSrc = await readFile(new URL('../src/game/modelLoader.ts', import.meta.url), 'utf8');
const characterMeshSrc = await readFile(new URL('../src/game/characterMesh.ts', import.meta.url), 'utf8');
const environmentSrc = await readFile(new URL('../src/game/environment.ts', import.meta.url), 'utf8');
const engineSrc = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
const squadSrc = await readFile(new URL('../src/game/engine/SquadFormation.ts', import.meta.url), 'utf8');
const mapSrc = await readFile(new URL('../src/shared/map/WorldMap.tsx', import.meta.url), 'utf8');
const uiSrc = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');

test('all Nour, Zombie variant, and staged prop GLBs exist on disk with valid glTF binary headers', async () => {
  const glbUrls = new Set(
    [...modelLoaderSrc.matchAll(/['"](\/(?:assets|models)\/[^'"]+\.glb)['"]/g)].map((m) => m[1])
  );
  assert.ok(glbUrls.has('/assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Characters_Lis.glb'));
  assert.ok(glbUrls.has('/models/zombie_basic.glb'));
  assert.ok(glbUrls.has('/models/zombie_runner.glb'));
  assert.ok(glbUrls.has('/models/zombie_bloater.glb'));
  assert.ok(glbUrls.has('/assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Zombie_Arm.glb'));
  assert.ok(!/nour:\s*\{[^}]*hero_sara\.glb/.test(modelLoaderSrc), 'Nour must not reuse hero_sara.glb');

  for (const rel of glbUrls) {
    const fileUrl = new URL(`../public${rel}`, import.meta.url);
    const info = await stat(fileUrl);
    assert.ok(info.size > 1024, `${rel} must be non-empty`);
    const buf = await readFile(fileUrl);
    assert.equal(buf.subarray(0, 4).toString('utf8'), 'glTF', `${rel} must be valid GLB`);
  }
});

test('Nour hero styling, zombie archetype models, 5-hero squad, active boss, and interactive WorldMap are wired', () => {
  assert.ok(characterMeshSrc.includes("hero.id === 'nour'"), 'Nour must have dedicated shader & gear');
  assert.ok(characterMeshSrc.includes('idle_gun') && characterMeshSrc.includes('upperarm.r'), 'Hero rig must support Quaternius gun clips and IK');
  assert.ok(characterMeshSrc.includes('modelStore.cloneZombie(type)'), 'Zombies must load distinct archetype GLBs');
  assert.ok(characterMeshSrc.includes('setEffectiveTimeScale'), 'Hero run stride must adapt to strafe speed');

  for (const archetype of ['runner', 'spitter', 'bloater', 'charger', 'shielder', 'brute', 'boss']) {
    assert.ok(
      characterMeshSrc.includes(`type === '${archetype}'`),
      `Zombie archetype '${archetype}' must have visual differentiation`
    );
  }

  assert.ok(engineSrc.includes('this.squadRigs.length >= 4'), 'Squad cap must allow 4 squadmates (5 total)');
  const formationBlock = squadSrc.match(/SQUAD_FORMATION\s*=\s*\[([\s\S]*?)\]/)?.[1] || '';
  assert.equal((formationBlock.match(/\{\s*x:/g) || []).length, 4, 'SQUAD_FORMATION must hold 4 staggered slots');
  assert.ok(engineSrc.includes('bossThrowTimer') && engineSrc.includes('bossSlamTimer'), 'Boss must stay active with slams and throws');
  assert.ok(mapSrc.includes('r={20}') && mapSrc.includes('focusedCities'), 'WorldMap must provide mobile hitboxes and city pills');
  assert.ok(uiSrc.includes('mapPreviewCityId'), 'LastStandGame WorldMap must allow inspecting any tapped city');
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
