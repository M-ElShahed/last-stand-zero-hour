import assert from 'node:assert/strict';
import test from 'node:test';
import { simulateCampaign } from './cf-wave-sim.mjs';
import { readSource } from './lib-repo-source.mjs';

const engine = await readSource('src/games/crownfall/CrownfallEngine.ts');

test('the engine reads enemy, wave, tower and hero numbers from cfBalance, not its own copies', () => {
  assert.match(engine, /CF_ENEMY_STATS\[kind\]/);
  assert.match(engine, /cfWaveEnemyCount\(stage\.stage, waveNum\)/);
  assert.match(engine, /return cfTowerStats\(kind, level, stage, upgradePath\)/);
  assert.match(engine, /CF_HERO_DAMAGE_SCALE/);
  assert.doesNotMatch(engine, /const baseHp = kind === 'boss'/);
  assert.doesNotMatch(engine, /8 \+ stage\.stage \* 2 \+ waveNum \* 5/);
});

test('the simulator covers all 15 stages with finite numbers and is deterministic', async () => {
  const a = await simulateCampaign();
  const b = await simulateCampaign();
  assert.equal(a.length, 15);
  assert.deepEqual(a, b);
  for (const row of a) {
    assert.ok(row.raiders > 0, `stage ${row.stage} sends raiders`);
    assert.ok(Number.isFinite(row.minCoverage) && row.minCoverage > 0, `stage ${row.stage} coverage ${row.minCoverage}`);
    assert.ok(row.towerShare > 0 && row.towerShare < 1, `stage ${row.stage} tower share ${row.towerShare}`);
    assert.ok(row.coinsSpent > 0, `stage ${row.stage} builds something`);
  }
});

test('a boss stage sends its boss in the final wave only, and other stages never do', async () => {
  for (const row of await simulateCampaign()) {
    row.detail.forEach((w, i) => {
      const expected = row.boss && i === row.detail.length - 1;
      assert.equal(w.boss, expected, `stage ${row.stage} wave ${w.wave}`);
    });
  }
});
