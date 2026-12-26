export interface CrowdClashStageDef {
  id: number;
  enemy: number;
  add: number;
  bossEn: string;
  bossAr: string;
  sky: number;
  grass: number;
}

export const CC_CAMPAIGN: CrowdClashStageDef[] = [
  { id: 1, enemy: 18, add: 12, bossEn: 'Stone Guard', bossAr: 'حارس الحجر', sky: 0x8bc5e6, grass: 0x36734a },
  { id: 2, enemy: 26, add: 18, bossEn: 'Iron Captain', bossAr: 'قبطان الحديد', sky: 0x9ac5d8, grass: 0x526f7d },
  { id: 3, enemy: 36, add: 28, bossEn: 'Desert Warlord', bossAr: 'سيد الصحراء', sky: 0xe5b77d, grass: 0x8b7046 },
  { id: 4, enemy: 48, add: 36, bossEn: 'Castle Crusher', bossAr: 'محطّم القلاع', sky: 0x9bc5df, grass: 0x39744d },
  { id: 5, enemy: 62, add: 48, bossEn: 'Royal Champion', bossAr: 'بطل الملك', sky: 0xb4b4db, grass: 0x496b72 },
  { id: 6, enemy: 80, add: 62, bossEn: 'War Machine', bossAr: 'آلة الحرب', sky: 0xe4b27a, grass: 0x8a7047 },
  { id: 7, enemy: 102, add: 80, bossEn: 'The Warden', bossAr: 'السجان', sky: 0x9ac5d8, grass: 0x3d714a },
  { id: 8, enemy: 128, add: 100, bossEn: 'Dark General', bossAr: 'الجنرال المظلم', sky: 0x9b9fc6, grass: 0x47566c },
  { id: 9, enemy: 158, add: 125, bossEn: 'The Colossus', bossAr: 'العملاق', sky: 0xe4b27a, grass: 0x8a7047 },
  { id: 10, enemy: 195, add: 155, bossEn: 'The Overlord', bossAr: 'سيد الحرب', sky: 0x9bc5df, grass: 0x39744d },
];

export type CrowdClashUpgradeKey = 'startArmy' | 'gateBonus' | 'coinBoost';

export interface CrowdClashSave {
  highestStage: number;
  totalStars: number;
  coins: number;
  stageStars: Record<string, number>;
  upgrades: Record<CrowdClashUpgradeKey, number>;
}

export const CC_SAVE_KEY = 'adgames_crowd_clash_guest_v1';

export function createInitialCrowdClashSave(): CrowdClashSave {
  return {
    highestStage: 1,
    totalStars: 0,
    coins: 0,
    stageStars: {},
    upgrades: { startArmy: 0, gateBonus: 0, coinBoost: 0 },
  };
}

export function loadCrowdClashSave(): CrowdClashSave {
  const base = createInitialCrowdClashSave();
  try {
    const raw = localStorage.getItem(CC_SAVE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<CrowdClashSave>;
      return {
        highestStage: Math.max(1, Math.min(CC_CAMPAIGN.length, Number(p.highestStage) || 1)),
        totalStars: Math.max(0, Number(p.totalStars) || 0),
        coins: Math.max(0, Number(p.coins) || 0),
        stageStars: p.stageStars && typeof p.stageStars === 'object' ? p.stageStars : {},
        upgrades: {
          startArmy: Math.max(0, Math.min(10, Number(p.upgrades?.startArmy) || 0)),
          gateBonus: Math.max(0, Math.min(10, Number(p.upgrades?.gateBonus) || 0)),
          coinBoost: Math.max(0, Math.min(10, Number(p.upgrades?.coinBoost) || 0)),
        },
      };
    }
    const legacyStage = Number(localStorage.getItem('crowd_clash_stage_v1')) || 1;
    return { ...base, highestStage: Math.max(1, Math.min(CC_CAMPAIGN.length, legacyStage)) };
  } catch {
    return base;
  }
}

export function getCrowdClashUpgradeCost(level: number): number {
  return 60 + level * 85;
}

export const CC_UPGRADE_DEFS: Array<{
  key: CrowdClashUpgradeKey;
  icon: string;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
}> = [
  {
    key: 'startArmy',
    icon: '👥',
    titleEn: 'Starting Squad',
    titleAr: 'جيش البداية',
    descEn: '+3 warriors at the start of every run',
    descAr: '+3 مقاتلين في بداية كل جولة',
  },
  {
    key: 'gateBonus',
    icon: '⚡',
    titleEn: 'Gate Tactics',
    titleAr: 'قوة البوابات',
    descEn: '+2 extra recruits from every + gate',
    descAr: '+2 جنود إضافيين من كل بوابة +',
  },
  {
    key: 'coinBoost',
    icon: '🪙',
    titleEn: 'War Spoils',
    titleAr: 'غنائم المعركة',
    descEn: '+15% gold reward on every castle win',
    descAr: '+15% ذهب إضافي مع كل فوز',
  },
];
