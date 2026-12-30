/**
 * The ground shadow a unit carries when the renderer draws no real one.
 *
 * Mahmoud, on the ground: "الظلال مش واقعية، وفي دواير كتير أوي" - too many circles. Every fighter and
 * every zombie carried the same round disc, so a crowd read as a field of identical coins, and the
 * eye found the repetition before it found the units.
 *
 * A shadow is the silhouette of a body seen from above: longer along the direction the body faces than
 * across it, and soft at the edge because the light is not a point. So the plane is an ellipse with its
 * long axis along the unit's facing (which the root already rotates), and the soft edge lives in the
 * texture's alpha. The per-unit variation is seeded rather than random, so a unit's shadow does not
 * change shape between frames and a test can hold it still.
 */

/** The shadow plane's footprint, before a unit's own variation. Longer than it is wide, on purpose. */
export const SHADOW_PLANE = { width: 1.15, length: 1.5 } as const;

/** How far a unit's shadow may drift from the base footprint, either way. */
export const SHADOW_VARIATION = { scaleX: 0.08, scaleZ: 0.1, yaw: 0.35 } as const;

/** How high the plane sits, so it does not z-fight with the road. */
export const SHADOW_HEIGHT = 0.03;

export interface ShadowTransform {
  /** Local X scale: the across-the-body axis. */
  scaleX: number;
  /** Local Y scale: the along-the-body axis, which becomes world Z once the plane is laid flat. */
  scaleZ: number;
  /** Rotation about the plane's normal, so two units do not lie at the same angle. */
  yaw: number;
  rotationX: number;
  positionY: number;
}

/** FNV-1a, because a stable hash is all a seed needs to be and this has no dependencies. */
function hash(seed: string): number {
  let value = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    value ^= seed.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

/**
 * One unit's shadow, from its seed.
 *
 * Pure and total: the same seed always gives the same shadow, and any string is a legal seed. That is
 * what lets a test compare two units instead of reading a screenshot.
 */
export function shadowTransform(seed: string): ShadowTransform {
  const h = hash(seed);
  const a = (h % 1000) / 999;
  const b = ((h >>> 10) % 1000) / 999;
  const c = ((h >>> 20) % 1000) / 999;
  return {
    scaleX: 1 - SHADOW_VARIATION.scaleX + a * SHADOW_VARIATION.scaleX * 2,
    scaleZ: 1 - SHADOW_VARIATION.scaleZ + b * SHADOW_VARIATION.scaleZ * 2,
    yaw: (c - 0.5) * 2 * SHADOW_VARIATION.yaw,
    rotationX: -Math.PI / 2,
    positionY: SHADOW_HEIGHT,
  };
}
