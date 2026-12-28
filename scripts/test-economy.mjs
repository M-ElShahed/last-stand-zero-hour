import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEconomyBundle } from './lib-load-ts.mjs';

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
