export type StageObjectiveKind = 'kills' | 'squad' | 'survive' | 'boss' | 'combo';

export interface StageObjective {
  kind: StageObjectiveKind;
  target: number;
  titleEn: string;
  titleAr: string;
}

export interface StageObjectiveState {
  kills: number;
  bestSquad: number;
  elapsedSec: number;
  bossKilled: boolean;
  maxCombo: number;
}

export interface StageObjectiveProgress {
  value: number;
  target: number;
  complete: boolean;
}

const OBJECTIVES: Record<number, StageObjective> = {
  1: { kind: 'kills', target: 12, titleEn: 'Clear the infected pack', titleAr: 'اقضِ على 12 زومبي' },
  2: { kind: 'squad', target: 2, titleEn: 'Recruit one squadmate', titleAr: 'كوّن فرقة من جنديين' },
  3: { kind: 'boss', target: 1, titleEn: 'Defeat the Brute Ravager', titleAr: 'اهزم المدمّر المتوحش' },
  4: { kind: 'kills', target: 18, titleEn: 'Thin the downtown horde', titleAr: 'اقضِ على 18 زومبي' },
  5: { kind: 'boss', target: 1, titleEn: 'Defeat the Chapter 1 boss', titleAr: 'اهزم زعيم الفصل الأول' },
  6: { kind: 'combo', target: 8, titleEn: 'Build an 8-kill streak', titleAr: 'حقق سلسلة من 8 قتلات متتالية' },
  7: { kind: 'kills', target: 22, titleEn: 'Break the quarantine line', titleAr: 'اقضِ على 22 زومبي' },
  8: { kind: 'boss', target: 1, titleEn: 'Defeat the Acid Matriarch', titleAr: 'اهزم ملكة السموم' },
  9: { kind: 'squad', target: 3, titleEn: 'Build a full 3-person squad', titleAr: 'كوّن فرقة من 3 أفراد' },
  10: { kind: 'boss', target: 1, titleEn: 'Defeat the Chapter 2 boss', titleAr: 'اهزم زعيم الفصل الثاني' },
  11: { kind: 'kills', target: 28, titleEn: 'Secure the tunnel approach', titleAr: 'اقضِ على 28 زومبي' },
  12: { kind: 'survive', target: 38, titleEn: 'Survive the tunnel lockdown', titleAr: 'اصمد لمدة 38 ثانية' },
  13: { kind: 'boss', target: 1, titleEn: 'Defeat the Armored Juggernaut', titleAr: 'اهزم المدرّع الجبار' },
  14: { kind: 'squad', target: 3, titleEn: 'Deploy a full squad', titleAr: 'انشر فرقة قتالية كاملة' },
  15: { kind: 'boss', target: 1, titleEn: 'Defeat the final boss', titleAr: 'اهزم الزعيم الأخير' },
};

export function getStageObjective(stage: number): StageObjective {
  return OBJECTIVES[Math.max(1, Math.min(15, Math.floor(stage)))] ?? OBJECTIVES[1];
}

export function calculateObjectiveProgress(
  objective: StageObjective,
  state: StageObjectiveState
): StageObjectiveProgress {
  let value = 0;
  switch (objective.kind) {
    case 'kills':
      value = state.kills;
      break;
    case 'squad':
      value = state.bestSquad;
      break;
    case 'survive':
      value = state.elapsedSec;
      break;
    case 'boss':
      value = state.bossKilled ? 1 : 0;
      break;
    case 'combo':
      value = state.maxCombo;
      break;
  }
  const bounded = Math.min(objective.target, Math.max(0, value));
  return {
    value: objective.kind === 'survive' ? Math.floor(bounded) : bounded,
    target: objective.target,
    complete: bounded >= objective.target,
  };
}

/** Objective gold is a side reward: it never changes the primary victory condition. */
export function calculateObjectiveGoldBonus(
  mode: 'campaign' | 'endless',
  victory: boolean,
  objectiveComplete: boolean
): number {
  return mode === 'campaign' && victory && objectiveComplete ? 40 : 0;
}
