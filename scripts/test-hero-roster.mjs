import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { loadPlatformData } from './lib-load-ts.mjs';

async function loadTs(relPath) {
  let source = await readFile(new URL(relPath, import.meta.url), 'utf8');
  if (source.includes('../shared/data/platformData')) {
    const { url: platUrl } = await loadPlatformData();
    source = source.replace(/['"]\.\.\/shared\/data\/platformData['"]/g, JSON.stringify(platUrl));
  }
  if (source.includes('./cities')) {
    const citiesSrc = await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8');
    const citiesOut = ts.transpileModule(citiesSrc, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    const citiesUrl = `data:text/javascript;base64,${Buffer.from(citiesOut).toString('base64')}`;
    source = source.replace(/['"]\.\/cities['"]/g, JSON.stringify(citiesUrl));
  }
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
}

const dataMod = await loadTs('../src/game/data.ts');
const ultMod = await loadTs('../src/game/ultimates.ts');
const engineSource = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
const characterMeshSource = await readFile(new URL('../src/game/characterMesh.ts', import.meta.url), 'utf8');
const lastStandUiSource = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');

test('hero roster contains 5 unique campaign-reachable heroes including Nour', () => {
  const heroes = dataMod.HEROES;
  assert.equal(heroes.length, 5);
  const ids = new Set(heroes.map((h) => h.id));
  assert.equal(ids.size, 5, 'all 5 hero ids must be unique');
  assert.equal(ids.has('nour'), true, 'fifth hero nour must be in HEROES');
  const freeHeroes = heroes.filter((h) => h.unlockCost === 0);
  assert.equal(freeHeroes.length, 1, 'exactly one hero is free (starter)');
  for (const h of heroes) {
    assert.ok(h.unlockStage >= 1 && h.unlockStage <= 15, `${h.id} must unlock within 15-stage campaign`);
  }
  const nour = heroes.find((h) => h.id === 'nour');
  assert.equal(nour.unlockStage, 11);
  assert.equal(nour.unlockCost, 3800);
});

test('all 5 hero ultimates resolve to distinct branches with varied durations and HUD wiring', () => {
  const kinds = new Set();
  const durations = new Set();
  for (const h of dataMod.HEROES) {
    const spec = ultMod.getHeroUltimateSpec(h.id);
    kinds.add(spec.kind);
    durations.add(spec.durationSec);
    assert.ok(spec.durationSec > 0, `${h.id} ultimate duration must be > 0`);
    assert.ok(engineSource.includes(`id === '${h.id}'`), `GameEngine.triggerUltimate must branch for ${h.id}`);
  }
  assert.equal(kinds.size, 5, 'every hero resolves to a distinct ultimate branch');
  assert.ok(durations.size >= 3, 'ultimateActiveSec must differ across at least three hero presets');
});

test('squadmates clone unlocked hero models rather than hardcoding Marcus clones', () => {
  assert.ok(characterMeshSource.includes('modelStore.cloneHero(hero.id)'), 'createHeroRig must clone the passed hero model');
  assert.ok(!characterMeshSource.includes("isSquadmate ? 'marcus' : hero.id"), 'createHeroRig must not override squadmate models with marcus');
  assert.ok(engineSource.includes('squadRigHero.set(sq, sqHero.id)'), 'startRun must prewarm pooled squad rigs per squadHeroDefs');
  assert.ok(engineSource.includes('squadRigHero.set(rig, hero.id)'), 'addSquadmate must track hero identity in squadRigHero WeakMap');
  assert.ok(lastStandUiSource.includes('squadHeroes'), 'LastStandGame must pass unlocked squadHeroes into startRun');
});

test('a stage knows its campaign chapter and its visual act separately', () => {
  // These were one field until the chapter became the whole continent: the campaign chapter is
  // always 1 in this release, while the palette and the stage grid still work in acts of five.
  const stages = dataMod.STAGES;
  assert.equal(stages.length, 15);
  for (const stage of stages) {
    assert.equal(stage.chapterId, 1, `stage ${stage.stage} must belong to chapter one`);
    assert.equal(stage.actId, Math.ceil(stage.stage / 5), `stage ${stage.stage} has the wrong act`);
  }
  // The grid groups by act: three groups, five stages each, nothing lost and nothing doubled.
  for (const act of [1, 2, 3]) {
    const inAct = stages.filter((s) => s.actId === act).map((s) => s.stage);
    assert.deepEqual(inAct, [act * 5 - 4, act * 5 - 3, act * 5 - 2, act * 5 - 1, act * 5]);
  }
  // The stage that started this: Kampala is stage 6, chapter one, act two.
  const kampala = stages.find((s) => s.stage === 6);
  assert.equal(kampala.titleEn, 'Kampala Floodway');
  assert.equal(kampala.chapterId, 1);
  assert.equal(kampala.actId, 2);
  const capeTown = stages.find((s) => s.stage === 15);
  assert.equal(capeTown.chapterId, 1);
  assert.equal(capeTown.actId, 3);
});
