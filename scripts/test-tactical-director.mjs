import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/game/tacticalDirector.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const mod = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('tactical profile stays bounded and increases with stage pressure', () => {
  const base = { wave: 1, elapsedSec: 20, durationSec: 60, hpRatio: 1, squadCount: 1, weaponDps: 75, killsPerMinute: 12, activeEnemies: 0, hardcore: false };
  const early = mod.calculateTacticalProfile({ ...base, stage: 1 });
  const late = mod.calculateTacticalProfile({ ...base, stage: 15 });
  assert.ok(early.pressure >= 0.08 && early.pressure <= 1);
  assert.ok(late.pressure > early.pressure);
  assert.ok(late.spawnInterval < early.spawnInterval);
  assert.ok(late.maxAlive >= early.maxAlive);
});

test('strong performance nudges pressure upward while low health eases pacing', () => {
  const base = { stage: 8, wave: 4, elapsedSec: 30, durationSec: 60, hpRatio: 0.8, squadCount: 1, weaponDps: 80, killsPerMinute: 14, activeEnemies: 4, hardcore: false };
  const strong = mod.calculateTacticalProfile({ ...base, squadCount: 4, weaponDps: 300, killsPerMinute: 48 });
  const weak = mod.calculateTacticalProfile({ ...base, hpRatio: 0.2 });
  assert.ok(strong.pressure > weak.pressure);
});

test('the live spawn ladder is the one the chapter approved', () => {
  // chooseTacticalEnemy used to be tested here and was never called by the engine, so these
  // assertions were protecting a table nobody ran. They now assert the ladder that spawns.
  const first = mod.firstSpawnStages();
  assert.deepEqual(first, {
    walker: 1,
    runner: 2,
    shielder: 3,
    spitter: 3,
    charger: 4,
    bloater: 5,
    brute: 7,
  });
});

test('crowd separation stays within road bounds and moves overlapping enemies apart', () => {
  const moved = mod.separateCrowd(0, -10, [{ x: 0.1, z: -10 }], 1.1, 3.45);
  assert.ok(moved < 0);
  assert.ok(Math.abs(moved) <= 3.45);
  assert.equal(mod.separateCrowd(3.4, 0, [{ x: 3.3, z: 0 }], 1.1, 3.45) <= 3.45, true);
});

