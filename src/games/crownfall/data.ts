import type { CfHeroId, CfWeaponId } from '../../firebase';
import type { BattlePassTier, DailyMissionDef, Lang, PerkDef } from '../../shared/data/platformData';
import type { CfRangedTowerKind } from './CrownfallTactics';
import { CF_STAGE_TOWERS } from './stageTowers';

export type { CfHeroId, CfWeaponId, Lang };

export interface CfHeroDef {
  id: CfHeroId;
  modelKey: 'marcus' | 'elena' | 'tarek' | 'sara';
  nameAr: string;
  nameEn: string;
  roleAr: string;
  roleEn: string;
  ultimateAr: string;
  ultimateEn: string;
  ultimateDescAr: string;
  ultimateDescEn: string;
  baseHp: number;
  damageBonus: number;
  critBonus: number;
  moveSpeed: number;
  unlockCost: number;
  unlockStage: number;
  accentColor: string;
  capeColor: number;
  crownColor: number;
}

export interface CfWeaponDef {
  id: CfWeaponId;
  nameAr: string;
  nameEn: string;
  classAr: string;
  classEn: string;
  baseDamage: number;
  fireRate: number;
  arrows: number;
  spread: number;
  pierce: number;
  critChance: number;
  range: number;
  unlockCost: number;
  color: number;
  accentHex: string;
}

export interface CfKingdomTheme {
  id: number;
  nameAr: string;
  nameEn: string;
  skyHex: number;
  groundHex: number;
  roadHex: number;
  bossNameAr: string;
  bossNameEn: string;
}

export interface CfStageDef {
  stage: number;
  chapterId: number;
  waves: number;
  enemySpeedScale: number;
  startingCoins: number;
  hasBoss: boolean;
  isChapterBoss: boolean;
  rewardGold: number;
  rewardBpXp: number;
  titleAr: string;
  titleEn: string;
  /**
   * The towers this level hands the player. The player never picks from a menu any more:
   * the stage decides, so a level that sends flyers always offers anti-air towers.
   */
  towerRoster: CfRangedTowerKind[];
  /** Level sends flying raiders, which only air-capable towers engage well. */
  airWaves: boolean;
}

export interface CfMissionDef {
  id: string;
  titleEn: string;
  titleAr: string;
  target: number;
  kind: 'kills' | 'stage' | 'upgrades' | 'towers' | 'endless' | 'stars' | 'unlocks';
  rewardGold: number;
  rewardBpXp: number;
}

export const CF_HEROES: CfHeroDef[] = [
  {
    id: 'arthur',
    modelKey: 'marcus',
    nameAr: 'الملك آرثر',
    nameEn: 'King Arthur',
    roleAr: 'ملك متوازن',
    roleEn: 'Royal Commander',
    ultimateAr: 'عاصفة السهام الذهبية',
    ultimateEn: 'Golden Arrow Storm',
    ultimateDescAr: 'يمطر ساحة المعركة بـ 12 سهماً نارياً تدمر الغزاة والزعماء',
    ultimateDescEn: 'Rains 12 flaming royal arrows across all raiders & bosses',
    baseHp: 140,
    damageBonus: 1.0,
    critBonus: 0.1,
    moveSpeed: 9.2,
    unlockCost: 0,
    unlockStage: 1,
    accentColor: '#fbbf24',
    capeColor: 0x1d4ed8,
    crownColor: 0xfbbf24,
  },
  {
    id: 'lyra',
    modelKey: 'elena',
    nameAr: 'الصيادة ليرا',
    nameEn: 'Ranger Lyra',
    roleAr: 'دقة وسرعة جليدية',
    roleEn: 'Frost Marksman',
    ultimateAr: 'وابل الجليد القاتل',
    ultimateEn: 'Frostbite Volley',
    ultimateDescAr: 'يجمد كل الأعداء 70% أبطأ مع 100% ضربات حرجة لمدة 6 ثوانٍ',
    ultimateDescEn: 'Slows all raiders by 70% with 100% crit arrows for 6s',
    baseHp: 125,
    damageBonus: 1.14,
    critBonus: 0.22,
    moveSpeed: 10.6,
    unlockCost: 1400,
    unlockStage: 2,
    accentColor: '#38bdf8',
    capeColor: 0x0284c7,
    crownColor: 0x7dd3fc,
  },
  {
    id: 'magnus',
    modelKey: 'tarek',
    nameAr: 'الفارس ماجنوس',
    nameEn: 'Paladin Magnus',
    roleAr: 'قائد الفرسان والدرع',
    roleEn: 'Iron Paladin',
    ultimateAr: 'نداء الحرس الملكي',
    ultimateEn: 'Royal Vanguard',
    ultimateDescAr: 'يستدعي 4 فرسان مدرّعين فوراً ويرمم 30% من صحة القلعة',
    ultimateDescEn: 'Summons 4 elite knights immediately & repairs 30% Keep HP',
    baseHp: 190,
    damageBonus: 1.1,
    critBonus: 0.08,
    moveSpeed: 8.6,
    unlockCost: 3400,
    unlockStage: 5,
    accentColor: '#ef4444',
    capeColor: 0xb91c1c,
    crownColor: 0xf97316,
  },
  {
    id: 'selene',
    modelKey: 'sara',
    nameAr: 'الساحرة سيلين',
    nameEn: 'Arcane Selene',
    roleAr: 'سحر وتعزيز الأبراج',
    roleEn: 'Arcane Archmage',
    ultimateAr: 'انفجار النور السماوي',
    ultimateEn: 'Solar Nova',
    ultimateDescAr: 'صاعقة مدمرة لكل الأعداء وتضاعف سرعة أبراجك لمدة 7 ثوانٍ',
    ultimateDescEn: 'Blasts all raiders & doubles your tower fire rate for 7s',
    baseHp: 135,
    damageBonus: 1.18,
    critBonus: 0.16,
    moveSpeed: 9.8,
    unlockCost: 6500,
    unlockStage: 8,
    accentColor: '#10b981',
    capeColor: 0x059669,
    crownColor: 0x34d399,
  },
];

