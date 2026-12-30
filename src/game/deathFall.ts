/**
 * How a body falls when it dies.
 *
 * Mahmoud: "انيميشن الموت بتاع الزومبيز عبارة عن ان هما بيتدحرجو عالارض وشكلهم غريب ونصهم مختفي" - they
 * roll along the ground, look wrong, and half of them are underground.
 *
 * The cause was a spin with no limit: -11.5 radians per second for the 0.95s of the death, which is
 * nearly two full turns. A body rotates about a pivot at its feet, so once it has gone past a quarter
 * turn its head is below the road and its boots are in the air. Nothing was wrong with the models or the
 * Death clip; the rig was turning them through the floor.
 *
 * A body falls over once. It does not keep turning. So the angle eases from standing to lying and stops
 * there, and the height never goes below the ground.
 */

/** Seconds the fall takes. Short enough to clear the lane, long enough to read as a collapse. */
export const DEATH_FALL_SEC = 0.55;

/** A body lies down: a quarter turn, no more. */
export const DEATH_FALL_ANGLE = Math.PI / 2;

/** The ground, in the rig's own units. A body may rest on it and never below it. */
export const DEATH_GROUND_Y = 0.1;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Ease out: fast off the feet, slow into the ground, which is how a falling body reads. */
const easeOut = (t: number): number => 1 - (1 - t) * (1 - t) * (1 - t);

/**
 * The pitch and roll for one dead body at `elapsed` seconds, in the direction it was pushed.
 *
 * Pure and total: past the fall it holds its final angle, so a body that outlives the animation lies
 * still instead of spinning, and the caller never has to clamp it.
 */
export function deathFallPose(elapsed: number, direction: number, duration = DEATH_FALL_SEC): { pitch: number; roll: number } {
  const t = easeOut(clamp01(elapsed / Math.max(0.001, duration)));
  const sign = direction < 0 ? -1 : 1;
  return {
    pitch: sign * DEATH_FALL_ANGLE * t,
    // A little roll as it settles, never more than a few degrees: a body that lands perfectly flat
    // reads as a mannequin.
    roll: sign * 0.12 * t,
  };
}

/** Where the body's root sits: on the ground, never under it. */
export function deathGroundY(candidate: number): number {
  return Math.max(DEATH_GROUND_Y, candidate);
}
