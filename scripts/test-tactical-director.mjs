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

test('enemy composition introduces counters in later stages', () => {
  assert.equal(mod.chooseTacticalEnemy(1, 1, 0.99), 'runner');
  assert.equal(mod.chooseTacticalEnemy(5, 1, 0.96), 'brute');
  assert.equal(mod.chooseTacticalEnemy(4, 1, 0.9), 'shielder');
  assert.equal(mod.chooseTacticalEnemy(3, 1, 0.7), 'charger');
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

const encounterSource = await readFile(new URL('../src/game/stageEncounterDirector.ts', import.meta.url), 'utf8');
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
  assert.equal(mod.chooseTacticalEnemy(1, 1, 0.8), 'runner');
  assert.equal(mod.chooseTacticalEnemy(2, 1, 0.6), 'spitter');
  assert.equal(mod.chooseTacticalEnemy(3, 1, 0.7), 'charger');
  assert.equal(mod.chooseTacticalEnemy(4, 1, 0.8), 'bloater');
  assert.equal(mod.chooseTacticalEnemy(4, 1, 0.9), 'shielder');
  assert.equal(mod.chooseTacticalEnemy(5, 1, 0.96), 'brute');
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

// ---- squad roster (PR 3A) -------------------------------------------------
const rosterSource = await readFile(new URL('../src/game/squadRoster.ts', import.meta.url), 'utf8');
const rosterJs = ts.transpileModule(rosterSource, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const roster = await import(`data:text/javascript;base64,${Buffer.from(rosterJs).toString('base64')}`);

test('formation offsets are distinct and inside the lane for one to five heroes', () => {
  const LANE_HALF_WIDTH = 3.45;
  for (let n = 1; n <= 5; n++) {
    const offsets = roster.formationOffsets(n);
    assert.equal(offsets.length, n);
    const keys = new Set(offsets.map((o) => `${o.x}:${o.z}`));
    assert.equal(keys.size, n, `${n} heroes must not share a slot`);
    for (const o of offsets) assert.ok(Math.abs(o.x) < LANE_HALF_WIDTH, 'inside the lane');
  }
  assert.deepEqual(roster.formationOffsets(6).length, 5, 'never more than five slots');
});

test('one hero means no extra rigs, five means four', () => {
  assert.equal(roster.extraRigCount(1), 0);
  assert.equal(roster.extraRigCount(5), 4);
});

test('a breach hits the nearest standing squadmate, or falls back to the player', () => {
  const mates = [
    { id: 'a', x: 0.2, z: 1.2, downed: false },
    { id: 'b', x: 2.0, z: 1.9, downed: false },
  ];
  assert.equal(roster.squadDamageTarget({ x: 0, z: 1.2 }, mates).id, 'a');
  assert.equal(roster.squadDamageTarget({ x: 1.9, z: 1.9 }, mates).id, 'b');
  assert.equal(roster.squadDamageTarget({ x: -3, z: 1.2 }, mates), null, 'nothing in range means the player');
  mates[0].downed = true;
  assert.equal(roster.squadDamageTarget({ x: 2.0, z: 1.9 }, mates).id, 'b', 'a downed hero cannot be hit');
  assert.equal(roster.squadDamageTarget({ x: 0, z: 1.2 }, mates), null, 'a downed hero leaves the breach to the player');
});

test('a wave clear revives exactly one downed hero at half health', () => {
  const mates = [
    { id: 'a', hp: 0, maxHp: 72, downed: true },
    { id: 'b', hp: 0, maxHp: 72, downed: true },
  ];
  const revived = roster.reviveOnWaveClear(mates);
  assert.equal(revived.id, 'a');
  assert.equal(revived.hp, 36);
  assert.equal(mates[1].downed, true, 'only one comes back');
  assert.equal(roster.reviveOnWaveClear([{ id: 'c', hp: 40, maxHp: 72, downed: false }]), null);
});

test('the squad is chosen, limited to unlocked heroes, and never empty', () => {
  const unlocked = ['marcus', 'elena', 'tarek'];
  assert.deepEqual(roster.resolveSquad(['elena', 'marcus'], unlocked, 'marcus'), ['elena', 'marcus']);
  assert.deepEqual(roster.resolveSquad(['elena', 'elena'], unlocked, 'marcus'), ['elena'], 'no duplicates');
  assert.deepEqual(roster.resolveSquad(['sara'], unlocked, 'marcus'), ['marcus'], 'a locked hero is not spawned');
  assert.deepEqual(roster.resolveSquad([], unlocked, 'marcus'), ['marcus'], 'never empty');
  assert.equal(roster.resolveSquad(['marcus', 'elena', 'tarek', 'sara', 'x'], [...unlocked, 'sara'], 'marcus').length, 4);
});