export const CF_WEAPONS: CfWeaponDef[] = [
  {
    id: 'bow_royal',
    nameAr: 'القوس الملكي',
    nameEn: 'Royal Longbow',
    classAr: 'قوس متوازن',
    classEn: 'Longbow',
    baseDamage: 24,
    fireRate: 3.1,
    arrows: 1,
    spread: 0.03,
    pierce: 1,
    critChance: 0.12,
    range: 13.5,
    unlockCost: 0,
    color: 0xd97706,
    accentHex: '#fbbf24',
  },
  {
    id: 'xbow_rapid',
    nameAr: 'قوس النشاب السريع',
    nameEn: 'Swift Crossbow',
    classAr: 'نشاب آلي',
    classEn: 'Repeating Crossbow',
    baseDamage: 16,
    fireRate: 5.4,
    arrows: 1,
    spread: 0.05,
    pierce: 1,
    critChance: 0.16,
    range: 12.8,
    unlockCost: 900,
    color: 0x0284c7,
    accentHex: '#38bdf8',
  },
  {
    id: 'warbow_tri',
    nameAr: 'قوس الحرب الثلاثي',
    nameEn: 'Triple Warbow',
    classAr: 'قوس متعدد السهام',
    classEn: 'Multi-Shot Bow',
    baseDamage: 19,
    fireRate: 2.35,
    arrows: 3,
    spread: 0.22,
    pierce: 1,
    critChance: 0.18,
    range: 13.0,
    unlockCost: 2400,
    color: 0x9333ea,
    accentHex: '#c084fc',
  },
  {
    id: 'ballista_dragon',
    nameAr: 'منجنيق التنين اليدوي',
    nameEn: 'Dragon Ballista',
    classAr: 'قوس أسطوري خارق',
    classEn: 'Piercing Ballista',
    baseDamage: 66,
    fireRate: 1.75,
    arrows: 1,
    spread: 0.01,
    pierce: 3,
    critChance: 0.28,
    range: 16.0,
    unlockCost: 5500,
    color: 0xdc2626,
    accentHex: '#f87171',
  },
];

export const CF_KINGDOMS: CfKingdomTheme[] = [
  {
    id: 1,
    nameAr: 'المملكة 1: وادي الزمرد',
    nameEn: 'Realm 1: Emerald Keep',
    skyHex: 0x5cc4f5,
    groundHex: 0x4ca64c,
    roadHex: 0xc2b280,
    bossNameAr: 'قائد الغزاة المدرّع',
    bossNameEn: 'IRON RAIDER WARLORD',
  },
  {
    id: 2,
    nameAr: 'المملكة 2: حصن الخريف',
    nameEn: 'Realm 2: Autumn Bastion',
    skyHex: 0x7cb8e8,
    groundHex: 0x9a7b3c,
    roadHex: 0xa89268,
    bossNameAr: 'غول المدقّ الحربي',
    bossNameEn: 'SIEGE RAM OGRE',
  },
  {
    id: 3,
    nameAr: 'المملكة 3: قلعة الأوبسيديان',
    nameEn: 'Realm 3: Obsidian Citadel',
    skyHex: 0x2a3b68,
    groundHex: 0x3b4252,
    roadHex: 0x64748b,
    bossNameAr: 'الإمبراطور المظلم',
    bossNameEn: 'DREAD SOVEREIGN',
  },
];

