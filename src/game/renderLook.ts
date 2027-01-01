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
 *
 * First look pass: the lobby rim went from 0.75 to 1.05 and up from y 9 to 11. In the 390 capture the
 * hero was pale on a pale road with no line between them, and a rim only reads against a dark - the
 * ground shade in characterMesh.ts is the other half of that change. It stays below the combat rim,
 * which is the one that has to survive being far back in a fight.
 */

export interface LightSpec {
  color: number;
  intensity: number;
  position: [number, number, number];
}

/** The sun: warm, high, front-right of the hero. Casts the shadows. */
export const KEY_LIGHT: LightSpec = { color: 0xffbe7b, intensity: 2.5, position: [10, 22, 12] };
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
export const RIM_LIGHT: LightSpec = { color: 0xbfe8ff, intensity: 1.05, position: [-4, 11, -18] };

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

/**
 * Lowered from 0.72 on the first look pass. Ambient at that level washed the pale armour and the road
 * to nearly the same value, so the frame had no darks: the silhouette the rim draws had nothing to
 * draw it against. The key goes up by the same amount the ambient comes down, so this is contrast,
 * not exposure - the bright end of the frame is unchanged.
 */
export const AMBIENT_LIGHT = { color: 0xdbeafe, intensity: 0.56 } as const;
export const HEMI_LIGHT = { sky: 0xdbeafe, ground: 0x3f3734, intensity: 0.76 } as const;

/** ACES with an exposure that keeps a daylight frame off the top of the curve. */
export const TONE = { exposure: 1.2 } as const;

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

/**
 * What the rim actually has to do, in numbers a test can check.
 *
 * Zaki's point on the first version: the test checked the sign of z and that the two positions
 * differed, so a rim moved to z -0.1 - behind the hero, different from the lobby, and useless -
 * passed every assertion. It kept the numbers and lost the effect: a light beside the hero colours
 * his shoulder and draws no edge at all.
 *
 * So the shape of the light is expressed as the two things that make it a rim: it has to sit far
 * enough behind the hero to be outside his silhouette, and low enough to rake across it rather than
 * stand over it. Both are computed from the spec, so retuning the position is fine and collapsing it
 * is not.
 */
export interface RimGeometry {
  /** Horizontal distance from the hero along the camera axis, in world units. */
  distanceBehind: number;
  /** Elevation above the hero's feet, in degrees. */
  elevationDeg: number;
  /** How far the light is off the camera axis, in degrees: 0 would light the face the player sees. */
  offAxisDeg: number;
}

/** The hero stands here in combat; the camera looks down -z from behind him. */
export const HERO_Z = 5.2;

/** Below this the light is inside the silhouette and colours the body instead of edging it. */
export const RIM_MIN_DISTANCE_BEHIND = 12;
/** Above this it is a top light: the edge disappears and the shoulders take the hit. */
export const RIM_MAX_ELEVATION_DEG = 45;
/** Below this it is a back light at eye level, which lights the back rather than the edge. */
export const RIM_MIN_ELEVATION_DEG = 6;

export function rimGeometry(spec: LightSpec, heroZ: number = HERO_Z): RimGeometry {
  const [x, y, z] = spec.position;
  const distanceBehind = heroZ - z;
  const horizontal = Math.hypot(x, distanceBehind);
  const elevationDeg = (Math.atan2(y, Math.max(horizontal, 1e-6)) * 180) / Math.PI;
  const offAxisDeg = (Math.atan2(Math.abs(x), Math.max(Math.abs(distanceBehind), 1e-6)) * 180) / Math.PI;
  return { distanceBehind, elevationDeg, offAxisDeg };
}

/** True when the light is placed where a rim does its job rather than merely existing. */
export function rimPlacementWorks(spec: LightSpec, heroZ: number = HERO_Z): boolean {
  const geo = rimGeometry(spec, heroZ);
  return (
    geo.distanceBehind >= RIM_MIN_DISTANCE_BEHIND &&
    geo.elevationDeg >= RIM_MIN_ELEVATION_DEG &&
    geo.elevationDeg <= RIM_MAX_ELEVATION_DEG
  );
}

/** The part of a THREE light this needs, so a test can pass a fake and watch what is written. */
export interface RimLightTarget {
  intensity: number;
  color: { setHex(hex: number): void };
  position: { set(x: number, y: number, z: number): void };
}

/**
 * Writes the rim for a mode onto a light. One function, so the engine cannot keep a second copy and
 * a test can prove the values land: emptying this body turns the rim into a no-op, and a test that
 * only checks the call site stays green while the light does nothing.
 */
export function applyRimTo(target: RimLightTarget, mode: 'lobby' | 'combat'): RimLightTarget {
  const spec = rimLightFor(mode);
  target.intensity = spec.intensity;
  target.color.setHex(spec.color);
  target.position.set(spec.position[0], spec.position[1], spec.position[2]);
  return target;
}
