import { CITIES, findCityForCampaignStage } from './cities';
import type {
  BattlePassTier,
  DailyMissionDef,
  DailyStreakReward,
  Lang,
  PerkDef,
  PerkId,
} from '../shared/data/platformData';
import {
  DAILY_STREAK_REWARDS,
  getTodayDateKey,
  getUpgradeCost,
  getYesterdayDateKey,
} from '../shared/data/platformData';

export type HeroId = 'marcus' | 'elena' | 'tarek' | 'sara' | 'nour';
export type WeaponId = 'ar_m4' | 'smg_mp5' | 'sg_m870' | 'sr_m24';
export {
  DAILY_STREAK_REWARDS,
  getTodayDateKey,
  getUpgradeCost,
  getYesterdayDateKey,
  type BattlePassTier,
  type DailyMissionDef,
  type DailyStreakReward,
  type Lang,
  type PerkDef,
  type PerkId,
};

export interface HeroDef {
  id: HeroId;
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
  suitColor: number;
  armorColor: number;
  skinTone: number;
  visorColor: number;
}

export interface WeaponDef {
  id: WeaponId;
  nameAr: string;
  nameEn: string;
  classAr: string;
  classEn: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  baseDamage: number;
  fireRate: number;
  pellets: number;
  spread: number;
  pierce: number;
  knockback: number; // only heavy weapons/explosions apply subtle capped knockback
  critChance: number;
  critMult: number;
  range: number;
  unlockCost: number;
  color: number;
  accentHex: string;
  soundType: 'ar' | 'smg' | 'shotgun' | 'sniper';
}

export interface ChapterTheme {
  id: number;
  nameAr: string;
  nameEn: string;
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  ambientHex: number;
  ambientIntensity: number;
  sunHex: number;
  sunIntensity: number;
  roadTint: string;
  hasFlashlight: boolean;
  bossNameAr: string;
  bossNameEn: string;
}

export interface StageDef {
  stage: number;
  /** The campaign chapter this stage belongs to. Chapter 1 is the whole of Africa (stages 1-15). */
  chapterId: number;
  /** The visual act: five stages share a palette, a road set and a boss. `ceil(stage / 5)`. */
  actId: number;
  durationSec: number;
  zombieCount: number;
  zombieHpScale: number;
  zombieSpeedScale: number;
  hasBoss: boolean;
  isChapterBoss: boolean;
  rewardGold: number;
  rewardBpXp: number;
  titleAr: string;
  titleEn: string;
}

