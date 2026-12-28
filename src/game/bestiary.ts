/**
 * Infected field guide: the bestiary behind the roster.
 *
 * Heroes have a roster screen; the infected had nothing, so a player met a
 * bloater by being blown up by one. Every entry here is a kind that actually
 * spawns in the campaign, with the stage and city that introduce it, so the
 * guide can show a locked silhouette and an honest hint instead of a mystery.
 *
 * Discovery is permanent and per player: the first time a kind is faced the
 * entry illuminates and pays a small intel bonus. Nothing here reads game
 * state, so the guide and the engine share one source for "what is this thing".
 */

import { CITIES } from './cities';
import type { TacticalEnemyKind } from './tacticalDirector';

/** Every kind the campaign spawns, in the order the campaign introduces them. */
export type InfectedId =
  | TacticalEnemyKind
  | 'ravager'
  | 'acid_matriarch'
  | 'armored_juggernaut';

export interface InfectedEntry {
  id: InfectedId;
  nameEn: string;
  nameAr: string;
  /** The stage the kind first appears on. Also the city that debuts it. */
  stage: number;
  /** 0-5, drawn as bars in the guide. */
  armor: number;
  speed: number;
  skillsEn: string[];
  skillsAr: string[];
  counterEn: string;
  counterAr: string;
}

/** Paid once per kind, the first time it is faced. Small on purpose: intel, not income. */
export const INTEL_GOLD = 25;

export const BESTIARY: readonly InfectedEntry[] = [
  {
    id: 'walker',
    nameEn: 'Walker',
    nameAr: 'الماشي',
    stage: 1,
    armor: 1,
    speed: 1,
    skillsEn: ['Shambles in a straight line', 'Ignores everything but the barricade'],
    skillsAr: ['بيمشي على خط واحد', 'مش بيشوف غير السد'],
    counterEn: 'Any weapon. Body shots are enough.',
    counterAr: 'أي سلاح. طلقة في الجسم تكفي.',
  },
  {
    id: 'runner',
    nameEn: 'Runner',
    nameAr: 'الجري',
    stage: 2,
    armor: 1,
    speed: 4,
    skillsEn: ['Sprints the last stretch', 'Closes gaps while you reload'],
    skillsAr: ['بيجري آخر مسافة', 'بيقرّب وانت بتمون'],
    counterEn: 'Fire early and keep the lane clear. SMG spread covers the sprint.',
    counterAr: 'اضرب بدري وسيب قدامك مساحة. رشاش بيغطي الجري.',
  },
  {
    id: 'shielder',
    nameEn: 'Shielder',
    nameAr: 'حامل الدرع',
    stage: 3,
    armor: 4,
    speed: 2,
    skillsEn: ['Frontal deflect plate', 'Screens the row behind it'],
    skillsAr: ['درع بيدفع الطلق من قدام', 'بيحمي الصف اللي وراه'],
    counterEn: 'Flank it or strip the plate with sustained fire before the row behind.',
    counterAr: 'لفه من الجنب أو اكسر الدرع بضرب متواصل قبل الصف اللي وراه.',
  },
  {
    id: 'spitter',
    nameEn: 'Spitter',
    nameAr: 'الباصق',
    stage: 3,
    armor: 1,
    speed: 2,
    skillsEn: ['Acid pool on the road', 'Casts from behind the front line'],
    skillsAr: ['بيحط بركة حمض على الطريق', 'بيرمي من ورا الصف الأول'],
    counterEn: 'Break the front line first, then punish it while it winds up.',
    counterAr: 'اكسر الصف الأول الأول، وبعدين اضربه وهو بيحضّر.',
  },
  {
    id: 'charger',
    nameEn: 'Charger',
    nameAr: 'الهايج',
    stage: 4,
    armor: 2,
    speed: 5,
    skillsEn: ['Wind-up dash', 'Knocks the barricade back on impact'],
    skillsAr: ['بياخد نفس وبعدين ينطلق', 'بيزق السد لورا لما يخبط'],
    counterEn: 'Hit it during the wind-up. Dodge core buys you the second.',
    counterAr: 'اضربه وهو بياخد النفس. الدودج بيديك الثانية دي.',
  },
  {
    id: 'bloater',
    nameEn: 'Bloater',
    nameAr: 'المنفوخ',
    stage: 5,
    armor: 2,
    speed: 1,
    skillsEn: ['Death blast on the road', 'Leaves a damaging stain'],
    skillsAr: ['انفجار لما يموت', 'بيسيب بقعة مؤذية'],
    counterEn: 'Kill it at range and away from your lane. Never let it reach the barricade.',
    counterAr: 'اقتله من بعيد وبرّه مسارك. متسيبهوش يوصل للسد.',
  },
  {
    id: 'brute',
    nameEn: 'Brute',
    nameAr: 'الوحش',
    stage: 7,
    armor: 4,
    speed: 2,
    skillsEn: ['High HP wall', 'Absorbs a full magazine'],
    skillsAr: ['دم كتير', 'بيشرب مخزن كامل'],
    counterEn: 'Shotgun up close or sniper for the weak point. Do not waste SMG ammo.',
    counterAr: 'شوزن من قريب أو قناصة على نقطة الضعف. متضيعش رصاص الرشاش.',
  },
  {
    id: 'ravager',
    nameEn: 'Ravager',
    nameAr: 'المتوحش',
    stage: 9,
    armor: 3,
    speed: 4,
    skillsEn: ['Charges in packs', 'Tears through a thin barricade'],
    skillsAr: ['بيهجم في مجموعات', 'بيقطع السد الضعيف'],
    counterEn: 'Thin the pack before it reaches you. Area damage first.',
    counterAr: 'قلل العدد قبل ما يوصل. الضرر الجماعي الأول.',
  },
  {
    id: 'acid_matriarch',
    nameEn: 'Acid Matriarch',
    nameAr: 'أم الحمض',
    stage: 11,
    armor: 3,
    speed: 2,
    skillsEn: ['Spawns spitters', 'Lays a wide acid field'],
    skillsAr: ['بتطلّع باصقين', 'بتحط حمض على مساحة واسعة'],
    counterEn: 'Kill the brood first or the field never clears. Sniper for the body.',
    counterAr: 'اقتل الصغار الأول وإلا الأرض مش هتفضى. قناصة على الجسم.',
  },
  {
    id: 'armored_juggernaut',
    nameEn: 'Armored Juggernaut',
    nameAr: 'المدرع الثقيل',
    stage: 13,
    armor: 5,
    speed: 2,
    skillsEn: ['Full plate, front and back', 'Ignores knockback'],
    skillsAr: ['مدرع من قدام وورا', 'مش بيتزق'],
    counterEn: 'Piercing rounds or explosive barrels. Small arms bounce.',
    counterAr: 'رصاص خارق أو براميل متفجرة. الرصاص العادي بيرتد.',
  },
];

