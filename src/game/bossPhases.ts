/**
 * `sector` and `liberation` are the campaign's two bosses. `mini` and `main` are the Endless run's
 * two, which used to share `sector` and therefore spawned no escorts at all: a 15-minute run threw
 * eight bosses at the player and not one of them brought company.
 */
export type BossKind = 'sector' | 'liberation' | 'mini' | 'main';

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
      telegraphSec: 1.9,
      smashLanesPerCycle: 1,
      escort: 'none',
      moveSpeedMult: 1.0,
      ageEnrage: false,
    },
    {
      phase: 2,
      fromRatio: 0.3,
      smashIntervalSec: 5.0,
      telegraphSec: 1.8,
      smashLanesPerCycle: 1,
      escort: 'runners',
      moveSpeedMult: 1.15,
      ageEnrage: false,
    },
    {
      phase: 3,
      fromRatio: 0.0,
      smashIntervalSec: 5.0,
      telegraphSec: 1.5,
      smashLanesPerCycle: 2,
      escort: 'shielder',
      moveSpeedMult: 1.3,
      ageEnrage: false,
    },
  ],
  // Endless mini-bosses keep the sector cadence exactly - the rhythm of the fight does not change -
  // and bring runners once they are past half HP.
  mini: [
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
      escort: 'runners',
      moveSpeedMult: 1.2,
      ageEnrage: true,
    },
  ],
  // Endless main-bosses keep the same cadence and bring a real escort: runners at half HP, a
  // shielder for the last band. Same numbers as the mini so the only difference the player feels is
  // the company, not a faster smash.
  main: [
    {
      phase: 1,
      fromRatio: 0.5,
      smashIntervalSec: 7.0,
      telegraphSec: 1.6,
      smashLanesPerCycle: 1,
      escort: 'runners',
      moveSpeedMult: 1.0,
      ageEnrage: true,
    },
    {
      phase: 2,
      fromRatio: 0.0,
      smashIntervalSec: 6.0,
      telegraphSec: 1.6,
      smashLanesPerCycle: 1,
      escort: 'shielder',
      moveSpeedMult: 1.2,
      ageEnrage: true,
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

export function totalBossPhaseCycleSec(kind: BossKind): number {
  return BOSS_PHASES[kind].reduce((sum, spec) => sum + spec.smashIntervalSec, 0);
}

export interface BossPhaseFloorInfo {
  locked: boolean;
  floorHp: number;
  spec: BossPhaseSpec;
  nextPhase: 2 | 3 | null;
}

/**
 * Prevents high-DPS / burst weapons from skipping a boss phase before it
 * completes one full smash cycle (`spec.smashIntervalSec`). While locked, HP is held
 * just above the next phase boundary (or 1 HP in Phase 3) so the player experiences
 * every phase and its telegraphed attacks cleanly.
 *
 * The Liberation Boss holds every phase. Every other boss holds only its first, so it gets one attack
 * in and is seen before it can die, and after that a strong squad is as fast as it deserves to be.
 */
export function getBossPhaseFloorHp(
  kind: BossKind,
  phase: 1 | 2 | 3,
  maxHp: number,
  phaseElapsedSec: number
): BossPhaseFloorInfo {
  const specs = BOSS_PHASES[kind];
  const spec = specs.find((s) => s.phase === phase) ?? specs[specs.length - 1];
  if ((kind !== 'liberation' && phase > 1) || phaseElapsedSec >= spec.smashIntervalSec) {
    return { locked: false, floorHp: 0, spec, nextPhase: null };
  }
  const safeMax = Math.max(1, maxHp);
  const floorHp =
    spec.fromRatio > 0
      ? Math.min(safeMax, Math.floor(safeMax * spec.fromRatio) + 1)
      : 1;
  const nextPhase = phase === 1 ? 2 : phase === 2 ? 3 : null;
  return { locked: true, floorHp, spec, nextPhase };
}

export interface BossDamageFloorResult {
  nextHp: number;
  appliedDamage: number;
  capped: boolean;
  floorInfo: BossPhaseFloorInfo;
}

export function applyBossDamageWithPhaseFloor(params: {
  kind: BossKind;
  phase: 1 | 2 | 3;
  currentHp: number;
  maxHp: number;
  rawDamage: number;
  phaseElapsedSec: number;
}): BossDamageFloorResult {
  const { kind, phase, currentHp, maxHp, rawDamage, phaseElapsedSec } = params;
  const floorInfo = getBossPhaseFloorHp(kind, phase, maxHp, phaseElapsedSec);
  const dmg = Math.max(0, rawDamage);
  const unclampedHp = currentHp - dmg;
  if (floorInfo.locked && unclampedHp <= floorInfo.floorHp) {
    const nextHp = Math.min(currentHp, floorInfo.floorHp);
    return {
      nextHp,
      appliedDamage: Math.max(0, currentHp - nextHp),
      capped: true,
      floorInfo,
    };
  }
  return {
    nextHp: unclampedHp,
    appliedDamage: dmg,
    capped: false,
    floorInfo,
  };
}
