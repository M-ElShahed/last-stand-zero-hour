/**
 * Stand-to-build: the hero builds or upgrades a pad by stopping on it with enough gold.
 *
 * Kept free of three.js so the rules can be tested directly. The engine owns the visuals.
 */

/** Seconds the hero has to stand still on a pad before it builds. */
export const CF_BUILD_HOLD_SEC = 0.6;
/** How close the hero's feet must be to a pad's centre to count as standing on it. */
export const CF_PAD_STAND_RADIUS = 1.6;
/** After a build the pad waits this long before it can charge again, so one stop buys one level. */
export const CF_BUILD_COOLDOWN_SEC = 0.9;

export interface CfPadStand {
  /** 0..1, how full the stand ring is. */
  progress: number;
  cooldown: number;
  /** False until the hero has been off this pad once, so spawning on a pad never builds by itself. */
  armed: boolean;
}

/**
 * Advances one pad's stand ring by dt and returns true on the frame the build should happen.
 * The ring only fills while the hero is on the pad, not moving and able to pay, so walking across
 * a pad on the way somewhere never spends gold.
 */
export function stepPadStand(pad: CfPadStand, onPad: boolean, moving: boolean, canAfford: boolean, dt: number): boolean {
  if (pad.cooldown > 0) pad.cooldown = Math.max(0, pad.cooldown - dt);
  if (!onPad) pad.armed = true;
  if (onPad && pad.armed && !moving && canAfford && pad.cooldown <= 0) {
    pad.progress = Math.min(1, pad.progress + dt / CF_BUILD_HOLD_SEC);
    if (pad.progress >= 1) {
      pad.progress = 0;
      pad.cooldown = CF_BUILD_COOLDOWN_SEC;
      return true;
    }
    return false;
  }
  // Stepping off (or starting to walk) drains the ring fast, so a build is always one deliberate stop.
  pad.progress = Math.max(0, pad.progress - dt * 4);
  return false;
}