export const HEROES: HeroDef[] = [
  {
    id: 'marcus',
    nameAr: 'القائد ماركوس',
    nameEn: 'Commander Marcus',
    roleAr: 'هجوم متوازن',
    roleEn: 'Tactical Assault',
    ultimateAr: 'قصف جوي تكتيكي',
    ultimateEn: 'Airstrike Barrage',
    ultimateDescAr: 'يمطر المسار بـ 6 قذائف متفجرة تدمر الحشود والزعماء',
    ultimateDescEn: 'Calls 6 explosive mortar shells sweeping the entire highway',
    baseHp: 120,
    damageBonus: 1.0,
    critBonus: 0.08,
    moveSpeed: 10.5,
    unlockCost: 0,
    unlockStage: 1,
    accentColor: '#f59e0b',
    suitColor: 0x3b4739,
    armorColor: 0x1e242b,
    skinTone: 0xd29c76,
    visorColor: 0xf59e0b,
  },
  {
    id: 'elena',
    nameAr: 'القناصة إيلينا',
    nameEn: 'Recon Elena',
    roleAr: 'دقة وضربات حرجة',
    roleEn: 'Precision Recon',
    ultimateAr: 'تركيز زمني (Bullet Time)',
    ultimateEn: 'Bullet Time Focus',
    ultimateDescAr: 'يبطئ الزومبي 65% ويجعل كل طلقاتك حرجة لمدة 6 ثوانٍ',
    ultimateDescEn: 'Slows zombies by 65% and grants 100% critical hits for 6s',
    baseHp: 110,
    damageBonus: 1.12,
    critBonus: 0.2,
    moveSpeed: 12.0,
    unlockCost: 750,
    unlockStage: 2,
    accentColor: '#38bdf8',
    suitColor: 0x243447,
    armorColor: 0x111827,
    skinTone: 0xe4b898,
    visorColor: 0x38bdf8,
  },
  {
    id: 'tarek',
    nameAr: 'تاريك المدرّع',
    nameEn: 'Heavy Tarek',
    roleAr: 'اقتحام ودرع ثقيل',
    roleEn: 'Heavy Juggernaut',
    ultimateAr: 'مدفع أوفردرايف + درع',
    ultimateEn: 'Overdrive Minigun',
    ultimateDescAr: 'يضاعف سرعة الإطلاق 2.6x مع درع يمتص 75% من الضرر لمدة 6 ثوانٍ',
    ultimateDescEn: '2.6x fire rate overdrive with a 75% damage shield for 6s',
    baseHp: 185,
    damageBonus: 1.12,
    critBonus: 0.06,
    moveSpeed: 9.8,
    unlockCost: 1600,
    unlockStage: 5,
    accentColor: '#ef4444',
    suitColor: 0x4b2c2c,
    armorColor: 0x1c1917,
    skinTone: 0xb9825c,
    visorColor: 0xef4444,
  },
  {
    id: 'sara',
    nameAr: 'سارة التكتيكية',
    nameEn: 'Tech-Medic Sara',
    roleAr: 'دعم ودرون قتالي',
    roleEn: 'Combat Tech & Medic',
    ultimateAr: 'درون ليزر + شفاء',
    ultimateEn: 'Drone Strike & Heal',
    ultimateDescAr: 'تستعيد 45% من الصحة وتستدعي درون هجومي ومجند إضافي',
    ultimateDescEn: 'Restores 45% HP, deploys an attack drone, and calls +1 squadmate',
    baseHp: 135,
    damageBonus: 1.08,
    critBonus: 0.12,
    moveSpeed: 11.4,
    unlockCost: 2600,
    unlockStage: 8,
    accentColor: '#10b981',
    suitColor: 0x1d3b38,
    armorColor: 0x132026,
    skinTone: 0xd9a682,
    visorColor: 0x10b981,
  },
  {
    id: 'nour',
    nameAr: 'نور المتفجرات',
    nameEn: 'Demolitions Nour',
    roleAr: 'تفجيرات',
    roleEn: 'Demolitions',
    ultimateAr: 'موجة حرارية',
    ultimateEn: 'Thermobaric Sweep',
    ultimateDescAr: '3 شحنات حرارية (كل 1.4ث) بضرر 90 ونصف قطر 2.2 مع حرق 35% لمدة ثانيتين',
    ultimateDescEn: '3 thermobaric charges 1.4s apart (90 dmg, 2.2u radius) igniting 35% burn for 2s',
    baseHp: 145,
    damageBonus: 1.05,
    critBonus: 0.1,
    moveSpeed: 10.8,
    unlockCost: 3800,
    unlockStage: 11,
    accentColor: '#f97316',
    suitColor: 0x3b2a20,
    armorColor: 0x1c1917,
    skinTone: 0xd9a682,
    visorColor: 0xf97316,
  },
];

export const WEAPONS: WeaponDef[] = [
  {
    id: 'ar_m4',
    nameAr: 'بندقية M4 التكتيكية',
    nameEn: 'M4 Tactical Rifle',
    classAr: 'بندقية هجومية',
    classEn: 'Assault Rifle',
    rarity: 'common',
    baseDamage: 19,
    fireRate: 5.8,
    pellets: 1,
    spread: 0.032,
    pierce: 1,
    knockback: 0,
    critChance: 0.12,
    critMult: 1.75,
    range: 40,
    unlockCost: 0,
    color: 0x3f4652,
    accentHex: '#94a3b8',
    soundType: 'ar',
  },
  {
    id: 'smg_mp5',
    nameAr: 'رشاش Vector-X السريع',
    nameEn: 'Vector-X SMG',
    classAr: 'رشاش خفيف',
    classEn: 'Submachine Gun',
    rarity: 'rare',
    baseDamage: 13.5,
    fireRate: 10.0,
    pellets: 1,
    spread: 0.065,
    pierce: 1,
    knockback: 0,
    critChance: 0.15,
    critMult: 1.7,
    range: 35,
    unlockCost: 900,
    color: 0x2563eb,
    accentHex: '#38bdf8',
    soundType: 'smg',
  },
  {
    id: 'sg_m870',
    nameAr: 'شوتجن M870 القتالي',
    nameEn: 'M870 Breacher',
    classAr: 'شوتجن اقتحام',
    classEn: 'Combat Shotgun',
    rarity: 'epic',
    baseDamage: 22,
    fireRate: 2.15,
    pellets: 5,
    spread: 0.24,
    pierce: 1,
    knockback: 0.42,
    critChance: 0.17,
    critMult: 1.9,
    range: 27,
    unlockCost: 2400,
    color: 0x9333ea,
    accentHex: '#c084fc',
    soundType: 'shotgun',
  },
  {
    id: 'sr_m24',
    nameAr: 'قناصة M24 الخارقة',
    nameEn: 'M24 Piercer DMR',
    classAr: 'قناصة خارقة',
    classEn: 'Piercing Marksman',
    rarity: 'legendary',
    baseDamage: 74,
    fireRate: 1.85,
    pellets: 1,
    spread: 0.008,
    pierce: 3,
    knockback: 0.28,
    critChance: 0.28,
    critMult: 2.2,
    range: 50,
    unlockCost: 5500,
    color: 0xd97706,
    accentHex: '#fbbf24',
    soundType: 'sniper',
  },
];

