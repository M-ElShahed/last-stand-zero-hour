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

/**
 * Three ambush lanes two units apart, wider than CHARGER_HIT_HALF_WIDTH (0.96), so standing in
 * one lane is a clean dodge from the other two.
 */
export const AMBUSH_LANES = [-2.0, 0, 2.0] as const;
export const AMBUSH_FRONTAL_ARMOR_FACTOR = 0.12;
export const AMBUSH_FLANK_OFFSET_X = 1.35;

/** Picks the ambush lane closest to the player's current X so no lane is an AFK blind spot. */
export function pickNearestAmbushLane(playerX: number): number {
  let bestLane: number = AMBUSH_LANES[0];
  let bestDist = Infinity;
  for (const lane of AMBUSH_LANES) {
    const dist = Math.abs(playerX - lane);
    if (dist < bestDist) {
      bestDist = dist;
      bestLane = lane;
    }
  }
  return bestLane;
}

/**
 * True when an Ambush unit's frontal armor blocks a head-on burst during its ambush approach.
 * Shifting one lane sideways puts shotOriginX outside AMBUSH_FLANK_OFFSET_X for 100% flank damage.
 */
export function isAmbushFrontalBlocked(
  chargeState: string | undefined,
  shotOriginX: number | undefined,
  unitX: number,
  ignoreShield = false,
  distZ = Infinity
): boolean {
  if (ignoreShield) return false;
  if (chargeState !== undefined) {
    if (chargeState !== 'approach' && chargeState !== 'telegraph' && chargeState !== 'charging') {
      return false;
    }
  } else if (distZ <= 5.5) {
    return false;
  }
  return shotOriginX === undefined || Math.abs(shotOriginX - unitX) <= AMBUSH_FLANK_OFFSET_X;
}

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
