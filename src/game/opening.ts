/**
 * The calm at the start of a run.
 *
 * A run used to open with 0.65s of empty road before the first zombie, which is not enough time to
 * read the lane, pick a gate and aim: the player's first act was a reaction rather than a decision.
 * The opening is now long enough to aim deliberately, and it shortens as the campaign goes on.
 */

/** The calm on the opening stage. */
export const OPENING_CALM_MAX_SEC = 2.5;
/** The calm once the campaign is moving, which is still enough to read the lane. */
export const OPENING_CALM_MIN_SEC = 1.5;
/** The stage by which the calm has reached its floor. */
export const OPENING_CALM_FLOOR_STAGE = 5;
/** Hardcore removes this much, but never below the floor. */
export const OPENING_HARDCORE_PENALTY_SEC = 0.5;

/**
 * How long the road stays empty at the start of a run.
 *
 * Stage 1 gets the full calm and it eases to the floor by stage 5, so a returning player is not made
 * to wait through a longer opening every time. Hardcore takes half a second and no more.
 */
export function openingCalmSec(stage: number, hardcore: boolean = false): number {
  const stageNumber = Number.isFinite(stage) && stage > 0 ? Math.floor(stage) : 1;
  const span = OPENING_CALM_MAX_SEC - OPENING_CALM_MIN_SEC;
  const progress = Math.min(1, (stageNumber - 1) / (OPENING_CALM_FLOOR_STAGE - 1));
  const base = OPENING_CALM_MAX_SEC - span * progress;
  const adjusted = hardcore ? base - OPENING_HARDCORE_PENALTY_SEC : base;
  return Math.max(OPENING_CALM_MIN_SEC, Math.min(OPENING_CALM_MAX_SEC, adjusted));
}
