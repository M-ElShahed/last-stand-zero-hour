/**
 * Spotlight intros: the first time an archetype appears in its city, it walks in
 * with one line that says how to answer it.
 *
 * The plan asked for this in Wave 2A and it never shipped, so every new enemy
 * still arrived in a crowd with no explanation. The rule is deliberately narrow:
 * a kind is announced once per run, on the stage where it is introduced, and
 * never again. It is a readability aid, not a tutorial loop.
 */

import type { TacticalEnemyKind } from './tacticalDirector';

export interface SpotlightIntro {
  kind: TacticalEnemyKind;
  /** The stage the archetype is introduced on, which is also the city that debuts it. */
  stage: number;
  hintEn: string;
  hintAr: string;
}

export const SPOTLIGHT_INTROS: readonly SpotlightIntro[] = [
  {
    kind: 'runner',
    stage: 2,
    hintEn: 'RUNNER — closes fast, drops fast. Keep the lane clear.',
    hintAr: 'الجري - بيقرب بسرعة وبيقع بسرعة. سيب مساحة قدامك.',
  },
  {
    kind: 'shielder',
    stage: 3,
    hintEn: 'SHIELDER — screens the row behind it. Flank it or strip the shield.',
    hintAr: 'حامل الدرع - بيحمي الصف اللي وراه. لفه من الجنب أو اكسر الدرع.',
  },
  {
    kind: 'spitter',
    stage: 3,
    hintEn: 'SPITTER — casts from the back. Break the front line first.',
    hintAr: 'الباصق - بيرمي من ورا. اكسر الصف الأول قبل ما تشتغل عليه.',
  },
  {
    kind: 'bloater',
    stage: 4,
    hintEn: 'BLOATER — bursts when it dies. Finish it away from the squad.',
    hintAr: 'المنفوخ - بينفجر لما يموت. خلصه بعيد عن الشلة.',
  },
  {
    kind: 'charger',
    stage: 4,
    hintEn: 'CHARGER — telegraphs a lane, then commits. Step out of it.',
    hintAr: 'الشاحن - بيحدد مساره الأول وبعدين يندفع. ابعد عن المسار.',
  },
  {
    kind: 'brute',
    stage: 5,
    hintEn: 'BRUTE — plated. Barrels and shred open it up.',
    hintAr: 'الضخم - متدروع. البراميل والتفتيت بيفتحوه.',
  },
] as const;

/** How long the hint stays on the HUD. Long enough to read once, short enough to stay out of the way. */
export const SPOTLIGHT_HINT_SEC = 6;

/** The intro for this kind on this stage, or null when there is nothing to announce. */
export function spotlightFor(kind: string, stage: number | null | undefined): SpotlightIntro | null {
  if (typeof stage !== 'number' || !Number.isFinite(stage)) return null;
  return SPOTLIGHT_INTROS.find((intro) => intro.kind === kind && intro.stage === stage) ?? null;
}