export function bestiaryEntry(id: string): InfectedEntry | undefined {
  return BESTIARY.find((entry) => entry.id === id);
}

/** Where to find it, in the words a locked card shows. */
export function bestiaryUnlockHint(entry: InfectedEntry): { en: string; ar: string } {
  const city = CITIES.find((c) => c.stage === entry.stage);
  const placeEn = city ? city.nameEn : `Stage ${entry.stage}`;
  const placeAr = city ? city.nameAr : `المرحلة ${entry.stage}`;
  return {
    en: `Encounter in Stage ${entry.stage} — ${placeEn}`,
    ar: `هتلاقيه في المرحلة ${entry.stage} — ${placeAr}`,
  };
}

export interface DiscoveryResult {
  discovered: string[];
  isNew: boolean;
  gold: number;
}

/**
 * Record one encounter. A kind pays its intel bonus once and only once, and an
 * unknown id changes nothing, so a bad save can never inflate the guide or gold.
 */
export function recordDiscovery(discovered: readonly string[] | undefined, id: string): DiscoveryResult {
  const known = (discovered ?? []).filter((entry) => !!bestiaryEntry(entry));
  if (!bestiaryEntry(id) || known.includes(id)) {
    return { discovered: known, isNew: false, gold: 0 };
  }
  return { discovered: [...known, id], isNew: true, gold: INTEL_GOLD };
}

export interface BestiaryProgress {
  found: number;
  total: number;
  percent: number;
}

export function bestiaryProgress(discovered: readonly string[] | undefined): BestiaryProgress {
  const found = new Set((discovered ?? []).filter((id) => !!bestiaryEntry(id))).size;
  const total = BESTIARY.length;
  return { found, total, percent: total === 0 ? 0 : Math.round((found / total) * 100) };
}

/** Every entry the guide shows, discovered ones lit and the rest as locked hints. */
export function bestiaryCards(discovered: readonly string[] | undefined) {
  const seen = new Set(discovered ?? []);
  return BESTIARY.map((entry) => ({
    entry,
    discovered: seen.has(entry.id),
    hint: bestiaryUnlockHint(entry),
  }));
}
