/**
 * Who may start which stage, and what makes a city count as freed.
 *
 * Two bugs came from these rules living in the callers: nothing stopped a launch
 * of a stage above the player's highest, and the Africa map called a city
 * liberated from one star, so one star in Alexandria showed Khartoum as open. A
 * threshold written in three places is three chances to write it wrong, so both
 * answers live here and every caller asks.
 */

import { MAX_STAGE_STARS, REQUIRED_UNLOCK_STARS } from './starRating';

/**
 * Campaign stages are launchable up to the player's highest. The clamp keeps a
 * bad save from asking for stage 0 or stage 99; it does not grant access.
 */
export function canLaunchStage(stage: number, highestStage: number): boolean {
  const target = Math.max(1, Math.floor(stage));
  const highest = Math.max(1, Math.floor(highestStage));
  return target <= highest;
}

/**
 * A city is liberated when its stage was cleared with the unlock threshold, not
 * when it was touched. One star is a clear you barely survived; the map saying
 * "liberated" for it is what made a locked stage look open.
 */
export function isCityLiberated(stars: number): boolean {
  return Math.max(0, Math.floor(stars)) >= REQUIRED_UNLOCK_STARS;
}

/** Stars are 0..MAX; the map used to clamp at 3 and quietly lose a 4th and 5th. */
export function clampStars(stars: number): number {
  return Math.min(MAX_STAGE_STARS, Math.max(0, Math.floor(stars)));
}
