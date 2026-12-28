/**
 * Progression gate for the economy.
 *
 * Answers one question with the real reward function: how long does it take to
 * own and max the whole roster? The bands are the ones the plan commits to, so
 * a balance change that breaks them fails here instead of on a player's phone.
 */
import { readFile } from 'node:fs/promises';
import { loadCampaignCities, loadEconomyBundle } from './lib-load-ts.mjs';

/**
 * `--check` compares the report against the pinned numbers in
 * scripts/progression-expectations.json. The file is the one place the economy's
 * expected shape lives: a deliberate balance change updates it in the same PR,
 * and the failure then reads as "these numbers moved, here they are" instead of
 * a mystery red. Without --check the simulator just prints the report, which is
 * still the fastest way to see the new numbers after a change.
 */
const CHECK = process.argv.includes('--check');

const { balance, economy } = await loadEconomyBundle();

/**
 * Stars per clear. The simulator used to assume 2, which the game can no longer
 * award for a stage a player advances from: unlocking stage N+1 requires 3 stars
 * (REQUIRED_UNLOCK_STARS), so any stage a player gets past is a 3-star clear or
 * better.
 *
 * Scope: the three CAMPAIGN_* tables below are derived from `cities.ts`, so the
 * report covers the whole 15-stage chapter, not the opening five. Rewards, kill
 * counts and stage length all come from the campaign's own data; nothing here is
 * a hand-written second copy that can drift from the game.
 *
 * 3 is the competent clear, not the perfect one. A 4th star needs 82% kills AND
 * 55% remaining HP, a 5th needs 92% and 75%; a player who clears the stage while
 * leaking a few and ending around half HP lands on 3. Assuming 5 would model a
 * flawless run nobody has, which is as wrong as assuming 2.
 */
const COMPETENT_STARS = 3;

const { CITIES } = await loadCampaignCities();
const CAMPAIGN = [...CITIES].sort((a, b) => a.stage - b.stage);
const CITY_REWARDS = CAMPAIGN.map((city) => city.goldReward);
const CITY_KILLS = CAMPAIGN.map((city) => city.zombieCount);
const STAGE_SECONDS = CAMPAIGN.map((city) => city.durationSec);
const FINAL_STAGE = CAMPAIGN.length - 1;

function upgradeTotal(base) {
  let total = 0;
  for (let level = 1; level < balance.MAX_EQUIPMENT_LEVEL; level += 1) {
    total += Math.round(base * Math.pow(balance.UPGRADE_GROWTH, level - 1));
  }
  return total;
}

const HERO_TOTAL = upgradeTotal(balance.HERO_UPGRADE_BASE_COST);
const WEAPON_TOTAL = upgradeTotal(balance.WEAPON_UPGRADE_BASE_COST);
const ATTACHMENT_TOTAL = 3 * (300 + 700 + 1400);
const ROSTER_TOTAL =
  5 * HERO_TOTAL + 4 * WEAPON_TOTAL + 4 * ATTACHMENT_TOTAL +
  Object.values(balance.HERO_UNLOCK_COSTS).reduce((sum, cost) => sum + cost, 0);

/** One pass through the campaign: every stage cleared for the first time. */
function firstClearGold() {
  let gold = 0;
  let seconds = 0;
  CITY_REWARDS.forEach((reward, index) => {
    gold += economy.computeRunGold({
      mode: 'campaign', victory: true, kills: CITY_KILLS[index], wave: 1, maxCombo: 6,
      hardcore: false, alreadyCleared: false, stageRewardGold: reward, starsEarned: COMPETENT_STARS, objectiveBonus: 40,
    });
    seconds += STAGE_SECONDS[index];
  });
  return { gold, seconds };
}

/** Late-game farming loop: replay the hardest cleared stage. */
function replayGoldPerMinute() {
  const gold = economy.computeRunGold({
    mode: 'campaign', victory: true, kills: CITY_KILLS[4], wave: 1, maxCombo: 10,
    hardcore: false, alreadyCleared: true, stageRewardGold: CITY_REWARDS[4], starsEarned: 3, objectiveBonus: 40,
  });
  return (gold / STAGE_SECONDS[4]) * 60;
}

const firstPass = firstClearGold();
const perMinute = replayGoldPerMinute();
const remaining = Math.max(0, ROSTER_TOTAL - firstPass.gold);
const hoursToRoster = (firstPass.seconds + (remaining / perMinute) * 60) / 3600;

const secondHeroCost = balance.HERO_UNLOCK_COSTS.elena;
const stagesToSecondHero = CITY_REWARDS.findIndex((_, index) => {
  let gold = 0;
  for (let i = 0; i <= index; i += 1) {
    gold += economy.computeRunGold({
      mode: 'campaign', victory: true, kills: CITY_KILLS[i], wave: 1, maxCombo: 6,
      hardcore: false, alreadyCleared: false, stageRewardGold: CITY_REWARDS[i], starsEarned: COMPETENT_STARS, objectiveBonus: 40,
    });
  }
  return gold >= secondHeroCost;
}) + 1;

const report = {
  heroTotal: HERO_TOTAL,
  weaponTotal: WEAPON_TOTAL,
  rosterTotal: ROSTER_TOTAL,
  firstPassGold: firstPass.gold,
  replayGoldPerMinute: Math.round(perMinute),
  hoursToFullRoster: Number(hoursToRoster.toFixed(2)),
  secondHeroAfterStages: stagesToSecondHero,
};

console.log(JSON.stringify(report, null, 2));

const problems = [];

if (CHECK) {
  const path = new URL('./progression-expectations.json', import.meta.url);
  let expected = {};
  try {
    expected = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    console.error(`\nPROGRESSION EXPECTATIONS UNREADABLE: ${error.message}`);
    process.exit(1);
  }
  for (const [key, value] of Object.entries(report)) {
    if (!(key in expected)) {
      problems.push(`unpinned: ${key} = ${value} (add it to scripts/progression-expectations.json)`);
    } else if (expected[key] !== value) {
      problems.push(`moved: ${key} was ${expected[key]}, now ${value}`);
    }
  }
  for (const key of Object.keys(expected)) {
    if (!(key in report)) problems.push(`stale expectation: ${key} is pinned but the report no longer emits it`);
  }
}
if (hoursToRoster < 2.5 || hoursToRoster > 5.0) {
  problems.push(`hours to full roster ${hoursToRoster.toFixed(2)} is outside the 2.5-5.0 band`);
}
if (stagesToSecondHero > 3) {
  problems.push(`second hero arrives after stage ${stagesToSecondHero}, the gate allows 3`);
}

if (problems.length > 0) {
  console.error('\nPROGRESSION GATE FAILED:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log('\nProgression gate passed.');
