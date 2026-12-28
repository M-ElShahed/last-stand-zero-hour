/**
 * Lateral dodge dash (Wave 3A).
 *
 * The player could only walk sideways, so every telegraphed attack - the boss
 * slam, the charger, the bloater burst - was answered by the same slow strafe.
 * A short dash with a brief invulnerability window gives those telegraphs a
 * distinct answer, and the cooldown keeps it a decision rather than a habit.
 *
 * Pure and renderer-free: the engine owns the position, this owns the timing.
 */

/** How long the dash displacement lasts. */
export const DODGE_DASH_SEC = 0.28;
/** Invulnerability window, shorter than the dash so it is a read, not a shield. */
export const DODGE_INVULN_SEC = 0.22;
/** Time before another dodge is allowed. */
export const DODGE_COOLDOWN_SEC = 2.4;
/** Total distance covered by one dash. */
export const DODGE_DISTANCE = 1.9;

export interface DodgeState {
  /** Remaining seconds of dash movement. */
  activeSec: number;
  /** Remaining seconds of invulnerability. */
  invulnSec: number;
  /** Remaining seconds before the next dodge. */
  cooldownSec: number;
  /** -1 for left, +1 for right. */
  dirX: number;
}

export function createDodgeState(): DodgeState {
  return { activeSec: 0, invulnSec: 0, cooldownSec: 0, dirX: 1 };
}

export function canDodge(state: DodgeState): boolean {
  return state.cooldownSec <= 0 && state.activeSec <= 0;
}

/** Starts a dash if one is available. Returns true when the dash began. */
export function startDodge(state: DodgeState, dirX: number): boolean {
  if (!canDodge(state)) return false;
  state.activeSec = DODGE_DASH_SEC;
  state.invulnSec = DODGE_INVULN_SEC;
  state.cooldownSec = DODGE_COOLDOWN_SEC;
  state.dirX = dirX < 0 ? -1 : 1;
  return true;
}

/** Advances every timer by one frame. */
export function tickDodge(state: DodgeState, dt: number): DodgeState {
  state.activeSec = Math.max(0, state.activeSec - dt);
  state.invulnSec = Math.max(0, state.invulnSec - dt);
  state.cooldownSec = Math.max(0, state.cooldownSec - dt);
  return state;
}

/** Horizontal units per second while the dash is running. */
export function dodgeVelocityX(state: DodgeState): number {
  if (state.activeSec <= 0) return 0;
  return (DODGE_DISTANCE / DODGE_DASH_SEC) * state.dirX;
}

/** True while the player cannot be damaged by a dodge-able attack. */
export function isDodgeInvulnerable(state: DodgeState): boolean {
  return state.invulnSec > 0;
}

/** 0..1 readiness for a cooldown arc in the HUD. */
export function dodgeReadiness(state: DodgeState): number {
  if (DODGE_COOLDOWN_SEC <= 0) return 1;
  return Math.min(1, Math.max(0, 1 - state.cooldownSec / DODGE_COOLDOWN_SEC));
}

export const DOUBLE_TAP_WINDOW_MS = 250;
export const DOUBLE_TAP_MAX_DRAG_PX = 20;

export interface EdgeTap {
  x: number;
  y: number;
  width: number;
  height: number;
  timeMs: number;
}

/**
 * Only the outer left or right third of the lower third of the screen counts as
 * a dodge edge, keeping center steering drags free from accidental dashes.
 */
export function resolveBottomEdgeSide(tap: EdgeTap): -1 | 1 | null {
  if (tap.width <= 0 || tap.height <= 0) return null;
  if (tap.y < tap.height * (2 / 3)) return null;
  if (tap.x <= tap.width / 3) return -1;
  if (tap.x >= tap.width * (2 / 3)) return 1;
  return null;
}

/** Returns -1 or +1 when two taps land quickly on the same bottom edge. */
export function detectEdgeDoubleTap(
  prev: EdgeTap | null,
  curr: EdgeTap
): { dir: -1 | 1 | null; nextPrev: EdgeTap | null } {
  const side = resolveBottomEdgeSide(curr);
  if (!side) return { dir: null, nextPrev: null };
  if (prev) {
    const prevSide = resolveBottomEdgeSide(prev);
    const dt = curr.timeMs - prev.timeMs;
    const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (prevSide === side && dt > 0 && dt <= DOUBLE_TAP_WINDOW_MS && dist <= 48) {
      return { dir: side, nextPrev: null };
    }
  }
  return { dir: null, nextPrev: curr };
}
