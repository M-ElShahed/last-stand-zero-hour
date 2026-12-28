import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadBalanceConfig, loadEconomyBundle, loadPlatformData, loadProfileMigration } from './lib-load-ts.mjs';

const { balance, economy } = await loadEconomyBundle();

function upgradeTotal(base) {
  let total = 0;
  for (let level = 1; level < balance.MAX_EQUIPMENT_LEVEL; level += 1) {
    total += Math.round(base * Math.pow(balance.UPGRADE_GROWTH, level - 1));
  }
  return total;
}

test('hero upgrade curve stays inside the mobile-progression budget', () => {
  const heroTotal = upgradeTotal(balance.HERO_UPGRADE_BASE_COST);
  assert.equal(heroTotal, 5071, `hero L1->${balance.MAX_EQUIPMENT_LEVEL} should cost 5,071 gold`);
});

test('weapon upgrade curve stays inside the mobile-progression budget', () => {
  const weaponTotal = upgradeTotal(balance.WEAPON_UPGRADE_BASE_COST);
  assert.equal(weaponTotal, 4147, `weapon L1->${balance.MAX_EQUIPMENT_LEVEL} should cost 4,147 gold`);
});

test('a first clear pays the first-clear multiplier and a replay pays the replay rate', () => {
  const firstClear = economy.computeRunGold({
    mode: 'campaign', victory: true, kills: 33, wave: 1, maxCombo: 0,
    hardcore: false, alreadyCleared: false, stageRewardGold: 87, starsEarned: 3, objectiveBonus: 0,
  });
  const replay = economy.computeRunGold({
    mode: 'campaign', victory: true, kills: 33, wave: 1, maxCombo: 0,
    hardcore: false, alreadyCleared: true, stageRewardGold: 87, starsEarned: 3, objectiveBonus: 0,
  });
  assert.equal(firstClear, Math.round((87 + 45) * balance.FIRST_CLEAR_GOLD_MULTIPLIER));
  assert.equal(replay, Math.round((87 + 45) * balance.REPLAY_GOLD_MULTIPLIER));
});

test('a loss never earns the first-clear bonus', () => {
  const loss = economy.computeRunGold({
    mode: 'campaign', victory: false, kills: 20, wave: 1, maxCombo: 0,
    hardcore: false, alreadyCleared: false, stageRewardGold: 450, starsEarned: 0, objectiveBonus: 0,
  });
  assert.ok(loss < 450, `a loss should pay well under the stage reward, got ${loss}`);
});

test('hardcore scales the whole payout', () => {
  const base = {
    mode: 'endless', victory: true, kills: 40, wave: 6, maxCombo: 4,
    alreadyCleared: false, stageRewardGold: 0, starsEarned: 0, objectiveBonus: 0,
  };
  const normal = economy.computeRunGold({ ...base, hardcore: false });
  const hardcore = economy.computeRunGold({ ...base, hardcore: true });
  assert.equal(hardcore, Math.round(normal * balance.HARDCORE_GOLD_MULTIPLIER));
});

test('clamping a legacy level refunds what the legacy curve actually charged', async () => {
  // The clamp shipped with the refund priced on the new, cheaper curve: a level 20 hero paid
  // 73,684 gold for levels 12-19 and got 12,303 back. The refund has to be priced on the curve
  // those levels were bought on, so the player ends up exactly where they were.
  const { module: balance } = await loadBalanceConfig();
  const { module: platform } = await loadPlatformData();
  const base = 220; // hero upgrade base
  const legacyCost = (from, to) => {
    let total = 0;
    for (let level = from; level < to; level += 1) {
      total += Math.round(base * Math.pow(balance.LEGACY_UPGRADE_GROWTH, level - 1));
    }
    return total;
  };

  assert.equal(platform.clampEquipmentLevel(20), balance.MAX_EQUIPMENT_LEVEL);
  assert.equal(platform.clampEquipmentRefund(base, 20), 73684);
  assert.equal(
    legacyCost(1, balance.MAX_EQUIPMENT_LEVEL) + platform.clampEquipmentRefund(base, 20),
    legacyCost(1, 20),
    'a clamped level 20 must keep the gold the legacy curve charged'
  );
  assert.equal(
    platform.clampEquipmentRefund(base, balance.MAX_EQUIPMENT_LEVEL),
    0,
    'a level at the cap refunds nothing'
  );
});

test('the UI takes the cap from the constant and migrates cached saves on load', () => {
  // The clamp was enforced in the data layer only: the upgrade buttons still checked for level
  // 20 and the cached/guest profile was never migrated at all.
  const source = readFileSync(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');
  assert.equal(/>= 20\b/.test(source), false, 'no equipment check may hardcode the old level-20 cap');
  const start = source.indexOf('loadCachedProfile(');
  const end = source.indexOf('const [runs, setRuns]');
  assert.ok(start > -1 && end > start, 'the cached-profile initializer should be findable');
  assert.ok(
    source.slice(start, end).includes('migrateEquipmentLevels'),
    'the cached/guest profile must be migrated on load, not only the cloud one'
  );
});

test('the first-clear figure quoted in balanceConfig matches the simulator', () => {
  // The doc comment carried a stale hand-written number (2,970 against a simulated 3,578).
  const source = readFileSync(new URL('../src/shared/data/balanceConfig.ts', import.meta.url), 'utf8');
  const quoted = source.match(/about ([\d,]+) gold on a first clear/);
  assert.ok(quoted, 'balanceConfig should state the first-clear gold figure');
  const output = execFileSync(process.execPath, [fileURLToPath(new URL('./progression-sim.mjs', import.meta.url))], {
    encoding: 'utf8',
  });
  const sim = JSON.parse(output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1));
  assert.equal(
    Number(quoted[1].replace(/,/g, '')),
    sim.firstPassGold,
    'the first-clear figure in balanceConfig must match scripts/progression-sim.mjs'
  );
});

test('a full legacy roster refunds in full, with no silent ceiling', async () => {
  // A 90,000 ceiling was added to bound a migration risk, but the only thing it bounded was how
  // much of a heavy player's own gold they kept: a full level 20 roster is 535,884, so 445,884
  // disappeared with no notice. A refund that does not refund is the bug the clamp started from.
  const { module: balance } = await loadBalanceConfig();
  const { migrateEquipmentLevels, planGoldMigrationSteps } = await loadProfileMigration();
  const atCap = Object.fromEntries(['a', 'b', 'c', 'd'].map((id) => [id, 20]));

  const migration = migrateEquipmentLevels(atCap, atCap);
  assert.equal(migration.refundGold, 4 * 73684 + 4 * 60287);
  assert.equal(migration.refundGold, 535884, 'a full level 20 roster must refund every gold it spent');
  assert.ok(
    Object.values(migration.heroLevels).every((level) => level === balance.MAX_EQUIPMENT_LEVEL),
    'levels still clamp to the cap'
  );
  assert.equal(migration.changed, true);

  const steps = planGoldMigrationSteps(1000, 1000 + migration.refundGold);
  assert.equal(steps.at(-1), 536884);
  for (let i = 0; i < steps.length; i++) {
    const prev = i === 0 ? 1000 : steps[i - 1];
    assert.ok(steps[i] - prev <= 95000, 'every migration write must stay under the 100k Firestore delta limit');
  }
});
