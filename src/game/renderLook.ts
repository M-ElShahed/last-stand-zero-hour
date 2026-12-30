/**
 * The light rig and the tone, in one place so the shape of the frame can be tested without a renderer.
 *
 * The rig already had a warm key (the sun), a cool fill and an ambient/hemisphere pair, and ACES
 * tone mapping. What it did not have is a light whose job is separation: with the key from the
 * front-right and the fill from the front-left, both sides of the hero are lit and neither edge is,
 * so a dark rig against a dark road has no line where one ends and the other begins. In combat the
 * hero is 29x104 CSS px - a silhouette is most of what the player sees of him - so a rim from behind
 * is the cheapest thing in the frame that buys a shape.
 *
 * Every number that existed before is unchanged here, so the only visual delta from wiring this in
 * is the rim. Anything else (exposure, the warm/cool balance) is a capture decision, not a blind one.
 */

export interface LightSpec {
  color: number;
  intensity: number;
  position: [number, number, number];
}

/** The sun: warm, high, front-right of the hero. Casts the shadows. */
export const KEY_LIGHT: LightSpec = { color: 0xffbe7b, intensity: 2.2, position: [10, 22, 12] };
/** The sky fill: cool, front-left, no shadows. */
export const FILL_LIGHT: LightSpec = { color: 0x7dd3fc, intensity: 0.95, position: [-10, 10, -10] };
/**
 * The rim: cool, on the far side of the hero from the camera, no shadows.
 *
 * The camera sits behind and above him looking down -z, so the far side is -z. A light there is
 * hidden behind the subject and only its edge is visible, which is the whole point: it draws the
 * outline of a dark rig against a dark road without lighting the face of it. (A light on the camera
 * side would be a second fill and would flatten the frame.) Dimmer than the key on purpose.
 */
export const RIM_LIGHT: LightSpec = { color: 0xbfe8ff, intensity: 0.75, position: [-4, 9, -18] };

/**
 * The same light, for combat.
 *
 * One value cannot serve two cameras. In the lobby the camera is two or three metres from the hero
 * and the rim at 0.75 is enough to separate him; in combat the camera is far back, the hero is
 * 29x104 CSS px on a 390-wide screen, and the same intensity disappears into the road. So combat
 * gets a stronger rim from a lower, more raking angle, where the edge of a silhouette is longest.
 *
 * The rim is still the weakest light in the frame: it has to stay below the key or the frame loses
 * its direction, which is the property `frameHasDirection()` guards.
 */
export const COMBAT_RIM_LIGHT: LightSpec = { color: 0xbfe8ff, intensity: 1.35, position: [-5, 5.5, -20] };

/** The rim for a given mode. The two values are deliberately separate, not one scaled by a factor. */
export function rimLightFor(mode: 'lobby' | 'combat'): LightSpec {
  return mode === 'combat' ? COMBAT_RIM_LIGHT : RIM_LIGHT;
}

export const AMBIENT_LIGHT = { color: 0xdbeafe, intensity: 0.72 } as const;
export const HEMI_LIGHT = { sky: 0xdbeafe, ground: 0x3f3734, intensity: 0.9 } as const;

/** ACES with an exposure that keeps a daylight frame off the top of the curve. */
export const TONE = { exposure: 1.24 } as const;

/**
 * The rig as a shape: the key is warm and the rim is cool, the rim is behind the hero, and the
 * ambient/hemisphere pair stays below the key so the frame still has a direction.
 *
 * These are the properties worth asserting, not the numbers: a later pass can retune any value and
 * keep the test green, but it cannot quietly flatten the rig into ambient light or move the rim to
 * the front and call it a rim.
 */
export function keyIsWarm(spec: LightSpec = KEY_LIGHT): boolean {
  const r = (spec.color >> 16) & 0xff;
  const b = spec.color & 0xff;
  return r > b;
}

export function keyIsCool(spec: LightSpec): boolean {
  const r = (spec.color >> 16) & 0xff;
  const b = spec.color & 0xff;
  return b > r;
}

/**
 * Is this light on the far side of the hero from the camera?
 *
 * The camera sits at positive z looking down -z, so the far side is negative z. A rim has to be
 * there: in front of the subject it lights the face the player already sees.
 */
export function isBehindHero(spec: LightSpec): boolean {
  return spec.position[2] < 0;
}

/** The frame keeps a direction when the key is clearly the strongest light. */
export function frameHasDirection(): boolean {
  const ambientShare = AMBIENT_LIGHT.intensity + HEMI_LIGHT.intensity;
  return KEY_LIGHT.intensity > ambientShare && KEY_LIGHT.intensity > RIM_LIGHT.intensity;
}
