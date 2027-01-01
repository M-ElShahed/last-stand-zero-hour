/**
 * Crownfall's combat numbers in one place, so the engine and `scripts/cf-wave-sim.mjs`
 * run the same math. Values are the ones the engine shipped with; tuning them is Wave 5.
 *
 * No runtime imports: the simulator transpiles this file alone into Node.
 */

import type { CfEnemyKind } from './CrownfallTactics';

export interface CfEnemyStats {
  hp: number;
  speed: number;
  dmg: number;
  reward: number;
}

export const CF_ENEMY_STATS: Record<CfEnemyKind, CfEnemyStats> = {
  raider: { hp: 60, speed: 2.9, dmg: 10, reward: 3 },
  shield: { hp: 135, speed: 2.15, dmg: 10, reward: 4 },
  ram: { hp: 260, speed: 1.85, dmg: 25, reward: 8 },
  boss: { hp: 980, speed: 1.6, dmg: 33, reward: 28 },
  runner: { hp: 40, speed: 4.35, dmg: 7, reward: 2 },
  tank: { hp: 360, speed: 1.42, dmg: 23, reward: 10 },
  assassin: { hp: 85, speed: 3.7, dmg: 15, reward: 6 },
  healer: { hp: 115, speed: 2.05, dmg: 6, reward: 7 },
  flyer: { hp: 70, speed: 3.1, dmg: 12, reward: 6 },
};

/** Raiders a campaign wave sends, not counting its boss. */
export function cfWaveEnemyCount(stage: number, wave: number): number {
  return 8 + stage * 2 + wave * 5;
}

/** The hero's arrow damage is weapon x hero multiplier x this. */
export const CF_HERO_DAMAGE_SCALE = 0.68;

interface CfTowerProfile {
  range: number;
  baseCooldown: number;
  cooldownPerLevel: number;
  damage: number;
  damagePerLevel: number;
  stageBonus: number;
  pierce: number;
  color: number;
}

export const CF_TOWER_PROFILES: Record<'tower' | 'ballista' | 'mage' | 'cannon' | 'frost' | 'watch', CfTowerProfile> = {
  tower: { range: 13.8, baseCooldown: 0.92, cooldownPerLevel: 0.11, damage: 15, damagePerLevel: 9, stageBonus: 2.2, pierce: 1, color: 0x38bdf8 },
  ballista: { range: 19.5, baseCooldown: 2.1, cooldownPerLevel: 0.17, damage: 52, damagePerLevel: 21, stageBonus: 5.0, pierce: 3, color: 0xf97316 },
  mage: { range: 15.0, baseCooldown: 1.58, cooldownPerLevel: 0.12, damage: 23, damagePerLevel: 11, stageBonus: 2.9, pierce: 1, color: 0xc084fc },
  cannon: { range: 12.5, baseCooldown: 2.25, cooldownPerLevel: 0.17, damage: 47, damagePerLevel: 17, stageBonus: 4.2, pierce: 1, color: 0xf87171 },
  frost: { range: 13.0, baseCooldown: 1.28, cooldownPerLevel: 0.1, damage: 11, damagePerLevel: 6, stageBonus: 1.6, pierce: 1, color: 0x67e8f9 },
  watch: { range: 11.5, baseCooldown: 0.44, cooldownPerLevel: 0.035, damage: 7, damagePerLevel: 3.5, stageBonus: 1.1, pierce: 1, color: 0xfde047 },
};

export interface CfTowerStats {
  range: number;
  cooldown: number;
  damage: number;
  pierce: number;
  color: number;
}

/** Any kind without a profile (barracks, wall, mill) falls back to the archer tower, as before. */
export function cfTowerStats(kind: string, level: number, stage: number, upgradePath?: string): CfTowerStats {
  const lv = Math.max(1, level);
  const stageNum = Math.max(1, stage);
  const p = CF_TOWER_PROFILES[kind as keyof typeof CF_TOWER_PROFILES] || CF_TOWER_PROFILES.tower;
  let range = p.range;
  let cooldown = p.baseCooldown - lv * p.cooldownPerLevel;
  // Tower damage compounds with the stage like enemy health does, so the kill rate stays
  // roughly level and the rising difficulty comes from wave size and composition.
  let damage = (p.damage + lv * p.damagePerLevel + stageNum * p.stageBonus) * Math.pow(1.09, stageNum - 1);
  if (upgradePath === 'power') {
    damage *= 1.32;
    cooldown *= 1.12;
  } else if (upgradePath === 'range') {
    range *= 1.28;
    damage *= 0.94;
  } else if (upgradePath === 'rapid') {
    cooldown *= 0.72;
    damage *= 0.84;
  }
  return { range, cooldown: Math.max(0.22, cooldown), damage: Math.round(damage), pierce: p.pierce, color: p.color };
}