export const CHAPTERS: ChapterTheme[] = [
  {
    id: 1,
    nameAr: 'الفصل 1: الطريق السريع',
    nameEn: 'Ch 1: Highway Outbreak',
    skyHex: 0x3b4860,
    fogHex: 0x5c4742,
    fogDensity: 0.0115,
    ambientHex: 0xffe0c2,
    ambientIntensity: 0.95,
    sunHex: 0xffc082,
    sunIntensity: 2.35,
    roadTint: '#363b45',
    hasFlashlight: false,
    bossNameAr: 'المدمّر المتوحش (RAVAGER)',
    bossNameEn: 'BRUTE RAVAGER',
  },
  {
    id: 2,
    nameAr: 'الفصل 2: وسط المدينة',
    nameEn: 'Ch 2: Ruined Downtown',
    skyHex: 0x16243b,
    fogHex: 0x182942,
    fogDensity: 0.0125,
    ambientHex: 0xb2d8f7,
    ambientIntensity: 0.88,
    sunHex: 0xd8ecff,
    sunIntensity: 1.95,
    roadTint: '#252e3b',
    hasFlashlight: false,
    bossNameAr: 'ملكة السموم (ACID MATRIARCH)',
    bossNameEn: 'ACID MATRIARCH',
  },
  {
    id: 3,
    nameAr: 'الفصل 3: أنفاق الحجر الصحي',
    nameEn: 'Ch 3: Quarantine Tunnels',
    skyHex: 0x111722,
    fogHex: 0x131a26,
    fogDensity: 0.0155,
    ambientHex: 0x8aa8cf,
    ambientIntensity: 0.68,
    sunHex: 0xff8577,
    sunIntensity: 1.45,
    roadTint: '#1f2530',
    hasFlashlight: true,
    bossNameAr: 'المدرّع الجبار (JUGGERNAUT)',
    bossNameEn: 'ARMORED JUGGERNAUT',
  },
];

export const STAGES: StageDef[] = Array.from({ length: 15 }, (_, idx) => {
  const stage = idx + 1;
  // Two questions used to share one field, which is how a stage-12 Kampala ended up in "chapter
  // three": the campaign chapter (always 1 for this release) and the visual act (1..3).
  const chapterId = 1;
  const actId = Math.ceil(stage / 5);
  const inChapter = ((stage - 1) % 5) + 1;
  const city = findCityForCampaignStage(stage);
  if (city) {
    const isChapterBoss = city.boss === 'liberation';
    return {
      stage: city.stage,
      chapterId,
      actId,
      durationSec: city.durationSec,
      zombieCount: city.zombieCount,
      zombieHpScale: city.hpScale,
      zombieSpeedScale: city.speedScale,
      hasBoss: city.boss !== 'none',
      isChapterBoss,
      rewardGold: city.goldReward,
      rewardBpXp: 90 + stage * 20,
      titleAr: city.nameAr,
      titleEn: city.nameEn,
    };
  }
  const isChapterBoss = inChapter === 5;
  const hasBoss = isChapterBoss || inChapter === 3;
  return {
    stage,
    chapterId,
    actId,
    durationSec: 42 + inChapter * 5,
    zombieCount: 28 + stage * 5,
    zombieHpScale: Number(Math.pow(1.075, stage - 1).toFixed(3)),
    zombieSpeedScale: Number((1 + (stage - 1) * 0.022).toFixed(3)),
    hasBoss,
    isChapterBoss,
    rewardGold: 65 + stage * 22 + (isChapterBoss ? 120 : 0),
    rewardBpXp: 90 + stage * 20,
    titleAr: isChapterBoss
      ? `المرحلة ${stage} — مواجهة الزعيم`
      : `المرحلة ${stage} — القطاع ${inChapter}`,
    titleEn: isChapterBoss
      ? `Stage ${stage} — Boss Stand`
      : `Stage ${stage} — Sector ${inChapter}`,
  };
});

