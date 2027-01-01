/**
 * Crownfall wave simulator: for every campaign stage, how much damage the player can
 * field against how much health each wave brings.
 *
 * It runs the game's own numbers (cfBalance, CrownfallTactics, mapLayouts, data) and
 * replaces the fight with a paper model:
 *   - every raider of a wave is killed, and its coins arrive before the next wave;
 *   - before each wave the player spends all coins greedily on the pad build or upgrade
 *     that adds the most damage per coin (Gold Mills and walls are left unbuilt);
 *   - a tower's damage window is the wave's spawn time plus the time one raider needs to
 *     cross its range twice; lanes are ignored (towers are assumed spread across them);
 *   - splash and pierce towers count 1.5x against a column; ground-only towers get no
 *     share of flyer health;
 *   - the hero is a level 1 Arthur with the Royal Longbow, firing the whole wave.
 * So "coverage" is a ratio of capacities, not a win rate: below 1 the wave cannot be
 * killed on paper, far above it the wave is a walk-over. Wave 5 tunes against it.
 *
 * Usage: node scripts/cf-wave-sim.mjs [--json]
 */
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { readSource } from './lib-repo-source.mjs';

export async function loadCrownfall(files) {
  const dir = await mkdtemp(join(tmpdir(), 'cf-sim-'));
  for (const file of files) {
    const source = await readSource(`src/games/crownfall/${file}.ts`);
    const out = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText.replace(/from '(\.\/[A-Za-z0-9_]+)'/g, "from '$1.js'");
    await writeFile(join(dir, `${file}.js`), out, 'utf8');
  }
  const load = (f) => import(pathToFileURL(join(dir, `${f}.js`)).href);
  return {
    balance: await load('cfBalance'),
    tactics: await load('CrownfallTactics'),
    maps: await load('mapLayouts'),
    data: await load('data'),
  };
}

const CROWD_BONUS = { cannon: 1.5, mage: 1.5, ballista: 1.5 };

export async function simulateCampaign() {
  const { balance, tactics, maps, data } = await loadCrownfall(['cfBalance', 'CrownfallTactics', 'mapLayouts', 'stageTowers', 'data']);
  const hero = data.CF_HEROES[0];
  const bow = data.CF_WEAPONS[0];
  const heroDps =
    bow.baseDamage * hero.damageBonus * balance.CF_HERO_DAMAGE_SCALE * bow.fireRate * bow.arrows * (1 + (bow.critChance + (hero.critBonus || 0)) * 0.75);

  return data.CF_STAGES.map((stage) => {
    const layout = maps.getCfMapLayout(stage.stage);
    const pads = layout.pads
      .filter((p) => tactics.isRangedTowerKind(p.kind))
      .map((p) => ({ kind: p.kind, costs: p.costs, level: 0 }));
    let coins = stage.startingCoins;
    let totalSpent = 0;
    const waves = [];

    for (let wave = 1; wave <= stage.waves; wave++) {
      const tuning = tactics.getWaveTuning(stage.stage, wave, false);
      const count = balance.cfWaveEnemyCount(stage.stage, wave);
      const kinds = Array.from({ length: count }, (_, i) =>
        tactics.getEnemyKindForWave(stage.stage, wave, (i + 0.5) / count, false, { air: Boolean(stage.airWaves) })
      ).flatMap((kind) => Array(balance.cfRankSize(kind)).fill(kind));
      if (wave === stage.waves && stage.hasBoss) kinds.push('boss');

      const hpOf = (k) => Math.round(balance.CF_ENEMY_STATS[k].hp * tuning.hpMultiplier * balance.cfStageHpTrim(stage.stage));
      const waveHp = kinds.reduce((s, k) => s + hpOf(k), 0);
      const airHp = kinds.filter((k) => tactics.isAirEnemy(k)).reduce((s, k) => s + hpOf(k), 0);
      const avgSpeed =
        (kinds.reduce((s, k) => s + balance.CF_ENEMY_STATS[k].speed, 0) / kinds.length) * tuning.speedMultiplier * stage.enemySpeedScale;
      const spawnTime = ((count - 1) * tuning.spawnInterval) / balance.cfRoadDensity(stage.stage, wave);

      // Damage a tower of this kind and level lands on this wave, with armour and air taken into account.
      const towerCapacity = (kind, level) => {
        if (level <= 0) return 0;
        const s = balance.cfTowerStats(kind, level, stage.stage);
        const vsWave =
          kinds.reduce((sum, k) => {
            if (tactics.isAirEnemy(k) && !tactics.towerHitsAir(kind)) return sum;
            return sum + hpOf(k) * tactics.towerDamageMultiplier(kind, k);
          }, 0) / Math.max(1, waveHp - (tactics.towerHitsAir(kind) ? 0 : airHp));
        const window = spawnTime + (2 * s.range) / avgSpeed;
        return (s.damage / s.cooldown) * vsWave * (CROWD_BONUS[kind] || 1) * window;
      };

      // Greedy spending: the build or upgrade with the best damage per coin, until nothing is affordable.
      for (;;) {
        let best = null;
        for (const pad of pads) {
          if (pad.level >= pad.costs.length) continue;
          const cost = pad.costs[pad.level];
          if (cost > coins) continue;
          const gain = (towerCapacity(pad.kind, pad.level + 1) - towerCapacity(pad.kind, pad.level)) / cost;
          if (!best || gain > best.gain) best = { pad, cost, gain };
        }
        if (!best) break;
        coins -= best.cost;
        totalSpent += best.cost;
        best.pad.level += 1;
      }

      const towerDamage = pads.reduce((s, p) => s + towerCapacity(p.kind, p.level), 0);
      const heroDamage = heroDps * (spawnTime + 30 / avgSpeed);
      waves.push({
        wave,
        raiders: kinds.length,
        boss: kinds.includes('boss'),
        hp: waveHp,
        towers: pads.filter((p) => p.level > 0).length,
        coverage: +((towerDamage + heroDamage) / waveHp).toFixed(2),
        towerShare: +(towerDamage / (towerDamage + heroDamage)).toFixed(2),
      });
      coins += kinds.reduce((s, k) => s + balance.CF_ENEMY_STATS[k].reward, 0);
    }

    const hardest = waves.reduce((a, b) => (b.coverage < a.coverage ? b : a));
    return {
      stage: stage.stage,
      waves: waves.length,
      boss: stage.hasBoss,
      raiders: waves.reduce((s, w) => s + w.raiders, 0),
      hardestWave: hardest.wave,
      minCoverage: hardest.coverage,
      towerShare: +(waves.reduce((s, w) => s + w.towerShare, 0) / waves.length).toFixed(2),
      coinsSpent: totalSpent,
      detail: waves,
    };
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rows = await simulateCampaign();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(rows, null, 2));
  } else {
    console.log('stage  waves  boss  raiders  hardest  coverage  tower-share  coins-spent');
    for (const r of rows) {
      console.log(
        [r.stage, r.waves, r.boss ? 'yes' : '-', r.raiders, `w${r.hardestWave}`, r.minCoverage, r.towerShare, r.coinsSpent]
          .map((v, i) => String(v).padEnd([7, 7, 6, 9, 9, 10, 13, 0][i]))
          .join('')
      );
    }
  }
}