export const CF_STAGES: CfStageDef[] = Array.from({ length: 15 }, (_, idx) => {
  const stage = idx + 1;
  const chapterId = Math.ceil(stage / 5);
  const inChapter = ((stage - 1) % 5) + 1;
  const isChapterBoss = inChapter === 5;
  const hasBoss = isChapterBoss || inChapter === 3;
  const loadout = CF_STAGE_TOWERS[idx] || CF_STAGE_TOWERS[0];
  return {
    stage,
    chapterId,
    waves: 3 + Math.min(3, Math.floor((stage - 1) / 4)) + (isChapterBoss ? 1 : 0),
    enemySpeedScale: Number((1 + (stage - 1) * 0.015).toFixed(3)),
    startingCoins: 22 + Math.min(40, (stage - 1) * 4),
    hasBoss,
    isChapterBoss,
    rewardGold: 65 + stage * 22 + (isChapterBoss ? 120 : 0),
    rewardBpXp: 90 + stage * 20,
    titleAr: isChapterBoss ? `المرحلة ${stage} — حصار الزعيم` : `المرحلة ${stage} — معركة ${inChapter}`,
    titleEn: isChapterBoss ? `Stage ${stage} — Boss Siege` : `Stage ${stage} — Outpost ${inChapter}`,
    towerRoster: loadout.roster,
    airWaves: loadout.airWaves,
  };
});

export const CF_PASS_TIERS: BattlePassTier[] = [
  { tier: 1, xpRequired: 250, rewardType: 'gold', rewardValue: 150, labelAr: '150 ذهب', labelEn: '150 Gold' },
  { tier: 2, xpRequired: 600, rewardType: 'gold', rewardValue: 220, labelAr: '220 ذهب', labelEn: '220 Gold' },
  { tier: 3, xpRequired: 1050, rewardType: 'gold', rewardValue: 300, labelAr: '300 ذهب', labelEn: '300 Gold' },
  { tier: 4, xpRequired: 1600, rewardType: 'weapon', rewardValue: 'xbow_rapid', labelAr: 'نشاب Swift السريع', labelEn: 'Swift Crossbow' },
  { tier: 5, xpRequired: 2250, rewardType: 'gold', rewardValue: 400, labelAr: '400 ذهب', labelEn: '400 Gold' },
  { tier: 6, xpRequired: 3000, rewardType: 'gold', rewardValue: 500, labelAr: '500 ذهب', labelEn: '500 Gold' },
  { tier: 7, xpRequired: 3900, rewardType: 'gold', rewardValue: 650, labelAr: '650 ذهب', labelEn: '650 Gold' },
  { tier: 8, xpRequired: 4950, rewardType: 'hero', rewardValue: 'lyra', labelAr: 'الصيادة ليرا', labelEn: 'Ranger Lyra' },
  { tier: 9, xpRequired: 6150, rewardType: 'gold', rewardValue: 850, labelAr: '850 ذهب', labelEn: '850 Gold' },
  { tier: 10, xpRequired: 7500, rewardType: 'gold', rewardValue: 1200, labelAr: '1,200 ذهب', labelEn: '1,200 Gold' },
];

export const CF_MISSIONS: CfMissionDef[] = [
  { id: 'cf_kills_25', titleEn: 'Defeat 25 Raiders', titleAr: 'اهزم 25 من الغزاة', target: 25, kind: 'kills', rewardGold: 80, rewardBpXp: 50 },
  { id: 'cf_stage_1', titleEn: 'Defend Stage 1 Keep', titleAr: 'احمِ قلعة المرحلة 1', target: 2, kind: 'stage', rewardGold: 100, rewardBpXp: 65 },
  { id: 'cf_upgrade_1', titleEn: 'Upgrade Any Royal Hero or Bow', titleAr: 'رقِّ أي بطل أو قوس', target: 1, kind: 'upgrades', rewardGold: 90, rewardBpXp: 60 },
  { id: 'cf_towers_4', titleEn: 'Build 4 Structures in 1 Battle', titleAr: 'ابنِ 4 مباني في معركة واحدة', target: 4, kind: 'towers', rewardGold: 110, rewardBpXp: 70 },
  { id: 'cf_kills_100', titleEn: 'Defeat 100 Raiders', titleAr: 'اهزم 100 من الغزاة', target: 100, kind: 'kills', rewardGold: 140, rewardBpXp: 90 },
  { id: 'cf_endless_2', titleEn: 'Reach Wave 2 in Endless Siege', titleAr: 'اوصل للموجة 2 في الحصار اللانهائي', target: 2, kind: 'endless', rewardGold: 120, rewardBpXp: 80 },
  { id: 'cf_stage_3', titleEn: 'Crush the Stage 3 Boss', titleAr: 'اسحق زعيم المرحلة 3', target: 4, kind: 'stage', rewardGold: 190, rewardBpXp: 115 },
  { id: 'cf_stars_6', titleEn: 'Earn 6 Kingdom Stars', titleAr: 'اجمع 6 نجوم ملكية', target: 6, kind: 'stars', rewardGold: 165, rewardBpXp: 100 },
  { id: 'cf_unlock_1', titleEn: 'Unlock a New Hero or Weapon', titleAr: 'افتح بطل أو سلاح جديد', target: 3, kind: 'unlocks', rewardGold: 175, rewardBpXp: 95 },
  { id: 'cf_kills_300', titleEn: 'Defeat 300 Raiders', titleAr: 'اهزم 300 من الغزاة', target: 300, kind: 'kills', rewardGold: 280, rewardBpXp: 165 },
];