export { CITIES };

export const BATTLE_PASS_TIERS: BattlePassTier[] = [
  { tier: 1, xpRequired: 250, rewardType: 'gold', rewardValue: 150, labelAr: '150 ذهب', labelEn: '150 Gold' },
  { tier: 2, xpRequired: 600, rewardType: 'gold', rewardValue: 220, labelAr: '220 ذهب', labelEn: '220 Gold' },
  { tier: 3, xpRequired: 1050, rewardType: 'gold', rewardValue: 300, labelAr: '300 ذهب', labelEn: '300 Gold' },
  { tier: 4, xpRequired: 1600, rewardType: 'weapon', rewardValue: 'smg_mp5', labelAr: 'رشاش Vector-X', labelEn: 'Vector-X SMG' },
  { tier: 5, xpRequired: 2250, rewardType: 'gold', rewardValue: 400, labelAr: '400 ذهب', labelEn: '400 Gold' },
  { tier: 6, xpRequired: 3000, rewardType: 'gold', rewardValue: 500, labelAr: '500 ذهب', labelEn: '500 Gold' },
  { tier: 7, xpRequired: 3900, rewardType: 'gold', rewardValue: 650, labelAr: '650 ذهب', labelEn: '650 Gold' },
  { tier: 8, xpRequired: 4950, rewardType: 'hero', rewardValue: 'elena', labelAr: 'القناصة إيلينا', labelEn: 'Recon Elena' },
  { tier: 9, xpRequired: 6150, rewardType: 'gold', rewardValue: 850, labelAr: '850 ذهب', labelEn: '850 Gold' },
  { tier: 10, xpRequired: 7500, rewardType: 'gold', rewardValue: 1200, labelAr: '1,200 ذهب', labelEn: '1,200 Gold' },
];

export interface MissionDef {
  id: string;
  titleEn: string;
  titleAr: string;
  target: number;
  kind: 'kills' | 'stage' | 'upgrades' | 'squad' | 'endless' | 'stars' | 'unlocks';
  rewardGold: number;
  rewardBpXp: number;
}

export const MISSIONS: MissionDef[] = [
  {
    id: 'm_kills_25',
    titleEn: 'Eliminate 25 Zombies',
    titleAr: 'اقضِ على 25 زومبي',
    target: 25,
    kind: 'kills',
    rewardGold: 80,
    rewardBpXp: 50,
  },
  {
    id: 'm_stage_1',
    titleEn: 'Clear Campaign Stage 1',
    titleAr: 'أكمل المرحلة 1 في الحملة',
    target: 2,
    kind: 'stage',
    rewardGold: 100,
    rewardBpXp: 65,
  },
  {
    id: 'm_upgrade_1',
    titleEn: 'Upgrade Any Hero or Weapon',
    titleAr: 'رقِّ أي بطل أو سلاح',
    target: 1,
    kind: 'upgrades',
    rewardGold: 90,
    rewardBpXp: 60,
  },
  {
    id: 'm_squad_3',
    titleEn: 'Build a 3× Squad in a Run',
    titleAr: 'كوّن فرقة 3× داخل القتال',
    target: 3,
    kind: 'squad',
    rewardGold: 100,
    rewardBpXp: 65,
  },
  {
    id: 'm_kills_100',
    titleEn: 'Eliminate 100 Zombies',
    titleAr: 'اقضِ على 100 زومبي',
    target: 100,
    kind: 'kills',
    rewardGold: 140,
    rewardBpXp: 90,
  },
  {
    id: 'm_endless_2',
    titleEn: 'Reach Wave 2 in Endless Mode',
    titleAr: 'اوصل للموجة 2 في وضع الموجات',
    target: 2,
    kind: 'endless',
    rewardGold: 120,
    rewardBpXp: 80,
  },
  {
    id: 'm_stage_3',
    titleEn: 'Defeat the Stage 3 Boss',
    titleAr: 'اهزم زعيم المرحلة 3',
    target: 4,
    kind: 'stage',
    rewardGold: 190,
    rewardBpXp: 115,
  },
  {
    id: 'm_stars_6',
    titleEn: 'Earn 6 Campaign Stars',
    titleAr: 'اجمع 6 نجوم من المراحل',
    target: 6,
    kind: 'stars',
    rewardGold: 165,
    rewardBpXp: 100,
  },
  {
    id: 'm_unlock_1',
    titleEn: 'Unlock a New Hero or Weapon',
    titleAr: 'افتح بطل أو سلاح جديد',
    target: 3,
    kind: 'unlocks',
    rewardGold: 175,
    rewardBpXp: 95,
  },
  {
    id: 'm_kills_300',
    titleEn: 'Eliminate 300 Zombies',
    titleAr: 'اقضِ على 300 زومبي',
    target: 300,
    kind: 'kills',
    rewardGold: 280,
    rewardBpXp: 165,
  },
];

