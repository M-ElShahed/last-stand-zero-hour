/**
 * Campaign 5-star rating & stage-unlock gating.
 *
 * Stars previously checked remaining HP only, so avoiding waves or letting
 * zombies leak still awarded max stars and unlocked the next stage unconditionally.
 * A campaign clear now earns 1..5 stars from BOTH actual kill rate (kills /
 * spawned enemies) and remaining HP%, and advancing to stage N+1 requires >= 3/5.
 */

export const MAX_STAGE_STARS = 5;
export const REQUIRED_UNLOCK_STARS = 3;

export const STAR_THRESHOLDS = {
  twoStarKillPct: 50,
  threeStarKillPct: 68,
  threeStarHpPct: 30,
  fourStarKillPct: 82,
  fourStarHpPct: 55,
  fiveStarKillPct: 92,
  fiveStarHpPct: 75,
} as const;

export interface StageStarInput {
  victory: boolean;
  hpRatio: number;
  kills: number;
  enemiesSpawned: number;
}

export function computeKillRatePct(kills: number, enemiesSpawned: number): number {
  const safeKills = Math.max(0, kills);
  const safeSpawned = Math.max(0, enemiesSpawned);
  if (safeSpawned <= 0) return safeKills > 0 ? 100 : 0;
  return Math.min(100, Math.round((safeKills / safeSpawned) * 100));
}

export function calculateStageStars(input: StageStarInput): number {
  if (!input.victory) return 0;
  const hpPct = Math.min(100, Math.max(0, Math.round(input.hpRatio * 100)));
  const killPct = computeKillRatePct(input.kills, input.enemiesSpawned);

  if (killPct >= STAR_THRESHOLDS.fiveStarKillPct && hpPct >= STAR_THRESHOLDS.fiveStarHpPct) {
    return 5;
  }
  if (killPct >= STAR_THRESHOLDS.fourStarKillPct && hpPct >= STAR_THRESHOLDS.fourStarHpPct) {
    return 4;
  }
  if (killPct >= STAR_THRESHOLDS.threeStarKillPct && hpPct >= STAR_THRESHOLDS.threeStarHpPct) {
    return 3;
  }
  if (killPct >= STAR_THRESHOLDS.twoStarKillPct) {
    return 2;
  }
  return 1;
}

export function doesClearUnlockNextStage(starsEarned: number): boolean {
  return starsEarned >= REQUIRED_UNLOCK_STARS;
}
