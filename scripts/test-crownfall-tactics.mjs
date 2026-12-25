import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/games/crownfall/CrownfallTactics.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const tactics = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('all three lanes have usable routes and finish at the keep approach', () => {
  for (const lane of ['left', 'center', 'right']) {
    const end = tactics.getRouteEndIndex(lane);
    assert.ok(end >= 5, lane + ' route is unexpectedly short');
    const waypoint = tactics.getRouteWaypoint(lane, end);
    assert.ok(Number.isFinite(waypoint[0]) && Number.isFinite(waypoint[1]));
    assert.deepEqual(tactics.getRouteWaypoint(lane, end + 20), waypoint);
  }
});

test('spawn positions map consistently to the three lanes', () => {
  assert.equal(tactics.getRouteLane(-5), 'left');
  assert.equal(tactics.getRouteLane(0), 'center');
  assert.equal(tactics.getRouteLane(5), 'right');
});

test('enemy composition introduces counters as stages progress', () => {
  assert.equal(tactics.getEnemyKindForWave(1, 1, 0.99), 'runner');
  assert.equal(tactics.getEnemyKindForWave(2, 1, 0.75), 'tank');
  assert.equal(tactics.getEnemyKindForWave(2, 2, 0.85), 'assassin');
  assert.equal(tactics.getEnemyKindForWave(3, 2, 0.93), 'healer');
  assert.equal(tactics.getEnemyKindForWave(2, 2, 0.35), 'ram');
  assert.equal(tactics.getEnemyKindForWave(1, 1, 0.1), 'raider');
});

test('wave tuning increases pressure without invalid values', () => {
  const early = tactics.getWaveTuning(1, 1, false);
  const laterStage = tactics.getWaveTuning(5, 1, false);
  const laterWave = tactics.getWaveTuning(1, 5, false);
  const hardcore = tactics.getWaveTuning(1, 1, true);
  assert.ok(laterStage.hpMultiplier > early.hpMultiplier);
  assert.ok(laterWave.hpMultiplier > early.hpMultiplier);
  assert.ok(laterStage.damageMultiplier > early.damageMultiplier);
  assert.ok(hardcore.damageMultiplier > early.damageMultiplier);
  assert.ok(laterWave.spawnInterval < early.spawnInterval);
  for (const tuning of [early, laterStage, laterWave, hardcore]) {
    for (const value of Object.values(tuning)) assert.ok(Number.isFinite(value) && value > 0);
  }
});
