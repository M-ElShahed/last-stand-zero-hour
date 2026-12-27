export type BossKind = 'sector' | 'liberation';

export interface BossPhaseSpec {
  phase: 1 | 2 | 3;
  /** Inclusive threshold where the boss has NOT yet dropped to the next tier. */
  fromRatio: number;
  smashIntervalSec: number;
  telegraphSec: number;
  smashLanesPerCycle: 1 | 2;
  escort: 'none' | 'runners' | 'shielder';
  moveSpeedMult: number;
  ageEnrage: boolean;
}

export const MIN_HIGH_DAMAGE_TELEGRAPH_SEC = 1.2;
export const LIBERATION_BOSS_BASE_HP = 2250;
export const LIBERATION_BOSS_STAGE5_HP_SCALE = 1.36;

export const BOSS_PHASES: Record<BossKind, readonly BossPhaseSpec[]> = {
  liberation: [
    {
      phase: 1,
      fromRatio: 0.6,
      smashIntervalSec: 6.0,
      telegraphSec: 1.6,
      smashLanesPerCycle: 1,
      escort: 'none',
      moveSpeedMult: 1.0,
      ageEnrage: false,
    },
    {
      phase: 2,
      fromRatio: 0.3,
      smashIntervalSec: 5.0,
      telegraphSec: 1.6,
      smashLanesPerCycle: 1,
      escort: 'runners',
      moveSpeedMult: 1.15,
      ageEnrage: false,
    },
    {
      phase: 3,
      fromRatio: 0.0,
      smashIntervalSec: 5.0,
      telegraphSec: 1.2,
      smashLanesPerCycle: 2,
      escort: 'shielder',
      moveSpeedMult: 1.3,
      ageEnrage: false,
    },
  ],
  sector: [
    {
      phase: 1,
      fromRatio: 0.5,
      smashIntervalSec: 7.0,
      telegraphSec: 1.6,
      smashLanesPerCycle: 1,
      escort: 'none',
      moveSpeedMult: 1.0,
      ageEnrage: true,
    },
    {
      phase: 2,
      fromRatio: 0.0,
      smashIntervalSec: 6.0,
      telegraphSec: 1.6,
      smashLanesPerCycle: 1,
      escort: 'none',
      moveSpeedMult: 1.2,
      ageEnrage: true,
    },
  ],
};

export function resolveBossPhase(kind: BossKind, hpRatio: number): BossPhaseSpec {
  const ratio = Number.isFinite(hpRatio) ? hpRatio : 1.0;
  const specs = BOSS_PHASES[kind];
  for (const spec of specs) {
    if (ratio > spec.fromRatio) {
      return spec;
    }
  }
  return specs[specs.length - 1];
}

export interface BossPhaseTransitionResult {
  nextSpec: BossPhaseSpec;
  transitionedPhases: (1 | 2 | 3)[];
}

/**
 * Resolves phase transitions when boss HP changes.
 * If one massive hit skips an intermediate band (e.g. phase 1 -> 3), logs both [2, 3]
 * in order while returning only the final phase spec so stats/escorts apply once.
 */
export function advanceBossPhaseTransition(
  prevPhase: 1 | 2 | 3,
  kind: BossKind,
  hpRatio: number
): BossPhaseTransitionResult {
  const nextSpec = resolveBossPhase(kind, hpRatio);
  const transitionedPhases: (1 | 2 | 3)[] = [];
  if (nextSpec.phase > prevPhase) {
    for (let p = prevPhase + 1; p <= nextSpec.phase; p += 1) {
      transitionedPhases.push(p as 1 | 2 | 3);
    }
  }
  return { nextSpec, transitionedPhases };
}

export function stage5LiberationBossMaxHp(): number {
  return Math.round(LIBERATION_BOSS_BASE_HP * LIBERATION_BOSS_STAGE5_HP_SCALE);
}
