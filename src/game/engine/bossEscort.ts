/**
 * Escort station keeping, kept out of the engine so the spacing can be simulated in seconds.
 *
 * An Endless main boss spawns at z -42 and brings runners at z -36. Runners walk at 1.2 units/s and
 * the boss closes at 1.7, so the boss caught its own escort in six or seven seconds and walked
 * through them: on screen they stood between its legs, which reads as being swallowed, not as
 * escorting. The runners also steered toward the player's lane the whole way, so the three lanes
 * they spawned in collapsed into one.
 *
 * While a boss is still closing, an escort holds station instead: it keeps a fixed lead ahead of
 * the boss and holds the lane it was given. Both are rules about position, so they live here and the
 * engine only calls them.
 */

/** How far ahead of the boss an escort holds station, in world units. */
export const ESCORT_LEAD_Z = 3.5;
/** How fast an escort slides back to its assigned lane, in units/s. Never a snap. */
export const ESCORT_STRAFE_PER_SEC = 2.4;
/** Where a boss stops walking and starts fighting. */
export const BOSS_STANDOFF_DIST_Z = 9.5;
/**
 * An escort holds station for as long as the boss is still walking. Releasing it earlier hands the
 * boss a stretch where it moves and the escort only walks, which is the overtake again in miniature.
 */
export const ESCORT_HANDOFF_DIST_Z = BOSS_STANDOFF_DIST_Z;
/** Beyond this distance a boss closes at its approach multiplier rather than its walk speed. */
export const BOSS_APPROACH_FAST_DIST_Z = 13.5;
/**
 * How much faster than its walk speed a boss closes while it is still far from the player.
 *
 * This lives here because the escort has to know it: the engine moved the boss at `speed * 2.4` and
 * handed the escort only `speed`, so the escort held a lead it could not keep and the boss walked
 * through it. One function, used by both, is the only way the two speeds cannot drift apart again.
 */
export function bossApproachMultiplier(bossDistZ: number): number {
  return bossDistZ > BOSS_APPROACH_FAST_DIST_Z ? 2.4 : 1.0;
}

/** The speed a boss actually closes at, which is what an escort has to keep up with. */
export function bossClosingSpeed(bossSpeed: number, bossDistZ: number): number {
  const speed = Number.isFinite(bossSpeed) ? Math.max(0, bossSpeed) : 0;
  return speed * bossApproachMultiplier(bossDistZ);
}

export interface EscortStationInput {
  escortZ: number;
  escortX: number;
  bossZ: number;
  bossSpeed: number;
  ownSpeed: number;
  /** The lane this escort was spawned into, which it holds while station keeping. */
  laneX: number;
  /** Seconds this frame. */
  dt: number;
}

export interface EscortStationResult {
  z: number;
  x: number;
}

/**
 * One frame of station keeping. The escort never moves faster than the faster of the two bodies, so
 * it cannot teleport, and it never falls behind the lead, so the boss cannot overtake it.
 */
export function advanceEscortStation({
  escortZ,
  escortX,
  bossZ,
  bossSpeed,
  ownSpeed,
  laneX,
  dt,
}: EscortStationInput): EscortStationResult {
  const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
  const boss = Math.max(0, Number.isFinite(bossSpeed) ? bossSpeed : 0);
  const own = Math.max(0, Number.isFinite(ownSpeed) ? ownSpeed : 0);
  const maxStep = Math.max(boss, own) * step;

  const targetZ = bossZ + ESCORT_LEAD_Z;
  const dz = targetZ - escortZ;
  const z = escortZ + Math.max(-maxStep, Math.min(maxStep, dz));

  const dx = (Number.isFinite(laneX) ? laneX : escortX) - escortX;
  const maxStrafe = ESCORT_STRAFE_PER_SEC * step;
  const x = escortX + Math.max(-maxStrafe, Math.min(maxStrafe, dx));

  return { z, x };
}

/** True while a boss is still closing on the player, which is when escorts hold station. */
export function isEscortStationActive(bossDistZ: number): boolean {
  return Number.isFinite(bossDistZ) ? bossDistZ > ESCORT_HANDOFF_DIST_Z : false;
}
