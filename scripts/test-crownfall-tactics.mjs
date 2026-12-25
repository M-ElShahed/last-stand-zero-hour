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

test('mid-field spawns pick a forward waypoint instead of routing back to spawn', () => {
  for (const lane of ['left', 'center', 'right']) {
    const idx = tactics.getNearestForwardWaypointIndex(lane, 0, 5.0);
    assert.ok(idx >= 4, `${lane} forward index should be near keep, got ${idx}`);
    const [, wpZ] = tactics.getRouteWaypoint(lane, idx);
    assert.ok(wpZ >= 4.5, `${lane} chosen waypoint Z (${wpZ}) should not backtrack behind 5.0`);
  }
});

test('route progress increases monotonically along every lane regardless of waypoint count', () => {
  for (const lane of ['left', 'center', 'right']) {
    const end = tactics.getRouteEndIndex(lane);
    let prev = -1;
    for (let i = 0; i <= end; i++) {
      const [x, z] = tactics.getRouteWaypoint(lane, i);
      const progress = tactics.getRouteProgress(lane, i, x, z);
      assert.ok(progress >= prev, `${lane} progress decreased at index ${i}`);
      assert.ok(progress >= 0 && progress <= 1);
      prev = progress;
    }
    const [endX, endZ] = tactics.getRouteWaypoint(lane, end);
    assert.equal(tactics.getRouteProgress(lane, end, endX, endZ), 1);
  }
});

test('enemy composition balances stage 1 opening wave and introduces counters across stages and endless waves', () => {
  // Stage 1 Wave 1: raiders dominate (~64%), runners & shields are bounded (~18% each).
  assert.equal(tactics.getEnemyKindForWave(1, 1, 0.95), 'runner');
  assert.equal(tactics.getEnemyKindForWave(1, 1, 0.70), 'shield');
  assert.equal(tactics.getEnemyKindForWave(1, 1, 0.50), 'raider');

  // Stage 2 & 3 unlock tank, ram, assassin, and healer counters.
  assert.equal(tactics.getEnemyKindForWave(2, 1, 0.95), 'tank');
  assert.equal(tactics.getEnemyKindForWave(2, 2, 0.95), 'assassin');
  assert.equal(tactics.getEnemyKindForWave(2, 2, 0.72), 'ram');
  assert.equal(tactics.getEnemyKindForWave(3, 2, 0.95), 'healer');

  // Endless mode starting from Stage 1 must still unlock late-game enemy roles by Wave 5+.
  assert.equal(tactics.getEnemyKindForWave(1, 5, 0.96, true), 'healer');
  assert.equal(tactics.getEnemyKindForWave(1, 5, 0.85, true), 'assassin');
});

test('ranged tower kind classifier distinguishes ranged towers from utility pads', () => {
  for (const kind of ['tower', 'ballista', 'mage', 'cannon', 'frost', 'watch']) {
    assert.equal(tactics.isRangedTowerKind(kind), true);
  }
  for (const kind of ['barracks', 'wall', 'mill', 'empty']) {
    assert.equal(tactics.isRangedTowerKind(kind), false);
  }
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
