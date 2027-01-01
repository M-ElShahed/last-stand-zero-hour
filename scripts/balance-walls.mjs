/**
 * Is there a stage a player cannot afford to beat?
 *
 * The point of this script is where the numbers come from. An earlier version of the analysis in
 * docs/balance-walls.md computed its budgets from each stage's LISTED reward, which the game does not
 * pay: a first clear pays `round((listed + stars x 15) x 2.5)` plus the objective bonus. That made
 * every budget 2.5x too small and invented walls at stages 2, 3 and 5 - stages a measured run had
 * already cleared. So income here comes from `computeRunGold`, the same function the game pays with,
 * and the loadout is priced with the same `getEffectiveWeaponDamage` / `getEffectiveHeroDamageMult`
 * the engine uses. Nothing in this file re-derives a number the game already knows.
 *
 * Usage: node scripts/balance-walls.mjs [--json]
 */
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod: economy } = await loadTsGraph('../src/game/economy.ts');
const { mod: cities } = await loadTsGraph('../src/game/cities.ts');
const { mod: data } = await loadTsGraph('../src/game/data.ts');
const { mod: platform } = await loadTsGraph('../src/shared/data/platformData.ts');
const getUpgradeCost = platform.getUpgradeCost;

const MAX_LEVEL = 12;
const STARS = 3;
const OBJECTIVE_BONUS = 40;
const COMBO = 6;
/** Boss HP per point of stage HP scale. Calibrated on two measured bosses: 994 at 1.08, 2232 at 2.426. */
const BOSS_HP_PER_SCALE = 920;
/** How long the player has to kill a boss once it is in front of them. */
const BOSS_KILL_WINDOW_SEC = 12;

const stageDef = (stage) => data.STAGES[stage - 1];
const weaponById = (id) => data.WEAPONS.find((w) => w.id === id);
const heroById = (id) => data.HEROES.find((h) => h.id === id);

function dpsOf(state) {
  const weapon = weaponById(state.weapon);
  const hero = heroById(state.hero);
  return (
    data.getEffectiveWeaponDamage(weapon, state.weaponLevel) *
    weapon.fireRate *
    weapon.pellets *
    data.getEffectiveHeroDamageMult(hero, state.heroLevel)
  );
}

/** Spend the budget on whatever raises DPS most per gold. */
function bestLoadout(budget, stage) {
  const state = { weapon: 'ar_m4', weaponLevel: 1, hero: 'marcus', heroLevel: 1 };
  let spent = 0;
  for (;;) {
    const options = [];
    for (const weapon of data.WEAPONS) {
      if (weapon.id === state.weapon) {
        if (state.weaponLevel < MAX_LEVEL) {
          const cost = getUpgradeCost(180, state.weaponLevel);
          options.push({ gain: dpsOf({ ...state, weaponLevel: state.weaponLevel + 1 }) - dpsOf(state), cost, apply: () => { state.weaponLevel += 1; } });
        }
      } else if (weapon.unlockCost > 0) {
        const next = { ...state, weapon: weapon.id, weaponLevel: 1 };
        options.push({ gain: dpsOf(next) - dpsOf(state), cost: weapon.unlockCost, apply: () => { state.weapon = weapon.id; state.weaponLevel = 1; } });
      }
    }
    for (const hero of data.HEROES) {
      if (hero.id === state.hero) {
        if (state.heroLevel < MAX_LEVEL) {
          const cost = getUpgradeCost(220, state.heroLevel);
          options.push({ gain: dpsOf({ ...state, heroLevel: state.heroLevel + 1 }) - dpsOf(state), cost, apply: () => { state.heroLevel += 1; } });
        }
      } else if (hero.unlockCost > 0 && stage >= hero.unlockStage) {
        const next = { ...state, hero: hero.id, heroLevel: 1 };
        options.push({ gain: dpsOf(next) - dpsOf(state), cost: hero.unlockCost, apply: () => { state.hero = hero.id; state.heroLevel = 1; } });
      }
    }
    const affordable = options.filter((o) => o.gain > 0 && spent + o.cost <= budget);
    if (affordable.length === 0) break;
    const best = affordable.reduce((a, b) => (a.gain / a.cost >= b.gain / b.cost ? a : b));
    spent += best.cost;
    best.apply();
  }
  return { state, spent, dps: dpsOf(state) };
}

/** What the first clear of a stage actually pays. */
export function paidFirstClearGold(stage) {
  const def = stageDef(stage);
  return economy.computeRunGold({
    mode: 'campaign',
    victory: true,
    alreadyCleared: false,
    stageRewardGold: def.rewardGold,
    starsEarned: STARS,
    kills: def.zombieCount,
    wave: 1,
    maxCombo: COMBO,
    hardcore: false,
    objectiveBonus: OBJECTIVE_BONUS,
  });
}

export function bossHp(stage) {
  const def = stageDef(stage);
  return Math.round(BOSS_HP_PER_SCALE * def.zombieHpScale);
}

export function demand(stage) {
  const def = stageDef(stage);
  const streetHp = def.zombieCount * 145 * def.zombieHpScale;
  if (def.hasBoss) return bossHp(stage) / BOSS_KILL_WINDOW_SEC;
  return streetHp / def.durationSec;
}

export function walk() {
  const rows = [];
  let budget = 0;
  for (let stage = 1; stage <= 15; stage += 1) {
    const { state, spent, dps } = bestLoadout(budget, stage);
    const need = demand(stage);
    rows.push({
      stage,
      budget,
      spent,
      dps: Math.round(dps),
      demand: Math.round(need),
      ratio: Number((dps / need).toFixed(2)),
      hasBoss: stageDef(stage).hasBoss,
      weapon: `${state.weapon}/${state.weaponLevel}`,
      hero: `${state.hero}/${state.heroLevel}`,
      paidFirstClear: paidFirstClearGold(stage),
    });
    budget += rows[rows.length - 1].paidFirstClear;
  }
  return rows;
}

const rows = walk();
const walls = rows.filter((r) => r.ratio < 1);

if (process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify({ rows, walls: walls.map((w) => w.stage) }, null, 2) + '\n');
} else {
  console.log('| stage | budget | affordable DPS | demanded | ratio |');
  console.log('|---|---|---|---|---|');
  for (const r of rows) {
    console.log(`| ${r.stage} | ${r.budget.toLocaleString('en-US')} | ${r.dps} | ${r.demand} | ${r.ratio.toFixed(2)} |`);
  }
  console.log('');
  console.log(walls.length === 0 ? 'no walls' : `walls: ${walls.map((w) => w.stage).join(', ')}`);
}