export const CF_DAILY_MISSIONS: DailyMissionDef[] = [
  { id: 'd_runs_2', titleEn: 'Daily: Defend 2 Battles', titleAr: 'يومي: العب معركتين', target: 2, kind: 'runs', rewardGold: 90, rewardBpXp: 60 },
  { id: 'd_kills_40', titleEn: 'Daily: Defeat 40 Raiders', titleAr: 'يومي: اهزم 40 من الغزاة', target: 40, kind: 'kills', rewardGold: 110, rewardBpXp: 70 },
  { id: 'd_boss_1', titleEn: 'Daily: Slay 1 Siege Boss', titleAr: 'يومي: اهزم زعيم حصار', target: 1, kind: 'boss', rewardGold: 150, rewardBpXp: 90 },
];

export const CF_PERKS: PerkDef[] = [
  { id: 'incendiary', icon: '🔥', accent: '#f97316', titleEn: 'Flaming Arrows', titleAr: 'سهام مشتعلة', descEn: 'King & Tower arrows deal +35% fire damage', descAr: 'سهام الملك والأبراج تسبب +35% ضرر ناري' },
  { id: 'ricochet', icon: '🪙', accent: '#fbbf24', titleEn: 'Royal Bounty', titleAr: 'غنائم ملكية', descEn: '+45% battle coins from every defeated raider', descAr: '+45% عملات معركة من كل عدو تهزمه' },
  { id: 'overclock', icon: '🏹', accent: '#38bdf8', titleEn: 'Rapid Draw', titleAr: 'رمي فائق السرعة', descEn: '+30% King & Tower attack speed this battle', descAr: '+30% سرعة إطلاق الملك والأبراج طوال المعركة' },
  { id: 'vampiric', icon: '🏰', accent: '#10b981', titleEn: 'Royal Masons', titleAr: 'بناء وترميم', descEn: 'Instantly repair 30% Castle Keep & Wall HP', descAr: 'ترميم 30% من صحة القلعة والسور فوراً' },
  { id: 'drone', icon: '⚔️', accent: '#ef4444', titleEn: 'Royal Guards', titleAr: 'تعزيز الفرسان', descEn: 'Summon 3 veteran knights to hold the front line', descAr: 'استدعاء 3 فرسان أقوياء للدفاع عن الخط الأمامي' },
  { id: 'aegis', icon: '⚡', accent: '#a855f7', titleEn: 'Multi-Volley', titleAr: 'سهام مزدوجة', descEn: 'King fires +1 extra arrow on every attack', descAr: 'الملك يطلق سهماً إضافياً مع كل ضربة' },
];

export function getCfHeroById(id: CfHeroId): CfHeroDef {
  return CF_HEROES.find((h) => h.id === id) || CF_HEROES[0];
}

export function getCfWeaponById(id: CfWeaponId): CfWeaponDef {
  return CF_WEAPONS.find((w) => w.id === id) || CF_WEAPONS[0];
}

export function getCfKingdomById(id: number): CfKingdomTheme {
  return CF_KINGDOMS.find((c) => c.id === id) || CF_KINGDOMS[0];
}

export function getCfUpgradeCost(base: number, level: number): number {
  return Math.round(base * Math.pow(1.28, level - 1));
}

export function getCfEffectiveWeaponDmg(w: CfWeaponDef, level: number): number {
  return Math.round(w.baseDamage * (1 + (level - 1) * 0.18));
}

export function getCfEffectiveHeroHp(h: CfHeroDef, level: number): number {
  return Math.round(h.baseHp * (1 + (level - 1) * 0.12));
}

export function getCfEffectiveHeroDmgMult(h: CfHeroDef, level: number): number {
  return Number((h.damageBonus * (1 + (level - 1) * 0.08)).toFixed(2));
}