export function getHeroById(id: HeroId): HeroDef {
  return HEROES.find((h) => h.id === id) || HEROES[0];
}

export function getWeaponById(id: WeaponId): WeaponDef {
  return WEAPONS.find((w) => w.id === id) || WEAPONS[0];
}

export function getChapterById(id: number): ChapterTheme {
  return CHAPTERS.find((c) => c.id === id) || CHAPTERS[0];
}

export function getEffectiveWeaponDamage(weapon: WeaponDef, level: number): number {
  return Math.round(weapon.baseDamage * (1 + (level - 1) * 0.22));
}

export function getEffectiveHeroHp(hero: HeroDef, level: number): number {
  return Math.round(hero.baseHp * (1 + (level - 1) * 0.12));
}

export function getEffectiveHeroDamageMult(hero: HeroDef, level: number): number {
  return Number((hero.damageBonus * (1 + (level - 1) * 0.08)).toFixed(2));
}

// ---------------------------------------------------------------------------
// In-Run Roguelike Perks
// ---------------------------------------------------------------------------
export const PERKS: PerkDef[] = [
  {
    id: 'incendiary',
    icon: '🔥',
    accent: '#f97316',
    titleEn: 'Incendiary Rounds',
    titleAr: 'رصاص حارق',
    descEn: 'Bullets ignite zombies for +35% burn damage over 2s',
    descAr: 'الطلقات تشعل الزومبي بضرر حرق إضافي +35% لمدة ثانيتين',
  },
  {
    id: 'ricochet',
    icon: '⚡',
    accent: '#38bdf8',
    titleEn: 'Chain Ricochet',
    titleAr: 'ارتداد كهربائي',
    descEn: 'Shots bounce to a nearby zombie for 65% damage',
    descAr: 'الطلقات ترتد تلقائياً لأقرب زومبي بـ 65% من الضرر',
  },
  {
    id: 'vampiric',
    icon: '❤️‍🔥',
    accent: '#ef4444',
    titleEn: 'Combat Siphon',
    titleAr: 'امتصاص قتالي',
    descEn: 'Restore +4 HP every 5 zombie eliminations',
    descAr: 'استعادة +4 صحة مع كل 5 قتلات للزومبي',
  },
  {
    id: 'overclock',
    icon: '⚙️',
    accent: '#fbbf24',
    titleEn: 'Trigger Overclock',
    titleAr: 'تسريع الإطلاق',
    descEn: '+28% fire rate & +12% critical hit chance this run',
    descAr: '+28% سرعة إطلاق و+12% فرصة ضربة حرجة طوال الجولة',
  },
  {
    id: 'drone',
    icon: '🤖',
    accent: '#10b981',
    titleEn: 'Tactical Drone',
    titleAr: 'درون قتالي',
    descEn: 'Deploy a hovering laser drone that auto-targets zombies',
    descAr: 'استدعاء درون ليزر طائر يطلق النار تلقائياً على الزومبي',
  },
  {
    id: 'aegis',
    icon: '🛡️',
    accent: '#a855f7',
    titleEn: 'Aegis Shield',
    titleAr: 'درع إيجيس',
    descEn: '+25% max HP & instantly restore 35% health',
    descAr: '+25% أقصى صحة واستعادة 35% من الصحة فوراً',
  },
];

// ---------------------------------------------------------------------------
// Rotating Daily Missions (Last Stand)
// ---------------------------------------------------------------------------
export const DAILY_MISSIONS: DailyMissionDef[] = [
  {
    id: 'd_runs_2',
    titleEn: 'Daily: Play 2 Runs',
    titleAr: 'يومي: العب جولتين',
    target: 2,
    kind: 'runs',
    rewardGold: 90,
    rewardBpXp: 60,
  },
  {
    id: 'd_kills_40',
    titleEn: 'Daily: Eliminate 40 Zombies',
    titleAr: 'يومي: اقضِ على 40 زومبي',
    target: 40,
    kind: 'kills',
    rewardGold: 110,
    rewardBpXp: 70,
  },
  {
    id: 'd_boss_1',
    titleEn: 'Daily: Defeat 1 Boss',
    titleAr: 'يومي: اهزم زعيم واحد',
    target: 1,
    kind: 'boss',
    rewardGold: 150,
    rewardBpXp: 90,
  },
];