const objectiveSource = await readFile(new URL('../src/game/stageObjectives.ts', import.meta.url), 'utf8');
const objectiveJs = ts.transpileModule(objectiveSource, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const objectiveMod = await import(`data:text/javascript;base64,${Buffer.from(objectiveJs).toString('base64')}`);

test('all 15 campaign stages have a unique, valid objective definition', () => {
  for (let stage = 1; stage <= 15; stage++) {
    const objective = objectiveMod.getStageObjective(stage);
    assert.ok(objective.titleEn.length > 0);
    assert.ok(objective.titleAr.length > 0);
    assert.ok(objective.target > 0);
  }
  assert.equal(objectiveMod.getStageObjective(3).kind, 'boss');
  assert.equal(objectiveMod.getStageObjective(9).kind, 'squad');
  assert.equal(objectiveMod.getStageObjective(12).kind, 'survive');
  assert.equal(objectiveMod.getStageObjective(6).kind, 'combo');
});

test('kill, squad, survival, and combo objectives report bounded progress and completion', () => {
  const kill = objectiveMod.getStageObjective(1);
  assert.deepEqual(objectiveMod.calculateObjectiveProgress(kill, {
    kills: 5, bestSquad: 1, elapsedSec: 2, bossKilled: false, maxCombo: 0,
  }), { value: 5, target: 12, complete: false });
  assert.equal(objectiveMod.calculateObjectiveProgress(kill, {
    kills: 99, bestSquad: 1, elapsedSec: 2, bossKilled: false, maxCombo: 0,
  }).complete, true);
  const squad = objectiveMod.getStageObjective(2);
  assert.equal(objectiveMod.calculateObjectiveProgress(squad, {
    kills: 0, bestSquad: 2, elapsedSec: 0, bossKilled: false, maxCombo: 0,
  }).complete, true);
  const survive = objectiveMod.getStageObjective(12);
  assert.equal(objectiveMod.calculateObjectiveProgress(survive, {
    kills: 0, bestSquad: 1, elapsedSec: 19.9, bossKilled: false, maxCombo: 0,
  }).value, 19);
  const combo = objectiveMod.getStageObjective(6);
  assert.equal(objectiveMod.calculateObjectiveProgress(combo, {
    kills: 8, bestSquad: 1, elapsedSec: 10, bossKilled: false, maxCombo: 7,
  }).complete, false);
  assert.equal(objectiveMod.calculateObjectiveProgress(combo, {
    kills: 8, bestSquad: 1, elapsedSec: 10, bossKilled: false, maxCombo: 8,
  }).complete, true);
});

test('boss objective only completes after the boss is defeated', () => {
  const boss = objectiveMod.getStageObjective(15);
  assert.equal(objectiveMod.calculateObjectiveProgress(boss, {
    kills: 40, bestSquad: 3, elapsedSec: 80, bossKilled: false, maxCombo: 0,
  }).complete, false);
  assert.equal(objectiveMod.calculateObjectiveProgress(boss, {
    kills: 40, bestSquad: 3, elapsedSec: 80, bossKilled: true, maxCombo: 0,
  }).complete, true);
});


test('objective lookup clamps invalid stage numbers and keeps every campaign objective bounded', () => {
  assert.deepEqual(objectiveMod.getStageObjective(0), objectiveMod.getStageObjective(1));
  assert.deepEqual(objectiveMod.getStageObjective(99), objectiveMod.getStageObjective(15));
  for (let stage = 1; stage <= 15; stage++) {
    const objective = objectiveMod.getStageObjective(stage);
    const progress = objectiveMod.calculateObjectiveProgress(objective, {
      kills: 1000, bestSquad: 99, elapsedSec: 9999, bossKilled: true, maxCombo: 99,
    });
    assert.equal(progress.value, progress.target);
    assert.equal(progress.complete, true);
  }
});


test('every campaign objective has a user-facing bilingual title and a positive target', () => {
  const titles = new Set();
  for (let stage = 1; stage <= 15; stage++) {
    const objective = objectiveMod.getStageObjective(stage);
    assert.ok(objective.titleAr.trim().length > 0);
    assert.ok(objective.titleEn.trim().length > 0);
    assert.ok(objective.target >= 1);
    titles.add(objective.titleEn);
  }
  assert.equal(titles.size, 15);
});

let encounterSource = await readFile(new URL('../src/game/stageEncounterDirector.ts', import.meta.url), 'utf8');
const citiesUrl = `data:text/javascript;base64,${Buffer.from(
  ts.transpileModule(await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText
).toString('base64')}`;
encounterSource = encounterSource.replace(/['"]\.\/cities['"]/g, JSON.stringify(citiesUrl));
const encounterJs = ts.transpileModule(encounterSource, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const encounterMod = await import(`data:text/javascript;base64,${Buffer.from(encounterJs).toString('base64')}`);

test('chapter encounter pacing evolves from gate learning to denser late-stage hazards', () => {
  const early = encounterMod.getStageEncounterProfile(1);
  const mid = encounterMod.getStageEncounterProfile(8);
  const late = encounterMod.getStageEncounterProfile(15);
  assert.ok(early.gateChance > mid.gateChance && mid.gateChance > late.gateChance);
  assert.ok(early.eventIntervalMin > mid.eventIntervalMin && mid.eventIntervalMin > late.eventIntervalMin);
  for (const profile of [early, mid, late]) {
    assert.ok(Math.abs(profile.gateChance + profile.barrelChance + profile.crateChance - 1) < 1e-9);
    assert.ok(profile.eventIntervalMax > profile.eventIntervalMin);
  }
});

test('encounter selection respects the configured chapter probabilities', () => {
  const profile = encounterMod.getStageEncounterProfile(15);
  assert.equal(encounterMod.chooseStageEncounter(profile, 0), 'gate');
  assert.equal(encounterMod.chooseStageEncounter(profile, profile.gateChance + 0.001), 'barrel');
  assert.equal(encounterMod.chooseStageEncounter(profile, 0.999), 'crate');
});


test('campaign stages progressively unlock every tactical enemy counter', () => {
  // Nothing spawns before its stage: the first stage a kind can appear on is its debut, and the
  // stage before it must not be able to produce it at any roll.
  const first = mod.firstSpawnStages();
  for (const [kind, debut] of Object.entries(first)) {
    for (let stage = 1; stage < debut; stage += 1) {
      for (let roll = 0; roll < 1; roll += 0.02) {
        const plan = mod.planFormation({ stage, wave: 1, roll, maxUnits: 9 });
        assert.equal(
          plan.units.some((u) => u.type === kind),
          false,
          `${kind} appeared in stage ${stage} but debuts at ${debut}`
        );
      }
      assert.equal(
        mod.ambushKindsFor(stage).includes(kind),
        false,
        `${kind} ambushed in stage ${stage} but debuts at ${debut}`
      );
    }
  }
  for (let stage = 1; stage <= 15; stage++) {
    const profile = mod.calculateTacticalProfile({
      stage, wave: 1, elapsedSec: 30, durationSec: 60,
      hpRatio: 0.75, squadCount: 2, weaponDps: 120,
      killsPerMinute: 20, activeEnemies: 3, hardcore: false,
    });
    assert.ok(profile.spawnInterval >= 0.92 && profile.spawnInterval <= 1.9);
    assert.ok(profile.clusterSize >= 2 && profile.clusterSize <= 5);
    assert.ok(profile.maxAlive >= 18 && profile.maxAlive <= 32);
  }
});


test('objective gold bonus is campaign-only, victory-only, and requires completion', () => {
  const calculate = objectiveMod.calculateObjectiveGoldBonus;
  assert.equal(calculate('campaign', true, true), 40);
  assert.equal(calculate('campaign', true, false), 0);
  assert.equal(calculate('campaign', false, true), 0);
  assert.equal(calculate('endless', true, true), 0);
  assert.equal(calculate('endless', false, false), 0);
});

const gateSrc = await readFile(new URL('../src/game/gateCollision.ts', import.meta.url), 'utf8');
const gateJs = ts.transpileModule(gateSrc, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const gateMod = await import(`data:text/javascript;base64,${Buffer.from(gateJs).toString('base64')}`);

test('paired gates trigger through the road center without skipping and select closest gate only', () => {
  const makePair = () => [
    { id: 1, pairId: 9, x: -1.75, z: 5.2, width: 3.25, triggered: false },
    { id: 2, pairId: 9, x: 1.75, z: 5.2, width: 3.25, triggered: false },
  ];

  // Dead center x=0 must trigger a gate instead of slipping between the pair.
  const centerHit = gateMod.pickTriggeredGate(makePair(), 0, 5.2);
  assert.ok(centerHit, 'walking through x=0 must trigger a gate');

  // Slight bias left (-0.05) triggers left gate; slight bias right (+0.05) triggers right gate.
  const leftHit = gateMod.pickTriggeredGate(makePair(), -0.05, 5.2);
  assert.equal(leftHit?.id, 1);
  const rightHit = gateMod.pickTriggeredGate(makePair(), 0.05, 5.2);
  assert.equal(rightHit?.id, 2);

  // Locking sibling pairId prevents fast horizontal swipe from triggering both.
  const pair = makePair();
  const first = gateMod.pickTriggeredGate(pair, -0.8, 5.2);
  assert.equal(first?.id, 1);
  for (const g of pair) {
    if (g.pairId === first.pairId) g.triggered = true;
  }
  assert.equal(gateMod.pickTriggeredGate(pair, 1.5, 5.2), null);
});
