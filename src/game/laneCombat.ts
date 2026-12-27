/**
 * Pure, renderer-free core lane combat rules (PR 2C).
 *
 * Lane commitment distance, dodgeable hit envelopes, firing corridor width and the Charger
 * Ambush cadence, in one shared source of truth imported by both GameEngine and
 * `scripts/test-core-loop.mjs`.
 *
 * The deterministic Cairo simulator that used to live here was deleted: it asserted that a
 * stationary player loses Cairo, and the live loop clears it. A model that certifies an outcome
 * the game does not produce is worse than no test. Cairo acceptance is measured on the real
 * engine with /workspace/pw/cairo.mjs, and the numbers it produces are the ones reported.
 */

export const ROAD_LANE_HALF_WIDTH = 3.45;
export const PLAYER_Z_POS = 5.2;
export const ROAD_SCROLL_SPEED = 4.2;

/** Enemies lock laterally into their lane this far ahead of the player and never steer late. */
export const LANE_COMMIT_DIST_Z = 11.0;

export const BLOATER_TRIGGER_DIST_Z = 2.2;
export const BLOATER_PLAYER_BLAST_RADIUS = 1.38;
export const CHARGER_HIT_HALF_WIDTH = 0.96;

/** Physical Charger + escort wave cadence (drives telegraphed red lane attacks from real enemies). */
export const CAIRO_CHARGER_INITIAL_DELAY_SEC = 8.5;
export const CAIRO_CHARGER_AMBUSH_INTERVAL_SEC = 10.5;

export interface ZombieLaneStepInput {
  currentX: number;
  playerX: number;
  distZ: number;
  type: string;
  moveDt: number;
  maxHalfWidth?: number;
}

/**
 * Advances lateral enemy tracking only while outside LANE_COMMIT_DIST_Z.
 * Once inside commitment distance, the enemy walks straight down its locked lane
 * so a player who sidesteps cleanly dodges the attack.
 */
export function computeZombieLaneStepX(input: ZombieLaneStepInput): number {
  const limit = input.maxHalfWidth ?? ROAD_LANE_HALF_WIDTH;
  if (input.distZ <= LANE_COMMIT_DIST_Z) {
    return Math.max(-limit, Math.min(limit, input.currentX));
  }
  const dx = input.playerX - input.currentX;
  const dir = Math.max(-1, Math.min(1, dx));
  const trackStrength = input.type === 'runner' ? 1.15 : 0.55;
  const nextX = input.currentX + dir * trackStrength * input.moveDt;
  return Math.max(-limit, Math.min(limit, nextX));
}

/** Narrow lane-sized contact envelope so shifting one lane sidesteps walkers/runners cleanly. */
export function isLaneBreachHit(
  playerX: number,
  enemyX: number,
  distZ: number,
  enemyRadius: number
): boolean {
  if (Math.abs(distZ) >= 1.0) return false;
  const hitHalfWidth = Math.min(0.84, enemyRadius * 0.65 + 0.34);
  return Math.abs(playerX - enemyX) < hitHalfWidth;
}

export function isBloaterBlastHit(playerX: number, enemyX: number, distZ: number): boolean {
  return distZ < BLOATER_TRIGGER_DIST_Z && Math.abs(playerX - enemyX) < BLOATER_PLAYER_BLAST_RADIUS;
}

export function isChargerHit(playerX: number, enemyX: number, distZ: number): boolean {
  return Math.abs(distZ) < 1.1 && Math.abs(playerX - enemyX) < CHARGER_HIT_HALF_WIDTH;
}

/**
 * Directional firing lane half-width: tight enough that center-camping cannot
 * turret-snipe far left/right lanes without aligning, wider only at close range.
 */
export function allowedFiringHalfWidth(dz: number, targetRadius: number): number {
  return (dz < 6.5 ? 2.15 : 1.38) + targetRadius * 0.4;
}
