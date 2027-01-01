import assert from 'node:assert/strict';
import test from 'node:test';
import { loadCrownfall, simulateCampaign } from './cf-wave-sim.mjs';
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

test('every stage gets harder: its last wave is the tightest, and no stage is a walk-over', async () => {
  for (const row of await simulateCampaign()) {
    assert.equal(row.hardestWave, row.waves, `stage ${row.stage} peaks at wave ${row.hardestWave}`);
    assert.ok(row.minCoverage < 1.1, `stage ${row.stage} last wave coverage ${row.minCoverage}`);
  }
});

test('the hero can walk onto every build pad of every stage', async () => {
  const { maps, data } = await loadCrownfall(['cfBalance', 'CrownfallTactics', 'mapLayouts', 'stageTowers', 'data']);
  assert.match(engine, /this\.kingMinZ = Math\.min\(-11\.5, \.\.\.this\.mapLayout\.pads\.map\(\(p\) => p\.z\)\);/);
  assert.match(engine, /clamp\(this\.kingZ \+ nz \* spd \* dt, this\.kingMinZ, this\.mapLayout\.keep\.z - 2\.4\)/);
  for (const { stage } of data.CF_STAGES) {
    const { pads, keep } = maps.getCfMapLayout(stage);
    for (const p of pads) assert.ok(Math.abs(p.x) <= 7.8 && p.z <= keep.z - 2.4 + 1.5, `stage ${stage} ${p.id} at ${p.x},${p.z}`);
  }
});

test('a company averages the interval it was given, ranks close together and then a breather', async () => {
  const { balance } = await loadCrownfall(['cfBalance', 'CrownfallTactics', 'mapLayouts', 'stageTowers', 'data']);
  const gaps = Array.from({ length: balance.CF_COMPANY_RANKS }, (_, i) => balance.cfSpawnDelay(1, i));
  assert.ok(Math.abs(gaps.reduce((a, b) => a + b, 0) / gaps.length - 1) < 1e-9);
  assert.ok(Math.max(...gaps) > Math.min(...gaps) * 3);
});

test('the wall closes every road, stands clear of the courtyard and leaves a gap to every tower', async () => {
  const { maps, data } = await loadCrownfall(['cfBalance', 'CrownfallTactics', 'mapLayouts', 'stageTowers', 'data']);
  for (const { stage } of data.CF_STAGES) {
    const { pads, lanes, keep, plazaRadius } = maps.getCfMapLayout(stage);
    const wall = pads.find((p) => p.kind === 'wall');
    assert.ok(wall, `stage ${stage} has a wall`);
    assert.ok(wall.z < keep.z - plazaRadius, `stage ${stage} wall is outside the courtyard`);
    for (const { route, width } of lanes) {
      const i = route.findIndex((p) => p[1] >= wall.z);
      const [[ax, az], [bx, bz]] = [route[i - 1], route[i]];
      const x = ax + ((bx - ax) * (wall.z - az)) / (bz - az);
      assert.ok(Math.abs(x - wall.x) + width / 2 <= wall.span / 2 + 0.01, `stage ${stage} road at ${x} gets past the wall`);
    }
    for (const p of pads) {
      if (p === wall) continue;
      const clear = Math.abs(p.x - wall.x) - wall.span / 2 >= 1.7 || Math.abs(p.z - wall.z) >= 2;
      assert.ok(clear, `stage ${stage} ${p.id} touches the wall`);
    }
  }
});
