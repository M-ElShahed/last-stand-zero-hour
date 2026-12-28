import { LEGACY_UPGRADE_GROWTH, MAX_EQUIPMENT_LEVEL, UPGRADE_GROWTH } from './balanceConfig';

export type Lang = 'ar' | 'en';

export interface BattlePassTier {
  tier: number;
  xpRequired: number;
  rewardType: 'gold' | 'hero' | 'weapon' | 'title';
  rewardValue: string | number;
  labelAr: string;
  labelEn: string;
}

export type PerkId = 'incendiary' | 'ricochet' | 'vampiric' | 'overclock' | 'drone' | 'aegis';

export interface PerkDef {
  id: PerkId;
  icon: string;
  accent: string;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
}

export interface DailyStreakReward {
  day: number;
  gold: number;
  bpXp: number;
}

export const DAILY_STREAK_REWARDS: DailyStreakReward[] = [
  { day: 1, gold: 120, bpXp: 40 },
  { day: 2, gold: 180, bpXp: 60 },
  { day: 3, gold: 240, bpXp: 80 },
  { day: 4, gold: 300, bpXp: 100 },
  { day: 5, gold: 400, bpXp: 120 },
  { day: 6, gold: 500, bpXp: 150 },
  { day: 7, gold: 850, bpXp: 250 },
];

export interface DailyMissionDef {
  id: 'd_runs_2' | 'd_kills_40' | 'd_boss_1';
  titleEn: string;
  titleAr: string;
  target: number;
  kind: 'runs' | 'kills' | 'boss';
  rewardGold: number;
  rewardBpXp: number;
}

export function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getYesterdayDateKey(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function getUpgradeCost(base: number, level: number): number {
  return Math.round(base * Math.pow(UPGRADE_GROWTH, level - 1));
}

/** Levels above the cap only exist in saves written before the curve change. */
export function clampEquipmentLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.max(1, Math.min(MAX_EQUIPMENT_LEVEL, Math.floor(level)));
}

/**
 * Gold already spent on levels the clamp removes, refunded once on profile load.
 *
 * Those levels were bought on the legacy curve, so they are priced at LEGACY_UPGRADE_GROWTH.
 * Pricing them on the new, cheaper curve would hand the player back a fraction of what the
 * levels actually cost.
 */
export function clampEquipmentRefund(base: number, level: number): number {
  if (!Number.isFinite(level)) return 0;
  const clamped = clampEquipmentLevel(level);
  let refund = 0;
  for (let current = clamped; current < Math.floor(level); current += 1) {
    refund += Math.round(base * Math.pow(LEGACY_UPGRADE_GROWTH, current - 1));
  }
  return refund;
}
